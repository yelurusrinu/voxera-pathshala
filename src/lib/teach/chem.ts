import { isFormula } from "./formula";

export interface AtomRow {
  element: string;
  left: number;
  right: number;
}

const STATE = /\((?:s|l|g|aq)\)/g;
const ARROW = /\s*(?:-{1,2}[^->]*-{1,2}>|→|⟶|->|=>|\\rightarrow|\\longrightarrow|\\to)\s*/;

export function plainEquation(eq: string): string {
  return eq
    .replace(/\\(?:mathrm|text|ce)\{([^{}]*)\}/g, "$1")
    .replace(/_\{?(\d+)\}?/g, "$1")
    .replace(/[₀-₉]/g, (d) => String(d.charCodeAt(0) - 0x2080))
    .replace(/[{}]/g, "")
    .replace(/\\,/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function countFormula(formula: string, into: Map<string, number>, times: number) {
  const stack: Map<string, number>[] = [new Map()];
  const re = /([A-Z][a-z]?)(\d*)|\(|\)(\d*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(formula))) {
    if (m[0] === "(") stack.push(new Map());
    else if (m[0].startsWith(")")) {
      const group = stack.pop();
      const k = Number(m[3] || 1);
      const top = stack[stack.length - 1];
      if (!group || !top) return false;
      for (const [el, n] of group) top.set(el, (top.get(el) ?? 0) + n * k);
    } else {
      const top = stack[stack.length - 1];
      top.set(m[1], (top.get(m[1]) ?? 0) + Number(m[2] || 1));
    }
  }
  if (stack.length !== 1) return false;
  for (const [el, n] of stack[0]) into.set(el, (into.get(el) ?? 0) + n * times);
  return true;
}

function countSide(side: string): Map<string, number> | null {
  const counts = new Map<string, number>();
  for (const raw of side.split(/\s+\+\s+|\s*\+\s*(?=\d*[A-Z(])/)) {
    const term = raw.replace(STATE, "").trim();
    if (!term || /^[a-z]/.test(term) || /^(heat|energy|light)/i.test(term)) continue;
    const m = /^(\d*)\s*([A-Z(][A-Za-z0-9()]*)$/.exec(term);
    if (!m) return null;
    if (!countFormula(m[2], counts, Number(m[1] || 1))) return null;
  }
  return counts.size ? counts : null;
}

export function atomTable(eq: string): { rows: AtomRow[]; balanced: boolean } | null {
  const parts = plainEquation(eq).replace(/\(\d+\.\d+\)\s*$/, "").split(ARROW);
  if (parts.length !== 2) return null;
  const left = countSide(parts[0]);
  const right = countSide(parts[1].replace(/\s*\(\d+\.\d+\)\s*$/, ""));
  if (!left || !right) return null;
  const elements = [...new Set([...left.keys(), ...right.keys()])];
  const rows = elements.map((element) => ({ element, left: left.get(element) ?? 0, right: right.get(element) ?? 0 }));
  return { rows, balanced: rows.every((r) => r.left === r.right) };
}

const TERM = /^(\d*)\s*([A-Z(][A-Za-z0-9()]*)$/;

export function speciesOf(eq: string): { left: string[]; right: string[] } | null {
  const parts = plainEquation(eq).replace(STATE, "").split(ARROW);
  if (parts.length !== 2) return null;
  const side = (s: string) => s.split(/\s*\+\s*/).map((t) => TERM.exec(t.trim())?.[2] ?? "");
  const left = side(parts[0]);
  const right = side(parts[1]);
  return left.every(Boolean) && right.every(Boolean) ? { left, right } : null;
}

export function balanceEquation(eq: string, maxCoeff = 8): string | null {
  const sp = speciesOf(eq);
  if (!sp) return null;
  const all = [...sp.left, ...sp.right];
  if (all.length > 6) return null;
  const coeffs = all.map(() => 1);
  const render = () => {
    const term = (f: string, i: number) => `${coeffs[i] > 1 ? coeffs[i] : ""}${f}`;
    return `${sp.left.map((f, i) => term(f, i)).join(" + ")} -> ${sp.right.map((f, i) => term(f, i + sp.left.length)).join(" + ")}`;
  };
  for (;;) {
    const candidate = render();
    if (atomTable(candidate)?.balanced) return candidate;
    let k = 0;
    while (k < coeffs.length && coeffs[k] === maxCoeff) coeffs[k++] = 1;
    if (k === coeffs.length) return null;
    coeffs[k]++;
  }
}

const WORD_EQUATION = /[a-z]{3,}/;

function wordEquationTex(eq: string): string {
  return eq
    .split(/(\s*\+\s*|\s*(?:→|⟶|->)\s*)/)
    .map((part) => (/^\s*\+\s*$/.test(part) ? " + " : /^\s*(?:→|⟶|->)\s*$/.test(part) ? " \\rightarrow " : part.trim() ? `\\text{${part.trim()}}` : ""))
    .join("");
}

export function chemTex(eq: string): string {
  const words = plainEquation(eq).replace(/\s*\(\d+\.\d+\)\s*$/, "");
  const bare = words.replace(/-{1,2}[^->]+?-{1,2}>/g, " ").replace(/\\[a-zA-Z]+(?:\{[^}]*\})?/g, "");
  if (WORD_EQUATION.test(bare) && !/\d|[A-Z][a-z]?[A-Z]/.test(bare)) return wordEquationTex(words);
  const body = plainEquation(eq)
    .replace(/\s*\(\d+\.\d+\)\s*$/, "")
    .replace(/([A-Za-z)])(\d+)/g, "$1_{$2}")
    .replace(/\s*-{1,2}([^->]+?)-{1,2}>\s*/g, (_m, on: string) => ` \\xrightarrow{\\text{${on.trim()}}} `)
    .replace(/\s*(?:→|⟶|->)\s*/g, " \\rightarrow ");
  return `\\mathrm{${body}}`;
}

const ELEMENT_ONLY = /^(?:[A-Z][a-z]?\d*|\([A-Za-z0-9]+\)\d*)+$/;

export function chemEquationTex(text: string): string | null {
  const plain = plainEquation(text);
  if (!ARROW.test(plain) || /\\(?!rightarrow|longrightarrow|to\b)[a-zA-Z]/.test(plain)) return null;
  const sp = speciesOf(plain);
  if (!sp) return null;
  const all = [...sp.left, ...sp.right];
  if (!all.every((f) => ELEMENT_ONLY.test(f) && (isFormula(f) || /^[A-Z][a-z]?$/.test(f)))) return null;
  if (!all.some((f) => isFormula(f))) return null;
  return chemTex(plain);
}
