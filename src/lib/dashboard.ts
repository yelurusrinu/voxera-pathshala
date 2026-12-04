import type { CatalogItem } from "@/lib/book/types";
import { REVIEW_DAYS, type Check, type ContextState, type Doubt, type TestResult } from "@/lib/context/manager";

export interface UnitSummary {
  id: string;
  title: string;
  subject?: string;
  percent: number;
  answered: number;
  understood: number;
  due: number;
  doubts: number;
  lastTest: TestResult | null;
}

export interface DueItem {
  bookId: string;
  bookTitle: string;
  idea: string;
  chunk: number;
}

export interface Dashboard {
  learner: string | null;
  units: UnitSummary[];
  answered: number;
  understood: number;
  due: DueItem[];
  doubts: (Doubt & { bookTitle: string })[];
}

const DAY = 24 * 60 * 60 * 1000;

export const isDue = (c: Check, now: number) => (c.due !== undefined && c.due <= now) || c.result !== "understood";

export function dueLabel(c: Check, now: number): string | null {
  if (isDue(c, now)) return "Revise today";
  if (c.due === undefined) return c.box !== undefined && c.box >= REVIEW_DAYS.length ? "Mastered" : null;
  const days = Math.ceil((c.due - now) / DAY);
  return days === 1 ? "Revise tomorrow" : `Revise in ${days} days`;
}

export function buildDashboard(
  books: CatalogItem[],
  read: (id: string) => Partial<ContextState> | null,
  now = Date.now(),
  learner: string | null = null,
): Dashboard {
  const units: UnitSummary[] = [];
  const due: DueItem[] = [];
  const doubts: Dashboard["doubts"] = [];
  for (const book of books) {
    if (book.kind !== "textbook") continue;
    const ctx = read(book.id);
    if (!ctx) continue;
    const checks = ctx.checks ?? [];
    const furthest = ctx.furthestRead ?? -1;
    if (furthest < 0 && checks.length === 0 && !(ctx.doubts ?? []).length) continue;
    const dueHere = checks.filter((c) => isDue(c, now));
    units.push({
      id: book.id,
      title: book.title,
      subject: book.subject,
      percent: book.passages ? Math.min(100, Math.round(((furthest + 1) / book.passages) * 100)) : 0,
      answered: checks.length,
      understood: checks.filter((c) => c.result === "understood").length,
      due: dueHere.length,
      doubts: (ctx.doubts ?? []).length,
      lastTest: ctx.tests?.at(-1) ?? null,
    });
    due.push(...dueHere.map((c) => ({ bookId: book.id, bookTitle: book.title, idea: c.idea, chunk: c.chunk })));
    doubts.push(...(ctx.doubts ?? []).map((d) => ({ ...d, bookTitle: book.title })));
    learner ??= ctx.learner ?? null;
  }
  return {
    learner,
    units,
    answered: units.reduce((n, u) => n + u.answered, 0),
    understood: units.reduce((n, u) => n + u.understood, 0),
    due,
    doubts: doubts.sort((a, b) => b.at - a.at),
  };
}

export function reportText(d: Dashboard, name: string, streak: number, weekMinutes: number): string {
  const lines = [
    `Voxera Pathshala progress: ${name}${d.learner ? ` (${d.learner})` : ""}`,
    `Study streak: ${streak} day${streak === 1 ? "" : "s"} · ${weekMinutes} min this week`,
    d.answered ? `Answers checked: ${d.understood} of ${d.answered} right` : "No answers checked yet",
    "",
    ...d.units.map((u) => {
      const test = u.lastTest ? `, last whole-book test ${u.lastTest.score}/${u.lastTest.total}` : "";
      return `• ${u.title}: ${u.percent}% read, ${u.understood}/${u.answered} right${test}`;
    }),
  ];
  if (d.due.length) lines.push("", `To revise: ${d.due.slice(0, 6).map((x) => x.idea).join("; ")}`);
  if (d.doubts.length) lines.push("", `Recent doubts: ${d.doubts.slice(0, 3).map((x) => `"${x.text}"`).join("; ")}`);
  return lines.join("\n");
}
