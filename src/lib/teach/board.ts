import type { SpeechLang } from "./speech";
import { plainEquation } from "./chem";
import { isFormula } from "./formula";
import type { TryIt, Unit } from "./types";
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
const MATH_SIGNAL = /[=^*/<>≤≥√]|\s[-+−×]\s|\d\s*[-+−×]\s*\d|\d[a-zA-Z]|[a-zA-Z]\d|\\[a-zA-Z]|^[a-zA-Z]$/;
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
  if (!/\p{L}{3,}\s+(?:[aAI]\s+)?\p{L}{3,}/u.test(stripped)) return [{ math: MATH_SIGNAL.test(line), text: line }];
  const parts: (Segment & { num?: boolean })[] = [];
  for (const token of line.split(/(\s+)/)) {
    if (/^\s+$/.test(token)) {
      parts.push({ math: parts[parts.length - 1]?.math ?? false, text: token });
      continue;
    }
    const word = WORD.test(token) && !MATH_WORDS.has(token.replace(/[,.;:!?]+$/, ""));
    const punct = /[,.;:!?]+$/.exec(token)?.[0] ?? "";
    const core = punct ? token.slice(0, -punct.length) : token;
    const num = /^\d+(?:\.\d+)?$/.test(core);
    if (!word && punct && core) parts.push({ math: true, text: core, num }, { math: false, text: punct });
    else parts.push({ math: !word, text: token, num });
  }
  const near = (i: number, step: number) => {
    for (let k = i + step; k >= 0 && k < parts.length; k += step) if (parts[k].text.trim() && !parts[k].num) return parts[k].math;
    return false;
  };
  parts.forEach((p, i) => {
    if (p.num) p.math = near(i, -1) || near(i, 1);
  });
  return merge(parts.map(({ math, text }) => ({ math, text })));
}

const NUMBER = /^-?\d+(?:\.\d+)?$/;
const CANDIDATE = /(?<![A-Za-z])(?:[A-Z][a-z]?\d*|\([A-Za-z0-9]+\)\d*)+(?![A-Za-z0-9])/g;
const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&");

export function showsAnswer(show: string, tryIt: TryIt): boolean {
  const answer = tryIt.answer.trim().replace(/^[a-z]\s*=\s*/i, "");
  if (!NUMBER.test(answer)) return false;
  const formula = plainEquation(tryIt.prompt).match(CANDIDATE)?.find(isFormula);
  const tail = formula ? `\\s*${escape(formula)}(?![A-Za-z0-9])` : "(?![\\d.])";
  return new RegExp(`(?<![\\w.^])${escape(answer)}${tail}`).test(plainEquation(show));
}

export function alignTries(units: Unit[]): Unit[] {
  return units.map((u) => {
    if (u.kind !== "worked_example") return u;
    let steps = u.steps;
    u.steps.forEach((step, i) => {
      const tryIt = step.tryIt;
      if (!tryIt) return;
      const at = steps.findIndex((s) => showsAnswer(s.show, tryIt));
      if (at < 0 || at === i || steps[at].tryIt) return;
      steps = steps.map((s, k) => (k === at ? { ...s, tryIt } : k === i ? { ...s, tryIt: undefined } : s));
    });
    return steps === u.steps ? u : { ...u, steps };
  });
}

export function nextLabel(units: Unit[], s: BoardState): string {
  const u = units[s.unit];
  if (u?.kind === "worked_example" && s.step < u.steps.length) {
    if (isWaiting(units, s)) return "Show me";
    if (s.step < 0) return "Start example";
    return s.step === u.steps.length - 1 ? "Final answer" : "Next step";
  }
  return atEnd(units, s) ? "Done" : "Next";
}

export function stepCounter(units: Unit[], s: BoardState): string | null {
  const u = units[s.unit];
  if (u?.kind !== "worked_example" || !u.steps.length) return null;
  if (s.step < 0) return `${u.steps.length} steps`;
  return s.step >= u.steps.length ? "Final answer" : `Step ${s.step + 1} of ${u.steps.length}`;
}

export function laterTry(unit: Unit, index: number): boolean {
  return unit.steps.slice(index + 1).some((s) => s.tryIt);
}

const KIND_WORDS = /^(?:idea|ideas|definition|definitions|formula|formulas|example|examples|equation|equations|activity|figure|exercise|exercises|practice)$/i;
const STOP = /^(?:and|or|of|the|a|an|for|with|in|on|to|by|from|is|are|its|their|how|what|why)$/i;
const CHIP_MAX = 22;

