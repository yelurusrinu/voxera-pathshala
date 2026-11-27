import { nextStart } from "./book/tools";
import type { Chapter } from "./book/types";
import type { CheckResult, ContextState } from "./context/manager";
import { jsonIn } from "./ollama";

const TELUGU_ORDINALS: Record<string, number> = {
  ఒకటో: 1, రెండో: 2, మూడో: 3, నాలుగో: 4, ఐదో: 5, ఆరో: 6, ఏడో: 7, ఎనిమిదో: 8, తొమ్మిదో: 9, పదో: 10,
};
const HINDI_ORDINALS: Record<string, number> = {
  पहली: 1, दूसरी: 2, तीसरी: 3, चौथी: 4, पांचवीं: 5, पाँचवीं: 5, छठी: 6, सातवीं: 7, आठवीं: 8, नौवीं: 9, दसवीं: 10,
  ग्यारहवीं: 11, बारहवीं: 12,
};
const EXAMS = /\b(upsc|ias|tspsc|appsc|psc|ssc|cgl|railways?|rrb|ntpc|bank|ibps|police|group[- ]?(?:1|2|i|ii)|neet|jee|eamcet|gate|cat)\b/i;
const COLLEGE = /\b(degree|college|b\.?\s?com|b\.?\s?sc|b\.?\s?a|b\.?\s?tech|engineering|iti|polytechnic|diploma|inter(?:mediate)?)\b/i;

export function detectLearner(text: string): string | null {
  const said = text.trim();
  const exam = EXAMS.exec(said)?.[1];
  if (exam) return `${exam.toUpperCase()} aspirant`;
  const klass =
    /\b(?:class|grade|std|standard)\s*(\d{1,2})\b/i.exec(said)?.[1] ??
    /\b(\d{1,2})(?:st|nd|rd|th)\s*(?:class|grade|std|standard)\b/i.exec(said)?.[1] ??
    (said.split(/\s+/).length <= 4 ? /\b(\d{1,2})(?:st|nd|rd|th)?\b/i.exec(said)?.[1] : undefined) ??
    /(\d{1,2})\s*(?:వ|వ\s*)\s*తరగతి/.exec(said)?.[1] ??
    /कक्षा\s*(\d{1,2})|(\d{1,2})\s*(?:वीं|वी)\s*कक्षा/.exec(said)?.slice(1).find(Boolean);
  const telugu = Object.entries(TELUGU_ORDINALS).find(([w]) => said.includes(`${w} తరగతి`))?.[1];
  const hindi = Object.entries(HINDI_ORDINALS).find(([w]) => said.includes(`${w} कक्षा`))?.[1];
  const n = Number(klass ?? telugu ?? hindi);
  if (n >= 1 && n <= 12) return `Class ${n}`;
  if (COLLEGE.test(said)) return "College student";
  if (/\b(competitive|exam)\b/i.test(said) || /పోటీ\s*పరీక్ష|प्रतियोगी/.test(said)) return "Competitive exam aspirant";
  return null;
}

export function ideaOf(chapter: Pick<Chapter, "title">): string {
  return chapter.title.replace(/^(?:lesson|chapter|unit|పాఠం|పాఠము|अध्याय|पाठ)\s+\S+\s*[—–:-]\s*/iu, "").replace(/\?$/, "").trim() || chapter.title;
}

export function finishedChapter(state: ContextState, chapters: Chapter[]): Chapter | null {
  const { chunk, offset } = nextStart(state);
  if (offset > 0) return null;
  return chapters.find((c) => c.lastChunk === chunk - 1 && state.furthestRead >= c.lastChunk) ?? null;
}

export function alreadyChecked(state: ContextState, chapter: Chapter): boolean {
  return (state.checks ?? []).some((c) => c.chunk >= chapter.firstChunk && c.chunk <= chapter.lastChunk);
}

export const isSkip = (text: string) =>
  /^(go on|continue|next|skip|later|not now|no|carry on|move on|చెప్పు|ముందుకు|ఆగు|आगे|अगला|बाद में)(?:[\s.!?,]|$)/i.test(text.trim());

export function checkPrompt(idea: string, lesson: string, answer: string, learner: string | null): string {
  return `A ${learner ?? "student"} was asked to explain "${idea}" in their own words after studying the lesson below. Judge only the meaning, not grammar, language or exact words; the answer may be in any language or mix of languages.
Reply with JSON only: {"result": "understood" | "partly" | "revise" | "skipped"}.
- understood: the main idea is right.
- partly: some of it is right but something important is missing or mixed up.
- revise: it is wrong, or they said they don't know.
- skipped: they did not try to explain (for example they asked something else or said to go on).

Lesson:
${lesson}

Student's answer: ${answer}`;
}

export function parseResult(raw: string): CheckResult | "skipped" | null {
  const value = (jsonIn(raw) as { result?: unknown } | null)?.result;
  return value === "understood" || value === "partly" || value === "revise" || value === "skipped" ? value : null;
}
