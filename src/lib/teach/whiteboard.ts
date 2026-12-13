import type { Board, BoardLine } from "@/lib/board/types";
import { checkAnswer, checkArithmetic } from "./check";
import { atomTable, balanceEquation, plainEquation, speciesOf } from "./chem";
import { mathToSpeech } from "./speech";
import type { TeachPlan, Unit } from "./types";

export const MAX_LINES = 12;
const KINDS = ["math", "text", "chem", "table", "label"] as const;
type Kind = BoardLine["kind"];

export interface BoardMeta {
  id?: string;
  source: Board["source"];
  bookId: string;
  chapter: number;
}

export interface DroppedLine {
  line: number;
  shown: string;
  reason: string;
}

export interface Normalised {
  board: Board | null;
  dropped: DroppedLine[];
  error?: string;
}

const str = (v: unknown, max: number): string | undefined => {
  if (typeof v !== "string") return undefined;
  const s = v.replace(/\s+/g, " ").trim().slice(0, max);
  return s || undefined;
};

function table(v: unknown): BoardLine["table"] | undefined {
  if (!v || typeof v !== "object") return undefined;
  const t = v as { head?: unknown; rows?: unknown };
  const head = Array.isArray(t.head) ? t.head.slice(0, 6).map((h) => str(typeof h === "number" ? String(h) : h, 40) ?? "") : [];
  const rows = Array.isArray(t.rows)
    ? t.rows
        .filter(Array.isArray)
        .slice(0, 8)
        .map((r: unknown[]) => r.slice(0, 6).map((c) => str(typeof c === "number" ? String(c) : c, 60) ?? ""))
    : [];
  return head.length || rows.length ? { head, rows } : undefined;
}

export function shownText(line: BoardLine): string {
  return line.tex ?? line.chem ?? line.text ?? (line.table ? (line.table.head.join(" | ") || (line.table.rows[0] ?? []).join(" | ")) : "");
}

const SKELETAL = /\b(?:unbalanced|skeletal|not (?:yet )?balanced|before balancing)\b|असंतुलित|కంకాళ|అసమతుల్య|ಅಸಮತೋಲ|ಅಸಂತುಲಿತ|சமநிலையற்ற|சமன்செய்யப்படாத|അസന്തുലിത|সমতাবিহীন|অসমতুল|અસંતુલિત|ਅਸੰਤੁਲਿਤ/i;

export function checkLine(line: BoardLine): NonNullable<BoardLine["check"]> {
  if (line.kind === "chem" && line.chem) {
    const atoms = atomTable(line.chem);
    if (!atoms) return { status: "unchecked" };
    if (atoms.balanced) return { status: "verified" };
    if (SKELETAL.test(`${line.say ?? ""} ${line.text ?? ""} ${line.why ?? ""}`)) return { status: "unchecked", note: "Skeletal equation, not balanced yet." };
    const off = atoms.rows.find((r) => r.left !== r.right)!;
    return { status: "wrong", note: `Not balanced: ${off.element} has ${off.left} on the left and ${off.right} on the right.` };
  }
  if ((line.kind === "text" || line.kind === "label") && line.text && /[a-z]{3}/i.test(line.text.replace(/\\[a-z]+/gi, ""))) {
    const plain = line.text.replace(/\\(?:times|cdot)/g, "×").replace(/\\div/g, "÷");
    const runs = [...plain.matchAll(MATH_RUN)].map((m) => m[0]).filter((r) => /\d/.test(r));
    const checks = runs.map((r) => numericPairs(r));
    return checks.find((c) => c.status === "wrong") ?? (checks.length && checks.every((c) => c.status === "verified") ? { status: "verified" } : { status: "unchecked" });
  }
  const maths = line.kind === "math" ? line.tex : line.text;
  if (!maths || !/=/.test(maths) || !/\d/.test(maths)) return { status: "unchecked" };
  const verdict = checkArithmetic(maths);
  if (verdict === "holds") return { status: "verified" };
  if (verdict === "fails") return { status: "wrong", note: "The two sides are not equal." };
  return numericPairs(maths);
}

