import type { Board } from "@/lib/board/types";
import { compile, evaluate } from "./check";
import { normaliseBoard, type BoardMeta } from "./whiteboard";

const EQUATION = /[0-9a-z\s^+\-−*/().²³×]+=[0-9a-z\s^+\-−*/().²³×]+/i;

const round = (n: number) => {
  const r = Math.round(n * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
};
const fmt = (n: number) => String(round(n));

function equationIn(question: string): { lhs: string; rhs: string; v: string } | null {
  const m = EQUATION.exec(question.replace(/[−–]/g, "-").replace(/×/g, "*"));
  if (!m) return null;
  const [rawL, rawR] = m[0].split("=");
  const words = [...rawL.matchAll(/\b(?!sqrt\b|pi\b)[a-z]{2,}\b/gi)];
  const last = words.at(-1);
  const lhs = (last ? rawL.slice(last.index! + last[0].length) : rawL).trim();
  const rhs = rawR.replace(/\b[a-z]{2,}\b.*$/i, "").replace(/[\s.?]+$/, "").trim();
  const c = compile(`(${lhs})-(${rhs})`);
  if (!lhs || !rhs || !c || c.vars.length !== 1) return null;
  return { lhs, rhs, v: c.vars[0] };
}

export function offlineMathBoard(question: string, meta: Omit<BoardMeta, "source">): Board | null {
  const eq = equationIn(question);
  if (!eq) return null;
  const f = (x: number) => evaluate(`(${eq.lhs})-(${eq.rhs})`, { [eq.v]: x });
  const c0 = f(0), p1 = f(1), m1 = f(-1), p2 = f(2), p3 = f(-3);
  if ([c0, p1, m1, p2, p3].some((n) => n === null)) return null;
  const c = c0!;
  const a = (p1! + m1!) / 2 - c;
  const b = (p1! - m1!) / 2;
  const fits = (x: number, y: number) => Math.abs(a * x * x + b * x + c - y) < 1e-6 * Math.max(1, Math.abs(y));
  if (!fits(2, p2!) || !fits(-3, p3!)) return null;
  const v = eq.v;
  const pretty = (t: string) => t.replace(/\^2/g, "²").replace(/\^3/g, "³").replace(/\*/g, "×");
  const lines: unknown[] = [{ kind: "text", text: `${pretty(eq.lhs)} = ${pretty(eq.rhs)}`, say: "Here is your equation." }];
  let roots: number[] = [];
  if (Math.abs(a) < 1e-9) {
    if (Math.abs(b) < 1e-9) return null;
    roots = [-c / b];
    lines.push(
      { kind: "text", text: `Bring everything to one side: ${fmt(b)}${v} + ${fmt(c)} = 0`, say: "Bring every term to one side." },
      { kind: "text", text: `${v} = ${fmt(-c)} ÷ ${fmt(b)} = ${fmt(roots[0])}`, say: `So ${v} is ${fmt(roots[0])}.` },
    );
  } else {
    const d = b * b - 4 * a * c;
    lines.push(
      { kind: "text", text: `In the form a${v}² + b${v} + c = 0: a = ${fmt(a)}, b = ${fmt(b)}, c = ${fmt(c)}`, say: "Write it in standard form and read off a, b and c." },
      { kind: "text", text: `Discriminant b² − 4ac = ${fmt(b * b)} − ${fmt(4 * a * c)} = ${fmt(d)}`, say: "Work out the discriminant." },
    );
    if (d < -1e-9) {
      lines.push({ kind: "text", text: "The discriminant is negative, so there are no real roots.", say: "It is negative, so there are no real roots." });
    } else {
      const s = Math.sqrt(Math.max(0, d));
      roots = d < 1e-9 ? [-b / (2 * a)] : [(-b + s) / (2 * a), (-b - s) / (2 * a)];
      lines.push({ kind: "text", text: `${v} = (−b ± √D) ÷ 2a = ${roots.map(fmt).join(" or ")}`, say: `So ${v} is ${roots.map(fmt).join(" or ")}.` });
    }
  }
  for (const r of roots) {
    const left = evaluate(eq.lhs, { [v]: r });
    const right = evaluate(eq.rhs, { [v]: r });
    if (left === null || right === null || Math.abs(left - right) > 1e-6 * Math.max(1, Math.abs(right))) return null;
    lines.push({ kind: "text", text: `Check ${v} = ${fmt(r)}: left side ${fmt(left)}, right side ${fmt(right)} ✓`, say: `Putting ${fmt(r)} back in, both sides match.` });
  }
  return normaliseBoard({ title: "Solving the equation", lines }, { ...meta, id: meta.id ?? `offline-${Date.now().toString(36)}`, source: "doubt" }).board;
}

const STOP = new Set(
  "a an the is are was were be been of to in on at for and or but not with by from as it its this that these those what why how when where which who whom do does did can could will would shall should may might i you we they he she me my your our their them us there here than then so if into about explain tell mean meaning please".split(" "),
);
const stem = (w: string) => w.replace(/(ing|ed|es|s)$/, "");
const keywords = (s: string) => [...new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])].filter((w) => w.length > 2 && !STOP.has(w)).map(stem);

export function offlineBookLines(question: string, lesson: string, max = 3): string[] {
  const want = keywords(question);
  if (!want.length || !lesson) return [];
  const sentences = (lesson.replace(/\s+/g, " ").match(/[^.!?]+[.!?]+/g) ?? []).map((s) => s.trim()).filter((s) => s.length >= 25 && s.length <= 240 && !/^(?:\d|fig|figure|activity|table|q\.)/i.test(s) && !/\b(?:activity|figure|fig\.)\s*\d/i.test(s) && !/\?$/.test(s) && !/^(?:let us|write|explain|name|give|list|identify|translate|balance|what|why|how|which|\(?[ivx]+\))\b/i.test(s));
  const match = (have: string[], w: string) => have.some((h) => h === w || (Math.min(h.length, w.length) >= 5 && (h.startsWith(w) || w.startsWith(h))));
  const bags = sentences.map(keywords);
  const weight = new Map(want.map((w) => [w, Math.log(1 + sentences.length / (1 + bags.filter((b) => match(b, w)).length))]));
  const scored = sentences.map((s, i) => {
    const hits = want.filter((w) => match(bags[i], w));
    return { s, i, hits: hits.length, score: hits.reduce((sum, w) => sum + weight.get(w)!, 0) };
  });
  const need = want.length >= 3 ? 2 : 1;
  return scored
    .filter((x) => x.hits >= need)
    .sort((x, y) => y.score - x.score || x.i - y.i)
    .slice(0, max)
    .sort((x, y) => x.i - y.i)
    .map((x) => x.s);
}

export function offlineBookBoard(question: string, lesson: string, meta: Omit<BoardMeta, "source">): Board | null {
  const lines = offlineBookLines(question, lesson);
  if (!lines.length) return null;
  return normaliseBoard(
    { title: "What your book says", lines: lines.map((text) => ({ kind: "text", text, say: text })) },
    { ...meta, id: meta.id ?? `offline-${Date.now().toString(36)}`, source: "doubt" },
  ).board;
}
