import { atomTable } from "./chem";
import type { Step, TeachPlan, Unit } from "./types";

interface Line {
  text: string;
  page: number;
}

const REPRINT = /Reprint\s+\d{4}-\d{2}\s*$/;
const RUNNING_HEAD = /^(?:(\d{1,3})\s+[A-Z][A-Z ,&-]{3,}|[A-Z][A-Z ,&-]{3,}\s+(\d{1,3}))$/;
const SECTION = /^(\d{1,2}\.\d{1,2})\s+([A-Z][^.]{2,80})$/;
const EXAMPLE = /^Example\s+(\d+)\s*:?\s*(.*)$/;
const SOLUTION = /^Solution\s*:?\s*(.*)$/;
const ACTIVITY = /^Activity\s+(\d+\.\d+)/;
const EXERCISE = /^(?:EXERCISE\s+(\d+\.\d+)|Q\s?U\s?E\s?S\s?T\s?I\s?O\s?N\s?S|QUESTIONS|EXERCISES)\s*$/;
const QUESTION = /^(\d{1,2})\.\s+(.+)$/;
const ARROW = /→|⟶/;
const STEP_START = /^(?:So|Therefore|Thus|Hence|Now|i\.e\.|or,|Then|We\s+have|Here|Since|Let|=)/;
const CONCLUSION = /^(?:So|Therefore|Thus|Hence)\b/;

export function cleanPages(pages: string[]): Line[] {
  const out: Line[] = [];
  pages.forEach((raw, i) => {
    let printed: number | null = null;
    let n = 0;
    for (let text of raw.split("\n")) {
      text = text.replace(REPRINT, "").replace(/((?:Activity|Figure) \d+\.\d+)(?:\1)+/g, "$1").replace(/\s+/g, " ").trim();
      if (!text) continue;
      const head = n++ === 0 ? RUNNING_HEAD.exec(text) : null;
      if (head) {
        printed = Number(head[1] ?? head[2]);
        continue;
      }
      out.push({ text, page: printed ?? i + 1 });
    }
  });
  return out;
}

function sentences(text: string, max: number): string[] {
  return (text.match(/[^.?!]+[.?!]+(?=\s|$)/g) ?? [text]).map((s) => s.trim()).filter((s) => s.length > 3).slice(0, max);
}

function stepsFrom(lines: string[]): Step[] {
  const groups: string[] = [];
  for (const l of lines) {
    if (groups.length === 0 || STEP_START.test(l) || /=/.test(l) || /^\(?[ivx]+\)/.test(l)) groups.push(l);
    else groups[groups.length - 1] += ` ${l}`;
  }
  return groups.slice(0, 24).map((g) => {
    const eq = g.includes("=");
    return { show: eq ? g : "", say: eq ? "Look at this line on the board and see how it follows from the one before." : g, why: "" };
  });
}

export const EXERCISE_HINTS = [
  "Read the question slowly and write down what is given and what you have to find.",
  "Look back at the worked examples in this lesson; one of them uses the same idea.",
  "Do one small step at a time and check each line before moving on.",
];

