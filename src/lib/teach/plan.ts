import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { generateWithFallback, textOf, type GeminiResponse } from "@/lib/gemini";
import { jsonIn } from "@/lib/ollama";
import { chapterFile, readCached } from "@/lib/ncert/fetch";
import { GEMINI_TEXT_MODEL } from "@/lib/realtime/config";
import { geminiKey } from "@/lib/realtime/keys";
import { checkArithmetic, compile, texToExpr } from "./check";
import { EXERCISE_HINTS, offlinePlan } from "./offline";
import { PlanSchema, UnitSchema, type TeachPlan, type TryIt, type Unit } from "./types";

// Measured 4 Dec 2026 on gemini-3.5-flash: jemh1/4 (11 pages) took 182 s; jesc1/1 (16 pages) passed 300 s with full exercise solutions.
const GEMINI_TIMEOUT_MS = 480_000;
const OFFLINE_TIMEOUT_MS = 30_000;
const OFFLINE_STALE_MS = 6 * 3600_000;

export const teachDir = () => path.join(process.cwd(), "data", "teach");
export const planFile = (code: string, lesson: number, dir = teachDir()) => path.join(dir, code, `${lesson}.json`);

export function withTimeout<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} took too long.`)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

function usable(u: Unit): boolean {
  switch (u.kind) {
    case "worked_example":
      return Boolean(u.question) && u.steps.length > 0;
    case "exercise":
      return Boolean(u.question);
    case "equation":
      return Boolean(u.equation);
    default:
      return u.say.length > 0 || u.show.length > 0;
  }
}

function tidy(expr: string): string {
  let out = expr;
  for (let i = 0; i < 4; i++) out = out.replace(/\(\((-?[\w.]+)\)\/\((-?[\w.]+)\)\)/g, "$1/$2").replace(/\((-?[\w.]+)\)/g, "$1");
  return out;
}

export function derivedTry(show: string): TryIt | undefined {
  const parts = show
    .replace(/\\quad|\\qquad|\\[,;]/g, " ")
    .split(/\\text\{\s*(?:or|and)\s*\}|,|\bor\b|\band\b/)
    .map((p) => p.trim())
    .filter(Boolean);
  const found = parts.map((p) => /^([a-z])\s*=\s*(.+)$/i.exec(p));
  if (found.length === 0 || found.some((m) => !m) || new Set(found.map((m) => m![1])).size !== 1) return undefined;
  const values = found.map((m) => tidy(texToExpr(m![2]).replace(/\s+/g, "")));
  if (values.some((v) => compile(v)?.vars.length !== 0)) return undefined;
  const name = found[0]![1];
  return { prompt: values.length > 1 ? `Find both values of ${name}.` : `What is ${name}?`, answer: values.join(", ") };
}

function polish(u: Unit): Unit {
  let steps = u.steps.map((s) => {
    const r = s.show ? checkArithmetic(s.show) : "unknown";
    return { ...s, verified: r === "holds" ? true : r === "fails" ? false : undefined };
  });
  if (u.kind === "worked_example" && !steps.some((s) => s.tryIt)) {
    const at = steps.findLastIndex((s, i) => i > 0 && derivedTry(s.show));
    if (at > 0) steps = steps.map((s, i) => (i === at ? { ...s, tryIt: derivedTry(s.show) } : s));
  }
  const hints = u.kind === "exercise" && u.hints.length === 0 ? EXERCISE_HINTS : u.hints;
  return { ...u, steps, hints };
}

export function validatePlan(raw: unknown, meta: { bookId: string; lesson: number; source: TeachPlan["source"]; title?: string }): TeachPlan {
  const obj = (raw && typeof raw === "object" ? raw : {}) as { title?: unknown; units?: unknown };
  const units = (Array.isArray(obj.units) ? obj.units : [])
    .map((u) => UnitSchema.safeParse(u))
    .flatMap((r) => (r.success ? [r.data] : []))
    .filter(usable)
    .map(polish);
  return PlanSchema.parse({
    bookId: meta.bookId,
    lesson: meta.lesson,
    title: (typeof obj.title === "string" && obj.title.trim()) || meta.title || `Lesson ${meta.lesson}`,
    source: meta.source,
    createdAt: new Date().toISOString(),
    units,
  });
}

const S = (description?: string) => ({ type: "STRING", ...(description ? { description } : {}) });
const LIST = (description?: string) => ({ type: "ARRAY", items: { type: "STRING" }, ...(description ? { description } : {}) });
const TRY = {
  type: "OBJECT",
  properties: { prompt: S(), answer: S("short canonical answer, e.g. 3/2, 1"), accept: LIST("other correct ways to write it") },
  required: ["prompt", "answer"],
};

export const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: S(),
    units: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          kind: { type: "STRING", enum: ["idea", "definition", "formula", "worked_example", "equation", "figure_activity", "exercise"] },
          title: S(),
          page: { type: "INTEGER" },
          say: LIST("plain words, short sentences, no LaTeX"),
          show: LIST("LaTeX lines without $"),
          question: S(),
          known: LIST("LaTeX"),
          find: S(),
          steps: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: { show: S("one LaTeX line copied from the book"), say: S(), why: S(), tryIt: TRY },
              required: ["show", "say", "why"],
            },
          },
          finalAnswer: S(),
          check: S(),
          equation: S("plain text, e.g. 3Fe(s) + 4H2O(g) → Fe3O4(s) + 4H2(g)"),
          hints: LIST(),
          solution: LIST("LaTeX lines"),
          answer: TRY,
        },
        required: ["kind", "title", "say"],
      },
    },
  },
  required: ["title", "units"],
};

export const PROMPT = `You are a kind, clear Class 10 teacher in India. The attached PDF is one NCERT chapter.
Turn it into a teaching plan that EXPLAINS the chapter step by step. Follow these rules exactly:
- NCERT's own worked solutions are the answer key. For every "Example n" in order, copy the book's solution lines as the steps (one book line per step, same numbers, same method). Never change a number or invent a different method. Explain each line in simpler words in "say" and give the reason in "why".
- Units, in the order they appear: idea (key idea of a section), definition, formula, worked_example, equation (chemical equations), figure_activity (activities and figures), exercise.
- worked_example: question (the book's words), known (what is given), find, steps, finalAnswer, check (how to verify the answer, e.g. substitute the roots).
- On one or two steps of each worked example add tryIt where the next line is a short value or expression the student can work out. answer must be short and canonical (e.g. "3/2, 1" or "x^2-45x+324=0"), with accept listing other correct forms.
- exercise: include every question of every exercise; for each give 2 or 3 hints from gentle to specific and answer (short canonical final answer) when it is a number or expression. Give solution lines (at most 6) only for numerical questions.
- equation: plain text with digits and → (e.g. "2H2(g) + O2(g) → 2H2O(l)"), say explains it in words.
- show / known / solution / step show: LaTeX without $ signs. say / why / hints: plain spoken English for a 15 year old, short sentences, no LaTeX.
- page: the printed page number where the unit is.
- Keep each say and why to one or two short sentences. Be warm and encouraging. Use only what is in the chapter.`;

export type Ask = (body: unknown) => Promise<GeminiResponse>;

const defaultAsk: Ask = (body) => {
  const models = [...new Set([process.env.GEMINI_TEACH_MODEL || "gemini-3.5-flash", GEMINI_TEXT_MODEL].filter((m): m is string => Boolean(m)))];
  return generateWithFallback(models, body);
};

export function geminiBody(pdf: Buffer) {
  return {
    contents: [{ role: "user", parts: [{ inlineData: { mimeType: "application/pdf", data: pdf.toString("base64") } }, { text: PROMPT }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: RESPONSE_SCHEMA, temperature: 0.2, maxOutputTokens: 32768 },
  };
}

export async function pdfPages(pdf: Buffer): Promise<string[]> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const doc = await getDocumentProxy(new Uint8Array(pdf));
  return (await extractText(doc, { mergePages: false })).text;
}

export interface BuildDeps {
  pdf?: Buffer | null;
  ask?: Ask;
  useGemini?: boolean;
  pages?: (pdf: Buffer) => Promise<string[]>;
  log?: (msg: string) => void;
}

export async function buildPlan(code: string, lesson: number, deps: BuildDeps = {}): Promise<TeachPlan> {
  const pdf = deps.pdf !== undefined ? deps.pdf : await readCached(chapterFile(code, lesson));
  if (!pdf) throw new Error("This lesson's pages are not downloaded yet.");
  const meta = { bookId: code, lesson };
  if (deps.useGemini ?? Boolean(geminiKey())) {
    try {
      const data = await withTimeout((deps.ask ?? defaultAsk)(geminiBody(pdf)), GEMINI_TIMEOUT_MS, "Preparing the lesson");
      const plan = validatePlan(jsonIn(textOf(data)), { ...meta, source: "gemini" });
      if (plan.units.some((u) => u.kind === "worked_example" || u.kind === "equation" || u.kind === "idea")) return plan;
      deps.log?.(`teach: Gemini plan for ${code}/${lesson} had no teachable units; using the offline plan.`);
    } catch (err) {
      deps.log?.(`teach: Gemini failed for ${code}/${lesson}: ${err instanceof Error ? err.message : err}`);
    }
  }
  const pages = await withTimeout((deps.pages ?? pdfPages)(pdf), OFFLINE_TIMEOUT_MS, "Reading the lesson");
  const plan = offlinePlan(pages, meta);
  return validatePlan(plan, { ...meta, source: "offline", title: plan.title });
}

export async function readPlan(code: string, lesson: number, dir = teachDir()): Promise<TeachPlan | null> {
  const raw = await readFile(planFile(code, lesson, dir), "utf8").catch(() => null);
  if (!raw) return null;
  const parsed = PlanSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) return null;
  const plan = parsed.data;
  if (plan.source === "offline" && geminiKey() && Date.now() - Date.parse(plan.createdAt) > OFFLINE_STALE_MS) return null;
  return plan;
}

export async function savePlan(plan: TeachPlan, dir = teachDir()): Promise<void> {
  const file = planFile(plan.bookId, plan.lesson, dir);
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(plan, null, 1));
  await rename(tmp, file);
}

const building = new Map<string, Promise<TeachPlan>>();
const failures = new Map<string, string>();
const key = (code: string, lesson: number) => `${code}/${lesson}`;

export const isBuilding = (code: string, lesson: number) => building.has(key(code, lesson));

export function takeFailure(code: string, lesson: number): string | null {
  const k = key(code, lesson);
  const msg = failures.get(k) ?? null;
  failures.delete(k);
  return msg;
}

export function startBuild(code: string, lesson: number, deps: BuildDeps = {}): Promise<TeachPlan> {
  const k = key(code, lesson);
  const running = building.get(k);
  if (running) return running;
  const job = buildPlan(code, lesson, { log: (m) => console.warn(m), ...deps })
    .then(async (plan) => {
      await savePlan(plan);
      return plan;
    })
    .catch((err: unknown) => {
      failures.set(k, err instanceof Error ? err.message : "The lesson could not be prepared.");
      throw err;
    })
    .finally(() => building.delete(k));
  building.set(k, job);
  job.catch(() => {});
  return job;
}
