type Tok = { t: "num"; v: number; raw: string } | { t: "id"; v: string } | { t: "op"; v: string };
type Node = (vars: Record<string, number>) => number;

const FUNCS: Record<string, (x: number) => number> = { sqrt: Math.sqrt };
const CONSTS: Record<string, number> = { pi: Math.PI };

export function texToExpr(tex: string): string {
  let s = tex
    .replace(/\\left|\\right|\\[,;! ]|\\quad|\\qquad/g, "")
    .replace(/\\text\{[^{}]*\}|\\mathrm\{([^{}]*)\}/g, (_m, inner) => inner ?? "")
    .replace(/\\(?:d|t)?frac/g, "\\frac");
  for (let i = 0; i < 8 && /\\frac\{/.test(s); i++) s = s.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, "(($1)/($2))");
  for (let i = 0; i < 8 && /\\sqrt\{/.test(s); i++) s = s.replace(/\\sqrt\{([^{}]*)\}/g, "sqrt($1)");
  return s
    .replace(/\\times|\\cdot/g, "*")
    .replace(/\\div/g, "/")
    .replace(/\\pi/g, "pi")
    .replace(/[{]/g, "(")
    .replace(/[}]/g, ")");
}

function prepare(s: string): string {
  return texToExpr(s)
    .replace(/[−–—]/g, "-")
    .replace(/[×·]/g, "*")
    .replace(/÷/g, "/")
    .replace(/√/g, "sqrt")
    .replace(/π/g, "pi")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/\s+/g, "");
}

function tokenize(s: string): Tok[] | null {
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    const num = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (num) {
      out.push({ t: "num", v: Number(num[1]), raw: num[1] });
      i += num[1].length;
    } else if (/[a-z]/i.test(c)) {
      const word = /^(sqrt|pi)/i.exec(s.slice(i));
      const v = word ? word[1].toLowerCase() : c;
      out.push({ t: "id", v });
      i += v.length;
    } else if ("+-*/^()".includes(c)) {
      out.push({ t: "op", v: c });
      i++;
    } else return null;
  }
  return out;
}

function parse(toks: Tok[]): { node: Node; vars: Set<string> } | null {
  let p = 0;
  const vars = new Set<string>();
  const peek = () => toks[p];
  const isOp = (v: string) => peek()?.t === "op" && peek()!.v === v;
  const startsAtom = () => {
    const t = peek();
    return t !== undefined && (t.t !== "op" || t.v === "(");
  };

  function expr(): Node {
    let left = term();
    while (isOp("+") || isOp("-")) {
      const op = toks[p++].v;
      const l = left;
      const r = term();
      left = op === "+" ? (v) => l(v) + r(v) : (v) => l(v) - r(v);
    }
    return left;
  }
  function term(): Node {
    let left = unary();
    for (;;) {
      if (isOp("*") || isOp("/")) {
        const op = toks[p++].v;
        const l = left;
        const r = unary();
        left = op === "*" ? (v) => l(v) * r(v) : (v) => l(v) / r(v);
      } else if (startsAtom()) {
        const l = left;
        const r = power();
        left = (v) => l(v) * r(v);
      } else return left;
    }
  }
  function unary(): Node {
    if (isOp("-")) {
      p++;
      const inner = unary();
      return (v) => -inner(v);
    }
    if (isOp("+")) {
      p++;
      return unary();
    }
    return power();
  }
  function power(): Node {
    const base = atom();
    if (isOp("^")) {
      p++;
      const exp = unary();
      return (v) => base(v) ** exp(v);
    }
    return base;
  }
  function atom(): Node {
    const t = toks[p++];
    if (!t) throw new Error("end");
    if (t.t === "num") return () => t.v;
    if (t.t === "id") {
      const fn = FUNCS[t.v];
      if (fn) {
        const arg = isOp("(") ? atom() : power();
        return (v) => fn(arg(v));
      }
      if (t.v in CONSTS) return () => CONSTS[t.v];
      vars.add(t.v);
      return (v) => (t.v in v ? v[t.v] : NaN);
    }
    if (t.v === "(") {
      const inner = expr();
      if (!isOp(")")) throw new Error("paren");
      p++;
      return inner;
    }
    throw new Error("op");
  }

  try {
    const node = expr();
    if (p !== toks.length) return null;
    return { node, vars };
  } catch {
    return null;
  }
}

export function compile(source: string): { fn: Node; vars: string[] } | null {
  const toks = tokenize(prepare(source));
  if (!toks || toks.length === 0) return null;
  const parsed = parse(toks);
  return parsed ? { fn: parsed.node, vars: [...parsed.vars] } : null;
}

export function evaluate(source: string, vars: Record<string, number> = {}): number | null {
  const c = compile(source);
  if (!c) return null;
  const v = c.fn(vars);
  return Number.isFinite(v) ? v : null;
}

const SAMPLES = [0.37, 1.91, -2.43, 3.17, -0.71, 5.29];

function sampleVars(names: string[], k: number): Record<string, number> {
  return Object.fromEntries(names.map((n, j) => [n, SAMPLES[(k + j * 2) % SAMPLES.length] + j * 0.13]));
}

const near = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));

function decimals(raw: string): number {
  const m = /\.(\d+)\s*$/.exec(raw.trim());
  return m ? m[1].length : 0;
}