function phrase(title: string, strict: boolean): string {
  const out: string[] = [];
  for (const raw of title.split(/\s+/)) {
    const w = raw.replace(/^[("']+|[)"',:;.!?]+$/g, "");
    if (!w || KIND_WORDS.test(w)) continue;
    if (STOP.test(w)) {
      if (strict && out.length >= 2) break;
      continue;
    }
    const word = out.length && /^[A-Z][a-z]+$/.test(w) ? w.toLowerCase() : w;
    if ([...out, word].join(" ").length > CHIP_MAX) break;
    out.push(word);
    if (strict && (out.length >= 3 || /[,:;)]$/.test(raw))) break;
  }
  return out.join(" ") || title.slice(0, CHIP_MAX);
}

const FILLER = /^(?:complete|introduction|overview|basic|simple|understanding|more|about|general|examples?|exercises?|activity|figure|ideas?|practice)$/i;
const SOFT = /^(?:chemical|physical|common|important|different|various|new)$/i;
const sentence = (ws: string[]) => ws.map((w, i) => (i && /^[A-Z][a-z]+$/.test(w) ? w.toLowerCase() : i ? w : w[0].toUpperCase() + w.slice(1))).join(" ");

function nounPhrase(title: string): string {
  const tokens = title.split(/\s+/).map((raw) => ({ w: raw.replace(/^[("']+|[)"',:;.!?]+$/g, ""), end: /[,:;()]$/.test(raw) || /^\(/.test(raw) }));
  const kept = tokens.filter((t) => t.w && !FILLER.test(t.w));
  while (kept.length && STOP.test(kept[0].w)) kept.shift();
  const head: string[] = [];
  let k = 0;
  for (; k < kept.length; k++) {
    const { w, end } = kept[k];
    if (STOP.test(w) || (head.length && /ing$/.test(w))) break;
    head.push(w);
    if (end) {
      k = kept.length;
      break;
    }
  }
  const joiner = kept[k]?.w.toLowerCase();
  const rest: string[] = [];
  for (let j = k + 1; j < kept.length; j++) {
    if (STOP.test(kept[j].w)) {
      if (rest.length) break;
      continue;
    }
    if (/ing$/.test(kept[j].w) && rest.length) break;
    rest.push(kept[j].w);
    if (kept[j].end) break;
  }
  const fits = (ws: string[]) => ws.join(" ").length <= CHIP_MAX;
  const firm = head.filter((w, i) => i === head.length - 1 || !SOFT.test(w));
  let words = fits(head) ? head : fits(firm) ? firm : head.slice(0, 2);
  if (head.length === 1 && rest.length && joiner && !/ing$/.test(joiner)) {
    const options =
      joiner === "of"
        ? [[...rest.slice(0, 2), head[0]], [rest[0], head[0]]]
        : joiner === "and"
          ? [[head[0], "&", rest[0]]]
          : [[head[0], rest[rest.length - 1]]];
    words = options.find((o) => o.join(" ").length <= CHIP_MAX) ?? head;
  }
  if (!words.length) return phrase(title, true);
  const out: string[] = [];
  for (const w of words) if ([...out, w].join(" ").length <= CHIP_MAX) out.push(w);
  return sentence(out.length ? out : [words[0].slice(0, CHIP_MAX)]);
}

function chipLabel(u: Unit): string {
  const t = u.title.trim();
  const patterns: [RegExp, (m: RegExpExecArray) => string][] = [
    [/^Example\s+(\d+(?:\s*\([ivx]+\))?)/i, (m) => `Example ${m[1]}`],
    [/^Activity\s+([\d.]*\d)/i, (m) => `Activity ${m[1]}`],
    [/^Fig(?:ure)?\.?\s+([\d.]*\d)/i, (m) => `Fig ${m[1]}`],
    [/^Exercise\s+([\d.]*\d)\s*,?\s*Q(?:uestion)?\.?\s*(\d+)/i, (m) => `Ex ${m[1]} Q${m[2]}`],
    [/^End[- ]of[- ]Chapter\s+Exercises?\s*(?:Q(?:uestion)?\.?\s*)?(\d+)/i, (m) => `Ex ${m[1]}`],
    [/^Exercise\s+([\d.]*\d)/i, (m) => `Ex ${m[1]}`],
    [/^In[- ]text\s+Questions?\s*(?:\(?\s*)?(?:on\s+)?Page\s+(\d+)/i, (m) => `Question p.${m[1]}`],
  ];
  for (const [re, label] of patterns) {
    const m = re.exec(t);
    if (m) return label(m);
  }
  if (t.length <= CHIP_MAX) return t;
  return nounPhrase(t);
}

const PATTERNED = /^(?:Example|Activity|Ex|Fig|Question p\.)\s?\S/;

function counts(labels: string[]): Map<string, number> {
  const total = new Map<string, number>();
  for (const l of labels) total.set(l, (total.get(l) ?? 0) + 1);
  return total;
}

export function chipLabels(units: Unit[]): string[] {
  let labels = units.map(chipLabel);
  const first = counts(labels);
  labels = labels.map((l, i) => ((first.get(l) ?? 0) > 1 && !PATTERNED.test(l) ? phrase(units[i].title.trim(), false) : l));
  const total = counts(labels);
  const seen = new Map<string, number>();
  return labels.map((l) => {
    if ((total.get(l) ?? 0) < 2) return l;
    const n = (seen.get(l) ?? 0) + 1;
    seen.set(l, n);
    return `${l} (${n})`;
  });
}
