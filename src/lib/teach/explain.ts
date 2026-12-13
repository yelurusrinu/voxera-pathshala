import type { Board } from "@/lib/board/types";
import { jsonIn } from "@/lib/jsonIn";
import { offlineBookBoard, offlineMathBoard } from "./fallback";
import { normaliseBoard, offlineChemBoard } from "./whiteboard";

export const EXPLAIN_DEADLINE_MS = 22_000;
// Vertex normally answers in 3-5 s; on 13 Dec one call hung 30 s and used the whole deadline, so the retry never ran.
const ATTEMPT_MS = 12_000;
const MIN_ATTEMPT_MS = 1_000;
const MIN_LOCAL_MS = 5_000;
export const NO_MODEL_ANSWER = "I'll explain this when voice is on. Your doubt is saved, so you can ask me again or show it to your teacher.";
export const BUSY_ANSWER = "Saved. The tutor is busy right now, try again in a minute.";
export const BUSY_MATH_ANSWER = "Saved. The tutor is busy right now, so the app has solved it step by step on the board and checked every root.";
export const BUSY_BOOK_ANSWER = "Saved. The tutor is busy right now, so here is what your book says about it. Ask again in a minute for a full explanation.";
export const BUSY_BOARD_ANSWER = "Saved. The tutor is busy right now, so the atoms are counted for you on the board. Try again in a minute for the full explanation.";
const FATAL = /\b40[0134]\b|API key|permission|invalid argument/i;

export interface ExplainInput {
  bookId: string;
  chapter: number;
  question: string;
  context?: string;
  language?: string;
  mode: "lesson" | "test";
}

export interface ExplainResult {
  answer: string;
  board?: Board;
  fallback?: boolean;
}

export interface ExplainDeps {
  gemini?: (model: string, body: unknown, signal: AbortSignal) => Promise<string>;
  models?: string[];
  local?: (prompt: string, signal: AbortSignal) => Promise<string>;
  localReachable?: () => Promise<boolean>;
  lesson?: string;
  sources?: string[];
  grade?: number | null;
  deadlineMs?: number;
  now?: () => number;
  retryMs?: number;
  sleep?: (ms: number) => Promise<void>;
  log?: (message: string) => void;
}

export function within<T>(work: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("The explanation took too long."));
    }, ms);
  });
  return Promise.race([work(controller.signal), late]).finally(() => clearTimeout(timer));
}

export function readExplainBody(raw: unknown): Omit<ExplainInput, "mode"> | string {
  const b = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!b) return "Invalid request.";
  const question = typeof b.question === "string" ? b.question.replace(/\s+/g, " ").trim() : "";
  if (typeof b.bookId !== "string" || !/^[\w-]{1,80}$/.test(b.bookId)) return "Invalid book.";
  if (!Number.isInteger(b.chapter) || (b.chapter as number) < 1 || (b.chapter as number) > 200) return "Invalid chapter.";
  if (!question || question.length > 1000) return "Please type a doubt of up to 1000 characters.";
  if (b.context !== undefined && typeof b.context !== "string") return "Invalid context.";
  const context = typeof b.context === "string" ? b.context.trim().slice(0, 2000) : "";
  const language = typeof b.language === "string" && /^[\p{L}\p{M} ()+-]{2,40}$/u.test(b.language.trim()) ? b.language.trim() : "";
  return { bookId: b.bookId, chapter: b.chapter as number, question, ...(context ? { context } : {}), ...(language ? { language } : {}) };
}

const LINE_SCHEMA = {
  type: "object",
  properties: {
    kind: { type: "string", enum: ["math", "text", "chem", "label"] },
    tex: { type: "string" },
    text: { type: "string" },
    chem: { type: "string" },
    say: { type: "string" },
    why: { type: "string" },
  },
  required: ["kind", "say"],
};

export const EXPLAIN_SCHEMA = {
  type: "object",
  properties: {
    answer: { type: "string" },
    board: {
      type: "object",
      properties: { title: { type: "string" }, lines: { type: "array", items: LINE_SCHEMA } },
      required: ["title", "lines"],
    },
  },
  required: ["answer"],
};