function sameExpr(a: string, b: string): boolean {
  const ca = compile(a);
  const cb = compile(b);
  if (!ca || !cb) return false;
  const names = [...new Set([...ca.vars, ...cb.vars])];
  if (names.length === 0) {
    const va = ca.fn({});
    const vb = cb.fn({});
    if (!Number.isFinite(va) || !Number.isFinite(vb)) return false;
    const d = decimals(a);
    if (d >= 2 && /^-?\d*\.\d+$/.test(a.trim()) && Math.abs(va - vb) <= 0.5 * 10 ** -d + 1e-12) return true;
    return near(va, vb);
  }
  for (let k = 0; k < SAMPLES.length; k++) {
    const vars = sampleVars(names, k);
    const va = ca.fn(vars);
    const vb = cb.fn(vars);
    if (!Number.isFinite(va) || !Number.isFinite(vb) || !near(va, vb, 1e-7)) return false;
  }
  return true;
}

function sameEquation(a: string, b: string): boolean {
  const [la, ra, ...xa] = a.split("=");
  const [lb, rb, ...xb] = b.split("=");
  if (xa.length || xb.length || !ra || !rb) return false;
  const fa = compile(`(${la})-(${ra})`);
  const fb = compile(`(${lb})-(${rb})`);
  if (!fa || !fb) return false;
  const names = [...new Set([...fa.vars, ...fb.vars])];
  let ratio: number | null = null;
  for (let k = 0; k < SAMPLES.length; k++) {
    const vars = sampleVars(names, k);
    const va = fa.fn(vars);
    const vb = fb.fn(vars);
    if (!Number.isFinite(va) || !Number.isFinite(vb)) return false;
    if (near(vb, 0, 1e-12)) {
      if (!near(va, 0, 1e-9)) return false;
      continue;
    }
    const r = va / vb;
    if (near(r, 0, 1e-12)) return false;
    if (ratio === null) ratio = r;
    else if (!near(r, ratio, 1e-7)) return false;
  }
  return ratio !== null;
}

const UNIT_TAIL = /(?:\s*(?:[a-z°²³/]+\.?))+$/i;
const CURRENCY = /^(?:₹|rs\.?|inr|`)\s*/i;

function cleanPart(s: string): string {
  return s
    .trim()
    .replace(/[−–—]/g, "-")
    .replace(/\.$/, "")
    .replace(CURRENCY, "")
    .trim();
}

function dropAssign(s: string): string {
  const m = /^[a-z]\s*=\s*([^=]+)$/i.exec(s);
  return m && !/[a-z]/i.test(m[1].replace(/sqrt|pi/gi, "")) ? m[1].trim() : s;
}

function dropUnits(s: string): string {
  const cut = s.replace(UNIT_TAIL, "").trim();
  return cut && /\d/.test(cut) && compile(cut)?.vars.length === 0 ? cut : s;
}

function words(s: string): string {
  return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function samePart(given: string, want: string): boolean {
  const g = cleanPart(given);
  const w = cleanPart(want);
  if (words(g) === words(w) && /\p{L}{3,}/u.test(w)) return true;
  if (g.replace(/\s+/g, "") === w.replace(/\s+/g, "")) return true;
  const wantEq = w.includes("=") && dropAssign(w) === w;
  const givenEq = g.includes("=") && dropAssign(g) === g;
  if (wantEq && givenEq) return sameEquation(g, w);
  const gv = dropAssign(g);
  const wv = dropAssign(w);
  if (sameExpr(gv, wv)) return true;
  const wNumeric = compile(wv)?.vars.length === 0;
  return wNumeric && sameExpr(dropUnits(gv), dropUnits(wv));
}

export function answerParts(s: string): string[] {
  return s
    .replace(/^\s*(?:the\s+)?(?:answer|roots?|solutions?)\s+(?:is|are)\s*:?/i, "")
    .split(/\s*(?:,|;|&|\band\b|\bor\b)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
}

function sameAnswer(given: string, want: string): boolean {
  if (samePart(given, want)) return true;
  const gp = answerParts(given);
  const wp = answerParts(want);
  if (gp.length !== wp.length || wp.length < 2) return false;
  const used = new Set<number>();
  return wp.every((w) => {
    const i = gp.findIndex((g, k) => !used.has(k) && samePart(g, w));
    if (i < 0) return false;
    used.add(i);
    return true;
  });
}

export type AnswerResult = { correct: true } | { correct: false; empty?: boolean; partCount?: { given: number; want: number } };

export function checkAnswer(given: string, answer: string, accept: string[] = []): AnswerResult {
  if (!given.trim()) return { correct: false, empty: true };
  if ([answer, ...accept].some((want) => want.trim() && sameAnswer(given, want))) return { correct: true };
  const g = answerParts(given).length;
  const w = answerParts(answer).length;
  return g !== w ? { correct: false, partCount: { given: g, want: w } } : { correct: false };
}

export type Arithmetic = "holds" | "fails" | "unknown";

export function checkArithmetic(line: string): Arithmetic {
  if (/[<>≤≥≠]|\\(?:le|ge|neq|ne|lt|gt)\b|\\Rightarrow|→|\\to\b/.test(line)) return "unknown";
  const sides = texToExpr(line)
    .replace(/\\[a-z]+/gi, "")
    .split("=")
    .map((s) => s.trim())
    .filter(Boolean);
  if (sides.length < 2) return "unknown";
  const compiled = sides.map((s) => compile(s));
  if (compiled.some((c) => !c)) return "unknown";
  const names = [...new Set(compiled.flatMap((c) => c!.vars))];
  if (names.length === 0) {
    const values = compiled.map((c) => c!.fn({}));
    if (values.some((v) => !Number.isFinite(v))) return "unknown";
    return sides.every((s, i) => i === 0 || sameExpr(s, sides[0]) || sameExpr(sides[0], s)) ? "holds" : "fails";
  }
  return sides.every((s, i) => i === 0 || sameExpr(s, sides[0])) ? "holds" : "unknown";
}
