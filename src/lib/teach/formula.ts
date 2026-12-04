const ELEMENTS = new Set(
  "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu".split(" "),
);
const DIATOMIC = new Set(["H2", "N2", "O2", "F2", "Cl2", "Br2", "I2", "O3", "P4", "S8"]);

export interface FormulaPart {
  text: string;
  sub?: boolean;
}

const CANDIDATE = /(?<![A-Za-z])(?:[A-Z][a-z]?\d*|\((?:[A-Z][a-z]?\d*)+\)\d*)+(?![A-Za-z0-9])/g;
const ATOM = /[A-Z][a-z]?/g;

export function isFormula(token: string): boolean {
  if (!/[A-Za-z)]\d/.test(token)) return false;
  const atoms = token.match(ATOM) ?? [];
  if (!atoms.every((a) => ELEMENTS.has(a))) return false;
  return atoms.length > 1 || DIATOMIC.has(token);
}

export function formulaParts(text: string): FormulaPart[] {
  const parts: FormulaPart[] = [];
  let last = 0;
  const push = (t: string, sub?: boolean) => t && parts.push(sub ? { text: t, sub } : { text: t });
  for (const m of text.matchAll(CANDIDATE)) {
    if (!isFormula(m[0])) continue;
    push(text.slice(last, m.index));
    for (const piece of m[0].split(/(?<=[A-Za-z)])(\d+)/)) push(piece, /^\d+$/.test(piece));
    last = m.index + m[0].length;
  }
  push(text.slice(last));
  return parts;
}
