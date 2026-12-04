import type { SpeechLang } from "./speech";
import type { Unit } from "./types";
import { stepNote } from "./voice";

export interface BoardState {
  unit: number;
  step: number;
  why: boolean;
  hints: number;
  solution: boolean;
  solved: number[];
  skipped: number[];
  nav: number;
}

export type BoardAction =
  | { type: "next" }
  | { type: "back" }
  | { type: "why"; open?: boolean }
  | { type: "hint" }
  | { type: "solution" }
  | { type: "unit"; index: number }
  | { type: "solve" }
  | { type: "skip" };

export const initialBoard: BoardState = { unit: 0, step: -1, why: false, hints: 0, solution: false, solved: [], skipped: [], nav: 0 };

export function isWaiting(units: Unit[], s: BoardState): boolean {
  const u = units[s.unit];
  const step = u?.kind === "worked_example" ? u.steps[s.step] : undefined;
  return Boolean(step?.tryIt && !s.solved.includes(s.step) && !s.skipped.includes(s.step));
}

export function stepView(units: Unit[], s: BoardState, index: number): "prompt" | "full" | "hidden" {
  const u = units[s.unit];
  if (u?.kind !== "worked_example" || index > s.step || index >= u.steps.length) return "hidden";
  return index === s.step && isWaiting(units, s) ? "prompt" : "full";
}

const atUnit = (units: Unit[], s: BoardState, index: number): BoardState => ({
  ...initialBoard,
  unit: Math.max(0, Math.min(units.length - 1, index)),
  nav: s.nav + 1,
});

export function reduceBoard(units: Unit[], s: BoardState, a: BoardAction): BoardState {
  const u = units[s.unit];
  const worked = u?.kind === "worked_example";
  const waiting = isWaiting(units, s);
  const bump = (next: Partial<BoardState>): BoardState => ({ ...s, ...next, nav: s.nav + 1 });
  switch (a.type) {
    case "next":
      if (worked && waiting) return bump({ skipped: [...s.skipped, s.step] });
      if (worked && s.step < u.steps.length) return bump({ step: s.step + 1, why: false });
      return s.unit < units.length - 1 ? atUnit(units, s, s.unit + 1) : s;
    case "back":
      if (worked && s.step >= 0) return bump({ step: s.step - 1, why: false });
      return s.unit > 0 ? atUnit(units, s, s.unit - 1) : s;
    case "skip":
      return waiting ? bump({ skipped: [...s.skipped, s.step] }) : s;
    case "solve":
      return waiting ? bump({ solved: [...s.solved, s.step] }) : s;
    case "why":
      return { ...s, why: a.open ?? !s.why };
    case "hint":
      return u?.kind === "exercise" ? { ...s, hints: Math.min(u.hints.length, s.hints + 1) } : { ...s, why: true };
    case "solution":
      return { ...s, solution: true };
    case "unit":
      return atUnit(units, s, a.index);
  }
}

export function atEnd(units: Unit[], s: BoardState): boolean {
  const u = units[s.unit];
  return s.unit === units.length - 1 && (u.kind !== "worked_example" || s.step >= u.steps.length);
}

export function boardNote(units: Unit[], s: BoardState, lang: SpeechLang, plain: boolean): string {
  const unit = units[s.unit];
  const worked = unit.kind === "worked_example";
  const steps = unit.steps;
  const current = worked && s.step >= 0 && s.step < steps.length ? steps[s.step] : null;
  const waiting = isWaiting(units, s);
  const chem = unit.kind === "equation";
  const label = worked
    ? s.step < 0
      ? "the question"
      : s.step >= steps.length
        ? "the final answer"
        : `step ${s.step + 1} of ${steps.length}`
    : unit.kind.replace("_", " ");
  const say = current
    ? waiting
      ? `Ask the student to try this themselves and wait for them to type it; do not give the answer: ${current.tryIt!.prompt}`
      : s.why && current.why
        ? current.why
        : current.say
    : worked && s.step < 0
      ? (unit.question ?? unit.title)
      : worked
        ? `The answer: ${unit.finalAnswer ?? ""}. ${unit.check ?? ""}`
        : unit.say.join(" ") || unit.question || unit.title;
  const show = current && !waiting ? current.show : chem ? unit.equation : unit.show[0];
  return stepNote({ unitTitle: unit.title, stepLabel: label, say, show: plain ? undefined : show, lang, chem, why: s.why && Boolean(current?.why) });
}

export interface Segment {
  math: boolean;
  text: string;
}

const WORD = /^(?:[A-Za-z]{2,}|[aAI]|i\.e\.|e\.g\.)[,.;:!?]*$/;
const MATH_WORDS = new Set(["sin", "cos", "tan", "log", "LHS", "RHS"]);

function merge(parts: Segment[]): Segment[] {
  const out: Segment[] = [];
  for (const p of parts) {
    if (!p.text.trim()) {
      if (out.length) out[out.length - 1].text += p.text;
      continue;
    }
    const last = out[out.length - 1];
    if (last && last.math === p.math) last.text += p.text;
    else out.push({ ...p });
  }
  return out;
}

export function splitProse(line: string): Segment[] {
  if (/\$[^$]+\$/.test(line)) return merge(line.split(/\$([^$]+)\$/).map((text, i) => ({ math: i % 2 === 1, text })));
  if (/\\text\{/.test(line)) return merge(line.split(/\\text\{([^{}]*)\}/).map((text, i) => ({ math: i % 2 === 0, text: i % 2 === 0 ? text : ` ${text} ` })));
  const stripped = line.replace(/\\[a-zA-Z]+/g, " ");
  if (!/\p{L}{3,}\s+\p{L}{3,}/u.test(stripped)) return [{ math: true, text: line }];
  const parts: Segment[] = [];
  for (const token of line.split(/(\s+)/)) {
    if (/^\s+$/.test(token)) {
      parts.push({ math: parts[parts.length - 1]?.math ?? false, text: token });
      continue;
    }
    const word = WORD.test(token) && !MATH_WORDS.has(token.replace(/[,.;:!?]+$/, ""));
    const punct = /[,.;:!?]+$/.exec(token)?.[0] ?? "";
    if (!word && punct && token.length > punct.length) {
      parts.push({ math: true, text: token.slice(0, -punct.length) }, { math: false, text: punct });
    } else parts.push({ math: !word, text: token });
  }
  return merge(parts);
}