function numericPairs(line: string): NonNullable<BoardLine["check"]> {
  const sides = line.replace(/(?<=[\d)]\s*)[×x](?=\s*[\d(])/g, "*").replace(/÷/g, "/").replace(/−/g, "-").split("=").map((s) => s.trim());
  const numeric = sides.map((s) => Boolean(s) && !/[a-zA-Z]/.test(s.replace(/\\(?:times|div|cdot|frac|sqrt|left|right)/g, "")));
  let pairs = 0;
  for (let i = 1; i < sides.length; i++) {
    if (!numeric[i] || !numeric[i - 1]) continue;
    const verdict = checkArithmetic(`${sides[i - 1]} = ${sides[i]}`);
    if (verdict === "fails") return { status: "wrong", note: `${sides[i - 1]} is not ${sides[i]}.` };
    if (verdict === "holds") pairs++;
  }
  return pairs > 0 && numeric.slice(1).every(Boolean) ? { status: "verified" } : { status: "unchecked" };
}

const SENTENCE = /[^.?!।]+[.?!।]+(?=\s|$)/g;
const USEFUL = /\b(?:because|so|therefore|means|called|law|balanced?|equal|conserv\w*|new substance|react\w*|forms?|changes?)\b|\d|[A-Z][a-z]?\d/gi;