export function offlinePlan(pages: string[], meta: { bookId: string; lesson: number; title?: string }): TeachPlan {
  const lines = cleanPages(pages);
  const units: Unit[] = [];
  const base = (kind: Unit["kind"], title: string, page: number): Unit => ({ kind, title, page, say: [], show: [], known: [], steps: [], hints: [], solution: [] });
  const seenEq = new Set<string>();
  const caps = (pages[0] ?? "").split("\n").map((l) => l.trim()).find((l) => /^[A-Z][A-Z ,&-]{4,}$/.test(l) && !EXERCISE.test(l) && !RUNNING_HEAD.test(l));
  const title = meta.title ?? (caps ? caps.charAt(0) + caps.slice(1).toLowerCase() : "");
  let i = 0;

  const until = (stop: (l: string) => boolean, cap = 80) => {
    const got: Line[] = [];
    while (i < lines.length && got.length < cap && !stop(lines[i].text)) got.push(lines[i++]);
    return got;
  };
  const isBreak = (l: string) => SECTION.test(l) || EXAMPLE.test(l) || ACTIVITY.test(l) || EXERCISE.test(l);

  while (i < lines.length) {
    const { text, page } = lines[i];
    let m: RegExpExecArray | null;
    if ((m = SECTION.exec(text))) {
      i++;
      const body = until(isBreak, 30).map((l) => l.text).join(" ");
      const u = base("idea", `${m[1]} ${m[2]}`, page);
      u.say = sentences(body, 4);
      if (u.say.length) units.push(u);
      for (const def of body.match(/[^.]*\b(?:is called|are called|is known as|is said to be)\b[^.]*\./g) ?? []) {
        const d = base("definition", def.replace(/^.*\b(?:is called|are called|is known as|is said to be)\s+(?:an?\s+|the\s+)?/, "").replace(/[.,].*$/, "").slice(0, 80) || "Definition", page);
        d.say = [def.trim()];
        units.push(d);
      }
    } else if ((m = EXAMPLE.exec(text))) {
      i++;
      const q = [m[2], ...until((l) => SOLUTION.test(l) || isBreak(l), 20).map((l) => l.text)].join(" ").trim();
      const sol = SOLUTION.exec(lines[i]?.text ?? "");
      const work: string[] = [];
      if (sol) {
        i++;
        if (sol[1]) work.push(sol[1]);
        work.push(...until((l) => isBreak(l) || /^Remark\s*:/.test(l), 60).map((l) => l.text));
      }
      const u = base("worked_example", `Example ${m[1]}`, page);
      u.question = q;
      u.steps = stepsFrom(work);
      const last = [...work].reverse().find((l) => CONCLUSION.test(l));
      if (last) u.finalAnswer = last;
      u.say = ["Let us read the question together, then go through the book's solution one line at a time."];
      if (u.steps.length) units.push(u);
    } else if ((m = ACTIVITY.exec(text))) {
      i++;
      const body = until(isBreak, 14).map((l) => l.text);
      const u = base("figure_activity", `Activity ${m[1]}`, page);
      u.say = body.filter((l) => !/CAUTION/i.test(l)).slice(0, 8);
      units.push(u);
    } else if (EXERCISE.test(text)) {
      const label = EXERCISE.exec(text)?.[1];
      i++;
      const body = until((l) => SECTION.test(l) || EXAMPLE.test(l) || ACTIVITY.test(l) || (EXERCISE.test(l) && !/^Q/.test(l)), 120);
      let current: Unit | null = null;
      for (const l of body) {
        const q = QUESTION.exec(l.text);
        if (q) {
          current = base("exercise", `${label ? `Exercise ${label}` : "Questions"}, question ${q[1]}`, l.page);
          current.question = q[2];
          current.hints = EXERCISE_HINTS;
          units.push(current);
        } else if (current && (current.question?.length ?? 0) < 900) current.question += ` ${l.text}`;
      }
    } else if (ARROW.test(text) && /[A-Z]/.test(text)) {
      i++;
      const eq = text.replace(/\s*\(\d+\.\d+\)\s*$/, "").trim();
      const words = /^[A-Z][a-z]+(?:\s+[a-z]+)*(?:\s*\+\s*[A-Z][a-z]+(?:\s+[a-z]+)*)*\s*→\s*[A-Z][a-z]+/.test(eq);
      if (!seenEq.has(eq) && (words || atomTable(eq)) && !/^\(?[ivx]+\)/.test(eq)) {
        seenEq.add(eq);
        const u = base("equation", eq.length < 60 ? eq : "A chemical equation", page);
        u.equation = eq;
        u.say = ["Count the atoms of each element on both sides of the arrow."];
        units.push(u);
      }
    } else i++;
  }

  return {
    bookId: meta.bookId,
    lesson: meta.lesson,
    title: title || `Lesson ${meta.lesson}`,
    source: "offline",
    createdAt: new Date().toISOString(),
    units: units.slice(0, 120),
  };
}