export function explainPrompt(input: ExplainInput, lesson = "", grade?: number | null): string {
  const level = grade ? `a Class ${grade} student` : "a school student";
  const rule =
    input.mode === "test"
      ? "The student is in the middle of a test. Explain the idea behind their doubt so they can think it through, but NEVER give the answer to the test question, its option letter, or the final number."
      : "Answer the doubt directly, then explain why.";
  return [
    `You are a kind, clear NCERT teacher in India explaining to ${level}. ${rule} Start with the answer itself: no greeting and no praise of the question.`,
    `Write the answer in plain, warm words, at most 120 words. ${input.language ? `Write the answer and every board line's text and say in ${input.language}, whatever language the doubt is in.` : "Use the same language as the doubt."}`,
    "If the idea needs a formula, a chemical equation or a worked step, also fill board: a short title and 2 to 8 short lines.",
    "Board line kinds: math (tex = LaTeX, one step per line), chem (chem = plain equation like 2H2 + O2 -> 2H2O), text or label (text). Each line has say = what a teacher says while writing it, and why when the step needs a reason.",
    "Every number and equation on the board must be correct and checked. If you show an unbalanced skeletal equation, its say must contain the word unbalanced.",
    lesson ? `Lesson text (for reference):\n${lesson.slice(0, 5000)}` : "",
    input.context ? `What the student is looking at:\n${input.context}` : "",
    `Doubt: ${input.question}`,
    "Reply only with JSON: {\"answer\": string, \"board\"?: {\"title\": string, \"lines\": [{\"kind\", \"tex\"|\"text\"|\"chem\", \"say\", \"why\"?}]}}",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function geminiExplainBody(prompt: string) {
  return {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: EXPLAIN_SCHEMA, temperature: 0.3 },
  };
}

export function readExplainReply(raw: unknown, input: ExplainInput): ExplainResult | null {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  const answer = typeof r?.answer === "string" ? r.answer.trim().slice(0, 4000) : "";
  if (!answer) return null;
  const board = r?.board ? normaliseBoard(r.board, { source: "doubt", bookId: input.bookId, chapter: input.chapter }).board : null;
  return board ? { answer, board } : { answer };
}

export async function explain(input: ExplainInput, deps: ExplainDeps): Promise<ExplainResult> {
  const prompt = explainPrompt(input, deps.lesson, deps.grade);
  const now = deps.now ?? Date.now;
  const deadline = now() + (deps.deadlineMs ?? EXPLAIN_DEADLINE_MS);
  const left = () => deadline - now();
  const sleep = deps.sleep ?? ((t: number) => new Promise<void>((r) => setTimeout(r, t)));
  const log = deps.log ?? ((m: string) => console.error("explain failed", m));
  const parse = (text: string) => readExplainReply(jsonIn(text), input);
  const attempts: ((signal: AbortSignal) => Promise<string>)[] = [];
  const models = [...new Set(deps.models ?? [])];
  if (deps.gemini) {
    const gemini = deps.gemini;
    const body = geminiExplainBody(prompt);
    models.forEach((model, i) => {
      attempts.push((signal) => gemini(model, body, signal));
      if (i === 0) attempts.push((signal) => gemini(model, body, signal));
    });
  }
  let tried = false;
  for (const [i, attempt] of attempts.entries()) {
    const pause = i === 1 ? (deps.retryMs ?? 1500) : 0;
    if (left() - pause < MIN_ATTEMPT_MS) break;
    if (pause) await sleep(pause);
    tried = true;
    try {
      const parsed = parse(await within(attempt, Math.min(left(), ATTEMPT_MS)));
      if (parsed) return parsed;
      log("unreadable reply");
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log(message);
      if (FATAL.test(message)) break;
    }
  }
  const local = deps.local;
  if (local && left() >= MIN_LOCAL_MS && (!deps.localReachable || (await deps.localReachable())) && left() >= MIN_LOCAL_MS) {
    tried = true;
    try {
      const parsed = parse(await within((signal) => local(prompt, signal), left()));
      if (parsed) return parsed;
    } catch (err) {
      log(err instanceof Error ? err.message : String(err));
    }
  }
  const board = offlineChemBoard(input.question, [...(deps.sources ?? []), deps.lesson ?? ""], { bookId: input.bookId, chapter: input.chapter });
  if (board) return { answer: BUSY_BOARD_ANSWER, board, fallback: true };
  const meta = { bookId: input.bookId, chapter: input.chapter };
  const solved = offlineMathBoard(input.question, meta);
  if (solved) return { answer: BUSY_MATH_ANSWER, board: solved, fallback: true };
  const fromBook = offlineBookBoard(input.question, deps.lesson ?? "", meta);
  if (fromBook) return { answer: BUSY_BOOK_ANSWER, board: fromBook, fallback: true };
  return { answer: tried ? BUSY_ANSWER : NO_MODEL_ANSWER, fallback: true };
}
