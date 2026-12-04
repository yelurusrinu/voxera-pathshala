export type SpeechLang = "en" | "hi";

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const HI = ["शून्य", "एक", "दो", "तीन", "चार", "पाँच", "छह", "सात", "आठ", "नौ", "दस"];

function enNumber(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` ${enNumber(n % 100)}` : ""}`;
  return String(n);
}

function numberWords(raw: string, lang: SpeechLang): string {
  const [whole, frac] = raw.split(".");
  const n = Number(whole);
  const say = (d: string) => (lang === "en" ? ONES[Number(d)] : (HI[Number(d)] ?? d));
  const head = lang === "en" ? (n < 1000 ? enNumber(n) : whole) : n <= 10 ? HI[n] : whole;
  if (!frac) return head;
  return `${head} ${lang === "en" ? "point" : "दशमलव"} ${[...frac].map(say).join(" ")}`;
}

const WORDS = {
  en: { over: "over", sqrt: "the square root of", squared: "squared", cubed: "cubed", power: "to the power", gives: "gives", eq: "equals", plus: "plus", minus: "minus", times: "times", pm: "plus or minus", neq: "is not equal to", le: "is less than or equal to", ge: "is greater than or equal to", lt: "is less than", gt: "is greater than", deg: "degrees", pi: "pi", theta: "theta", delta: "delta", alpha: "alpha", beta: "beta", aq: "aqueous", s: "solid", l: "liquid", g: "gas", therefore: "therefore" },
  hi: { over: "बटा", sqrt: "का वर्गमूल", squared: "का वर्ग", cubed: "का घन", power: "की घात", gives: "बनाता है", eq: "बराबर", plus: "प्लस", minus: "माइनस", times: "गुणा", pm: "प्लस या माइनस", neq: "बराबर नहीं", le: "से छोटा या बराबर", ge: "से बड़ा या बराबर", lt: "से छोटा", gt: "से बड़ा", deg: "डिग्री", pi: "पाई", theta: "थीटा", delta: "डेल्टा", alpha: "अल्फ़ा", beta: "बीटा", aq: "जलीय", s: "ठोस", l: "द्रव", g: "गैस", therefore: "इसलिए" },
};

const SUB = "₀₁₂₃₄₅₆₇₈₉";
const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";

function spellFormula(token: string, lang: SpeechLang): string {
  const out: string[] = [];
  const re = /(\d+)|([A-Z][a-z]?)|([()])/g;
  let m: RegExpExecArray | null;
  let first = true;
  while ((m = re.exec(token))) {
    if (m[1]) out.push(numberWords(m[1], lang));
    else if (m[2]) out.push(m[2].toUpperCase().split("").join(" "));
    else if (m[3] === ")" && !first) out.push("");
    first = false;
  }
  return out.filter(Boolean).join(" ");
}

const FORMULA = /\b(\d*)((?:[A-Z][a-z]?\d*|\((?:[A-Z][a-z]?\d*)+\)\d*)+)\b/g;

function isFormula(body: string, chem: boolean): boolean {
  if (chem) return /[A-Z]/.test(body);
  const capitals = (body.match(/[A-Z]/g) ?? []).length;
  return /\d|\(/.test(body) || capitals >= 2;
}

export function mathToSpeech(input: string, lang: SpeechLang = "en", opts: { chem?: boolean } = {}): string {
  const w = WORDS[lang];
  let s = input
    .replace(/[₀-₉]/g, (d) => `_${SUB.indexOf(d)}`)
    .replace(/[⁰-⁹²³¹]/g, (d) => `^${SUP.indexOf(d)}`)
    .replace(/\\left|\\right|\\[,;! ]|\\quad|\\displaystyle/g, " ")
    .replace(/\\(?:text|mathrm|mathbf|ce)\{([^{}]*)\}/g, "$1")
    .replace(/\\(?:d|t)frac/g, "\\frac");

  for (let i = 0; i < 6 && /\\frac\{/.test(s); i++) s = s.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, ` $1 ${w.over} $2 `);
  for (let i = 0; i < 6 && /\\sqrt\{/.test(s); i++)
    s = s.replace(/\\sqrt\{([^{}]*)\}/g, lang === "en" ? ` ${w.sqrt} $1 ` : ` $1 ${w.sqrt} `);
  s = s.replace(/√\s*(\d+|[a-z]|\([^()]*\))/g, lang === "en" ? ` ${w.sqrt} $1 ` : ` $1 ${w.sqrt} `);

  s = s.replace(/\((aq|s|l|g)\)/g, (_m, st: "aq" | "s" | "l" | "g") => ` (${w[st]}) `);
  s = s.replace(/_\{?(\d+)\}?/g, "$1");
  s = s.replace(FORMULA, (m, coef: string, body: string) => {
    if (!isFormula(body, Boolean(opts.chem))) return m;
    return `${coef ? `${numberWords(coef, lang)} ` : ""}${spellFormula(body, lang)}`;
  });

  s = s
    .replace(/\^\{?2\}?/g, ` ${w.squared} `)
    .replace(/\^\{?3\}?/g, ` ${w.cubed} `)
    .replace(/\^\{?(-?[\w.]+)\}?/g, ` ${w.power} $1 `)
    .replace(/\\circ|°/g, ` ${w.deg} `)
    .replace(/→|⟶|->|\\rightarrow|\\longrightarrow|\\to\b/g, ` ${w.gives} `)
    .replace(/\\Rightarrow|⇒|∴|\\therefore/g, ` ${w.therefore} `)
    .replace(/\\pm|±/g, ` ${w.pm} `)
    .replace(/\\neq?\b|≠/g, ` ${w.neq} `)
    .replace(/\\leq?\b|≤/g, ` ${w.le} `)
    .replace(/\\geq?\b|≥/g, ` ${w.ge} `)
    .replace(/\\times|\\cdot|×|·/g, ` ${w.times} `)
    .replace(/\\div|÷/g, lang === "en" ? " divided by " : " भाग ")
    .replace(/\\pi|π/g, ` ${w.pi} `)
    .replace(/\\theta|θ/g, ` ${w.theta} `)
    .replace(/\\Delta|Δ/g, ` ${w.delta} `)
    .replace(/\\alpha|α/g, ` ${w.alpha} `)
    .replace(/\\beta|β/g, ` ${w.beta} `)
    .replace(/\\[a-zA-Z]+/g, " ")
    .replace(/[{}$]/g, " ")
    .replace(/</g, ` ${w.lt} `)
    .replace(/>/g, ` ${w.gt} `)
    .replace(/=/g, ` ${w.eq} `)
    .replace(/\+/g, ` ${w.plus} `)
    .replace(/(^|[\s(=])[-−–](?=\s*[\w(])/g, `$1 ${w.minus} `)
    .replace(/\s[-−–]\s/g, ` ${w.minus} `)
    .replace(/(\w)\s*\/\s*(\w)/g, `$1 ${w.over} $2`);

  s = s.replace(/(\d+(?:\.\d+)?)(?=[a-z(]|\s|$|[^\w])/gi, (_m, n: string) => ` ${numberWords(n, lang)} `);
  return s.replace(/\s+([,.?!।])/g, "$1").replace(/\s+/g, " ").trim();
}