function tidySentence(raw: string): string {
  const s = raw.replace(/\s+/g, " ").trim().replace(/^(?:so|okay|ok|well|now|see|right|and|but)[,\s]+/i, "").replace(/[.।]$/, "");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function usable(s: string): boolean {
  return s.length <= 140 && s.split(" ").length >= 4 && !/\?$/.test(s);
}

export function keyPoints(caption: string, max = 5): string[] {
  return (caption.match(SENTENCE) ?? []).map(tidySentence).filter(usable).slice(0, max);
}

export function answerPoints(answer: string, max = 3): string[] {
  const all = (answer.match(SENTENCE) ?? []).map(tidySentence).filter(usable);
  const score = (s: string) => (s.match(USEFUL) ?? []).length;
  const best = all
    .map((s, i) => ({ s, i, n: score(s) }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, max)
    .sort((a, b) => a.i - b.i);
  return best.map((b) => b.s);
}

export function captionBoard(caption: string, meta: Omit<BoardMeta, "source">, title = "Key points"): Board | null {
  const points = keyPoints(caption);
  if (!points.length) return null;
  const lines = points.map((text) => ({ kind: "text", text, say: text }));
  return normaliseBoard({ title, lines }, { ...meta, id: meta.id ?? "explain", source: "tutor" }).board;
}

function readLine(raw: unknown): BoardLine | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const tableOnly = r.table && typeof r.table === "object" && !str(r.text, 300);
  const kind = tableOnly ? "table" : (KINDS as readonly string[]).includes(String(r.kind)) ? (r.kind as Kind) : r.chem ? "chem" : r.tex ? "math" : "text";
  const text = str(r.text, 300);
  const line: BoardLine = { id: "", kind };
  if (kind === "math") line.tex = str(r.tex, 300) ?? text;
  else if (kind === "chem") line.chem = (str(r.chem, 200) ?? text)?.replace(/\s+(?:arrow|gives|yields|forms|→)\s+/gi, " -> ");
  else if (kind === "table") line.table = table(r.table);
  else line.text = text;
  if (!shownText(line)) return null;
  const say = str(r.say, 300);
  const why = str(r.why, 300);
  if (say) line.say = say;
  if (why) line.why = why;
  return line;
}

function speciesKey(eq: string | undefined): string | null {
  const sp = eq ? speciesOf(eq) : null;
  return sp ? `${[...sp.left].sort().join("+")}>${[...sp.right].sort().join("+")}` : null;
}

export function normaliseBoard(raw: unknown, meta: BoardMeta): Normalised {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rawLines = Array.isArray(r.lines) ? r.lines.slice(0, MAX_LINES) : [];
  if (!rawLines.length) return { board: null, dropped: [], error: "The board needs at least one line." };
  const lines: BoardLine[] = [];
  const dropped: DroppedLine[] = [];
  const read = rawLines.map(readLine);
  // Step-by-step balancing shows half-balanced equations on purpose; checking each as final made the tutor apologise for "slips" in a loop.
  const lastBalanced = read.reduce((at, l, i) => (l?.kind === "chem" && l.chem && atomTable(l.chem)?.balanced ? i : at), -1);
  const finalSpecies = lastBalanced >= 0 ? speciesKey(read[lastBalanced]?.chem) : null;
  read.forEach((line, i) => {
    if (!line) {
      dropped.push({ line: i + 1, shown: "", reason: "It was empty." });
      return;
    }
    const first = checkLine(line);
    const check = first.status === "wrong" && line.kind === "chem" && i < lastBalanced && finalSpecies !== null && speciesKey(line.chem) === finalSpecies ? { status: "unchecked" as const, note: "A balancing step, not balanced yet." } : first;
    if (check.status === "wrong") {
      dropped.push({ line: i + 1, shown: shownText(line), reason: check.note ?? "It is wrong." });
      return;
    }
    lines.push({ ...line, id: `l${i + 1}`, check });
  });
  if (!lines.length) return { board: null, dropped, error: "Every line was wrong or empty, so nothing was shown." };
  const board: Board = {
    id: meta.id ?? `${meta.source}-${Date.now().toString(36)}`,
    title: str(r.title, 80) ?? "On the board",
    source: meta.source,
    bookId: meta.bookId,
    chapter: meta.chapter,
    lines,
  };
  const tryIt = r.tryIt as Record<string, unknown> | undefined;
  const prompt = str(tryIt?.prompt, 200);
  const answer = str(tryIt?.answer, 120);
  const at = Number(tryIt?.lineIndex);
  if (prompt && answer && Number.isInteger(at) && at >= 0 && at < lines.length) {
    const accept = Array.isArray(tryIt?.accept) ? tryIt.accept.map((a) => str(a, 120)).filter((a): a is string => Boolean(a)).slice(0, 6) : undefined;
    board.tryIt = { lineIndex: at, prompt, answer, ...(accept?.length ? { accept } : {}) };
  }
  return { board, dropped };
}

export function boardToolResult(n: Normalised): Record<string, unknown> {
  if (!n.board) {
    return {
      error: n.error,
      wrong_lines: n.dropped,
      note: "Nothing is on the board. Work the lines out again carefully, then call show_on_board with the corrected lines.",
    };
  }
  const shown = n.board.lines.length;
  if (!n.dropped.length) return { shown, note: "The board is open. Now teach it: go through the lines in order, say each line's say text and add a sentence or two on what it means or why the step is done, slowly, one line at a time. This is the main explanation, so never skip it. Do not repeat anything you said before the board opened." };
  return {
    shown,
    wrong_lines: n.dropped,
    note: `The app removed ${n.dropped.length === 1 ? "a wrong line" : `${n.dropped.length} wrong lines`} from the board. Tell the student you made a slip in one short sentence, say the correct step, and call show_on_board again with the fixed lines. Do not repeat what you already said.`,
  };
}

const words = (s: string): string[] =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .split(/\s+/)
    .filter(Boolean);

const STOP = new Set(["the", "a", "an", "and", "of", "to", "is", "so", "we", "it", "this", "that", "in", "on", "by", "now"]);

function keyWords(say: string): string[] {
  return words(say)
    .filter((w) => !STOP.has(w))
    .slice(0, 6);
}

function findKeys(caption: string[], keys: string[], from: number): number {
  if (!keys.length) return -1;
  const need = Math.max(1, Math.ceil(keys.length * 0.6));
  const span = keys.length + 4;
  for (let start = from; start < caption.length; start++) {
    if (!keys.includes(caption[start])) continue;
    const window = caption.slice(start, start + span);
    const hits = keys.filter((k) => window.includes(k));
    if (hits.length >= need) return start + Math.max(...hits.map((k) => window.lastIndexOf(k))) + 1;
  }
  return -1;
}

export function revealedBy(caption: string, lines: Pick<BoardLine, "say">[], shown: number): number {
  const said = words(caption);
  let cursor = 0;
  let out = shown;
  for (let i = 0; i < lines.length; i++) {
    const keys = keyWords(lines[i].say ?? "");
    if (!keys.length) {
      if (i <= out) out = Math.max(out, i + 1);
      continue;
    }
    const end = findKeys(said, keys, cursor);
    if (end < 0) {
      if (i >= out) break;
      continue;
    }
    cursor = end;
    out = Math.max(out, i + 1);
  }
  return Math.min(lines.length, out);
}

export function revealDelayMs(say: string | undefined): number {
  const n = words(say ?? "").length;
  return Math.round(Math.min(9000, Math.max(1500, (n / 2.5) * 1000 + 600)));
}

const CHEM_LINE = /[A-Z][a-z]?\d*(?:\([a-z]{1,2}\))?\s*(?:\+\s*[A-Z0-9(][A-Za-z0-9()]*\s*)*(?:→|⟶|->)\s*[A-Z0-9(]/;
const MATH_RUN = /(?:[-−(]?\s*[\w.√π]+(?:\s*[-+−×x*/÷^]\s*[\w.√π()]+)*\s*=\s*)+[-−(]?[\w.√π]+(?:\s*[-+−×*/÷^]\s*[\w.√π()]+)*/g;

export function equationsIn(text: string): BoardLine[] {
  const out: BoardLine[] = [];
  const seen = new Set<string>();
  for (const sentence of text.split(/(?<=[.;:?!])\s+|\n+/)) {
    const s = sentence.trim();
    if (!s) continue;
    if (CHEM_LINE.test(s)) {
      const eq = plainEquation(s.replace(/^[^A-Z0-9(]*/, "").replace(/[.;:]\s*$/, ""));
      if (atomTable(eq) && !seen.has(eq)) {
        seen.add(eq);
        out.push({ id: "", kind: "chem", chem: eq, say: mathToSpeech(eq, "en", { chem: true }) });
      }
      continue;
    }
    for (const m of s.matchAll(MATH_RUN)) {
      const tex = m[0].trim().replace(/−/g, "-").replace(/×/g, "\\times ").replace(/÷/g, "\\div ");
      if (!/\d/.test(tex) || tex.length < 5 || seen.has(tex)) continue;
      seen.add(tex);
      out.push({ id: "", kind: "math", tex, say: mathToSpeech(m[0], "en") });
    }
  }
  return out.slice(0, 8);
}

export function pageBoard(passage: string, meta: Omit<BoardMeta, "source">, title = "From the page"): Board | null {
  const lines = equationsIn(passage);
  if (!lines.length) return null;
  return normaliseBoard({ title, lines }, { ...meta, source: "page" }).board;
}

function unitLines(u: Unit): { lines: unknown[]; tryIt?: unknown } {
  if (u.kind === "equation" && u.equation) return { lines: [{ kind: "chem", chem: u.equation, say: u.say[0] ?? u.title }] };
  if (u.kind !== "worked_example") {
    return { lines: [...u.show.map((tex, i) => ({ kind: "math", tex, say: u.say[i] })), ...(u.show.length ? [] : u.say.slice(0, 3).map((text) => ({ kind: "text", text, say: text })))] };
  }
  const lines: unknown[] = [];
  if (u.question) lines.push({ kind: "label", text: u.question.slice(0, 300), say: u.question.slice(0, 120) });
  let tryIt: unknown;
  for (const step of u.steps) {
    if (!step.show) continue;
    if (step.tryIt && !tryIt) tryIt = { lineIndex: lines.length, ...step.tryIt };
    lines.push({ kind: "math", tex: step.show, say: step.say, why: step.why || undefined });
  }
  if (u.finalAnswer) lines.push({ kind: "text", text: u.finalAnswer, say: u.finalAnswer });
  return { lines: lines.slice(0, MAX_LINES), tryIt };
}

export function matchPlanUnit(plan: TeachPlan, passage: string): number {
  const example = /Example\s+(\d+)/i.exec(passage)?.[1];
  const plainPassage = plainEquation(passage).replace(/\s+/g, "");
  return plan.units.findIndex((u) => {
    if (example && u.kind === "worked_example" && new RegExp(`Example\\s+${example}\\b`, "i").test(u.title)) return true;
    return u.kind === "equation" && Boolean(u.equation) && plainPassage.includes(plainEquation(u.equation!).replace(/\s+/g, ""));
  });
}

export function planBoard(plan: TeachPlan, passage: string, meta: Omit<BoardMeta, "source">): Board | null {
  const index = matchPlanUnit(plan, passage);
  if (index < 0) return null;
  const unit = plan.units[index];
  const { lines, tryIt } = unitLines(unit);
  return normaliseBoard({ title: unit.title, lines, tryIt }, { ...meta, id: `plan-${plan.bookId}-${plan.lesson}-${index}`, source: "plan" }).board;
}

export function tryBoardAnswer(board: Board | null, given: string): { ok: boolean; hint?: string } {
  const t = board?.tryIt;
  if (!t) return { ok: false, hint: "There is nothing to try on this board." };
  const r = checkAnswer(given, t.answer, t.accept);
  if (r.correct) return { ok: true };
  if (r.empty) return { ok: false, hint: "Type your answer first." };
  if (r.partCount) return { ok: false, hint: `The answer has ${r.partCount.want} part${r.partCount.want === 1 ? "" : "s"}; you gave ${r.partCount.given}.` };
  return { ok: false, hint: "Not quite. Look at the line above and try once more." };
}

export type BoardVoiceCommand = "next" | "repeat" | "why" | "try";

export function boardLineNote(line: BoardLine | undefined, cmd: BoardVoiceCommand, tryIt?: Board["tryIt"]): string {
  const shown = line ? shownText(line) : "";
  if (cmd === "why") return `Whiteboard: the student asked why. Explain in two short sentences why this line is done: "${shown}".${line?.why ? ` Reason: ${line.why}` : ""} Do not read the book.`;
  if (cmd === "try") return `Whiteboard: the student wants to try. ${tryIt ? `Ask: ${tryIt.prompt}` : "Ask them to work out the next line themselves"} and wait for their answer. Do not give the answer.`;
  return `Whiteboard: ${cmd === "next" ? "the next line is now on the board" : "the student asked to hear this line again"}: "${shown}". Say only this, in your own warm words: "${line?.say ?? shown}". Do not read the book or move on.`;
}

export const SHOW_NOTE = "Whiteboard: the student asked to see it on the board. Call show_on_board now with short lines for what you are explaining, then say each line as it appears.";

const FORMULA_TERM = String.raw`\d*(?:[A-Z][a-z]?\d*|\([A-Za-z0-9]+\)\d*)+(?:\s*\((?:s|l|g|aq)\))?`;
const EQUATION_IN_TEXT = new RegExp(String.raw`${FORMULA_TERM}(?:\s*\+\s*${FORMULA_TERM})*\s*->\s*${FORMULA_TERM}(?:\s*\+\s*${FORMULA_TERM})*`);

export function equationInQuestion(question: string): string | null {
  const text = question
    .replace(/→|⟶|=>|-->/g, "->")
    .replace(/\s+(?:to\s+(?:make|form|give|get|produce)|gives?|forms?|produces?|makes?|yields?|becomes?|=)\s+/gi, " -> ");
  const m = EQUATION_IN_TEXT.exec(text);
  if (!m) return null;
  const eq = plainEquation(m[0]);
  return atomTable(eq) && speciesOf(eq) ? eq : null;
}

const sameSpecies = (a: string, b: string) => {
  const x = speciesOf(a);
  const y = speciesOf(b);
  const key = (s: { left: string[]; right: string[] }) => `${[...s.left].sort().join("+")}>${[...s.right].sort().join("+")}`;
  return Boolean(x && y && key(x) === key(y));
};

export function offlineChemBoard(question: string, sources: string[], meta: Omit<BoardMeta, "source">): Board | null {
  const eq = equationInQuestion(question);
  if (!eq) return null;
  const atoms = atomTable(eq)!;
  const fromSources = sources.flatMap((s) => equationsIn(s)).map((l) => l.chem ?? "").find((c) => c && sameSpecies(c, eq) && atomTable(c)?.balanced);
  const balanced = atoms.balanced ? null : (fromSources ?? balanceEquation(eq));
  const after = balanced ? atomTable(balanced) : null;
  const lines: unknown[] = [
    { kind: "chem", chem: eq, say: atoms.balanced ? "Here is your equation. It is already balanced." : "Here is your equation, still unbalanced." },
    { kind: "table", table: { head: ["Atom", "Left", "Right"], rows: atoms.rows.map((r) => [r.element, String(r.left), String(r.right)]) }, say: "Count each kind of atom on both sides." },
  ];
  if (balanced && after) {
    lines.push(
      { kind: "text", text: "Change only the numbers in front of each formula until every atom matches.", say: "Change only the numbers in front." },
      { kind: "chem", chem: balanced, say: "This is the balanced equation." },
      { kind: "table", table: { head: ["Atom", "Left", "Right"], rows: after.rows.map((r) => [r.element, String(r.left), String(r.right)]) }, say: "Now every atom matches." },
    );
  }
  return normaliseBoard({ title: balanced ? "Balancing the equation" : "Counting atoms", lines }, { ...meta, id: meta.id ?? `offline-${Date.now().toString(36)}`, source: "doubt" }).board;
}

export function withAnswerPoints(board: Board, answer: string, max = 3): Board {
  const points = answerPoints(answer, max)
    .map((text, i): BoardLine => ({ id: `k${i + 1}`, kind: "text", text, say: text }))
    .map((line) => ({ ...line, check: checkLine(line) }))
    .filter((line) => line.check.status !== "wrong");
  if (!points.length) return board;
  const tryIt = board.tryIt ? { ...board.tryIt, lineIndex: board.tryIt.lineIndex + points.length } : undefined;
  return { ...board, lines: [...points, ...board.lines], ...(tryIt ? { tryIt } : {}) };
}
