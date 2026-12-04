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
