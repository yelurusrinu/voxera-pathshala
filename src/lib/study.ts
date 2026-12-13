import { nextStart } from "./book/tools";
import type { Chapter } from "./book/types";
import type { QuizItem } from "./book/notes";
import { currentLesson, isDrillActive, toRevise, type BookBrief, type CheckResult, type ContextState, type Drill, type DrillItem, type DrillKind } from "./context/manager";
import { jsonIn } from "./jsonIn";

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

// The sources are also run by Python's re in local-voice (armed notes): keep them to syntax both accept.
const TEST_REQUEST = /\b(chapter|unit|full|whole|mock|book) test\b|\b(test|quiz) me on (the )?(whole|full|entire|complete)\b|పూర్తి పరీక్ష|చాప్టర్ టెస్ట్|पूरा टेस्ट|चैप्टर टेस्ट/i;
const CARDS_REQUEST = /\bflash ?cards?\b|\b(key ?words?|word) (drill|practice|quiz)\b|\bdrill me\b|ఫ్లాష్ ?కార్డ్|फ्लैश ?कार्ड/i;
const QUIZ_REQUEST =
  /\b(quiz|test) me\b|\b(give|start|take|do|have) (me )?(a |the |one more )?quiz\b|\bask me (some )?questions\b|\bpractice questions\b|ప్రశ్నలు అడుగు|క్విజ్ (పెట్టు|ఇవ్వు|చేయి)|పరీక్ష పెట్టు|टेस्ट लो|मुझसे सवाल पूछ|क्विज़? (दो|लो|करो)|\bquiz (do|lo|karo|pettu)\b/i;
const REVISE_REQUEST = /\brevise (my|the|weak|again|it|this)\b|\b(let'?s|start|do|begin) (a )?revision\b|\bweak (topics|ideas|areas|points)\b|రివిజన్|రివైజ్|रिवीजन|रिवाइज/i;

const REQUESTS: [DrillKind, RegExp][] = [
  ["test", TEST_REQUEST],
  ["cards", CARDS_REQUEST],
  ["quiz", QUIZ_REQUEST],
  ["revise", REVISE_REQUEST],
];

export function drillRequests(text: string): DrillKind[] {
  return REQUESTS.filter(([, pattern]) => pattern.test(text)).map(([kind]) => kind);
}

export function drillRequest(text: string): DrillKind | null {
  return drillRequests(text)[0] ?? null;
}

export const isQuizRequest = (text: string) => drillRequest(text) === "quiz";
export const isReviseRequest = (text: string) => drillRequest(text) === "revise";

export const MAX_DRILL = 3;
export const MAX_TEST = 10;
export const MAX_CARDS = 6;

export const DRILL_NAME: Record<DrillKind, string> = { quiz: "quiz", revise: "revision", test: "whole-book test", cards: "flashcards" };

const asItem = (x: QuizItem, chapter: number): DrillItem => ({
  idea: x.q,
  chapter,
  q: x.q,
  a: x.a,
  ...(x.options ? { options: x.options, correct: x.correct } : {}),
});

export type TestScope = "lesson" | "learned" | "book";

export function testChapters(scope: TestScope, lesson: number, learnedUpTo: number, chapters: number): number[] {
  if (scope === "lesson") return [lesson];
  const last = scope === "learned" ? Math.max(lesson, learnedUpTo) : chapters - 1;
  return Array.from({ length: last + 1 }, (_, i) => i);
}

// Recently asked questions go last, so each test is new until the bank runs out.
export function pickTest(pool: DrillItem[], recent: readonly string[], n = MAX_TEST, rand: () => number = Math.random): DrillItem[] {
  const seen = new Set(recent);
  const shuffled = pool.map((x) => ({ x, k: rand() })).sort((a, b) => a.k - b.k).map((p) => p.x);
  return [...shuffled.filter((x) => !seen.has(x.q ?? x.idea)), ...shuffled.filter((x) => seen.has(x.q ?? x.idea))].slice(0, n);
}

function testTitle(items: DrillItem[], book: BookBrief): string {
  const chapters = [...new Set(items.map((x) => x.chapter))].sort((a, b) => a - b);
  if (chapters.length === 1) return `Lesson test: ${ideaOf(book.chapters[chapters[0]] ?? book.chapters[0])}`;
  if (chapters.length < book.chapters.length) return `Test: lessons 1 to ${chapters[chapters.length - 1] + 1}`;
  return `Whole-book test: ${book.title}`;
}

export function cardQuestion(term: string, language: string): string {
  if (language === "Telugu") return `"${term}" అంటే ఏమిటి?`;
  if (language === "Hindi") return `"${term}" का क्या मतलब है?`;
  return `What does "${term}" mean?`;
}

export function buildDrill(kind: DrillKind, state: ContextState, book: BookBrief, chapter: number, given?: DrillItem[]): Drill | null {
  const lesson = book.chapters[chapter];
  if (kind === "revise") {
    const bank = new Map(book.chapters.flatMap((_, i) => (book.notes?.[i]?.quiz ?? []).map((x) => [x.q, asItem(x, i)] as const)));
    const weak = toRevise(state)
      .slice(0, MAX_DRILL)
      .map((c) => bank.get(c.idea) ?? { idea: c.idea, chapter: Math.max(0, book.chapters.findIndex((ch) => c.chunk >= ch.firstChunk && c.chunk <= ch.lastChunk)) });
    return weak.length ? { kind, items: weak, next: 0, title: "Revise weak topics" } : null;
  }
  if (kind === "test") {
    if (given?.length) return { kind, items: given.slice(0, MAX_TEST), next: 0, title: testTitle(given, book) };
    const lessons = book.chapters.map((_, i) => (book.notes?.[i]?.quiz ?? []).map((x) => asItem(x, i))).filter((l) => l.length);
    const per = lessons.length > MAX_TEST / 2 ? 1 : 2;
    const items = lessons.flatMap((l) => l.slice(0, per)).slice(0, MAX_TEST);
    return items.length ? { kind, items, next: 0, title: `Whole-book test: ${book.title}` } : null;
  }
  if (!lesson) return null;
  const title = `${kind === "cards" ? "Flashcards" : "Quiz"}: ${ideaOf(lesson)}`;
  if (given?.length) return { kind, items: given.slice(0, kind === "cards" ? MAX_CARDS : MAX_DRILL), next: 0, title };
  if (kind === "cards") {
    const items = (book.notes?.[chapter]?.words ?? [])
      .slice(0, MAX_CARDS)
      .map((w) => ({ idea: w.term, chapter, term: w.term, q: cardQuestion(w.term, book.language), a: w.meaning }));
    return items.length ? { kind, items, next: 0, title } : null;
  }
  const bank = (book.notes?.[chapter]?.quiz ?? []).map((x) => asItem(x, chapter));
  const items = bank.length ? bank.slice(0, MAX_DRILL) : Array.from({ length: MAX_DRILL }, (_, i) => ({ idea: `${ideaOf(lesson)}: question ${i + 1}`, chapter }));
  return { kind, items, next: 0, title };
}

export interface ArmedNote {
  text: string;
  when?: string;
  unless?: string;
  otherwise?: string;
  check?: { id: string; question: string; answer: string };
}

// Also run by Python's re (armed notes "unless"): keep to syntax both accept.
const QUESTION =
  /\?\s*$|^(what|why|how|when|where|which|who|can you|could you|please explain|explain|tell me|i don'?t understand)\b|\b(ante enti|matlab kya|kya hota|kya hai)\b|ఏమిటి|ఏంటి|అర్థం కాలేదు|क्या है|समझ नहीं/i;

export const isQuestion = (text: string) => QUESTION.test(text.trim());

const STOP_DURING_DRILL = /^(ok(ay)?,? |please )?(stop|pause|wait|enough)\b|^(ఆపు|ఆపండి|చాలు|रुको|बस)/i;

const CHECK_QUESTION =
  "in at most four sentences, then end with one short question that checks they understood it, such as \"So, what happens when…?\", and stop. Never end with \"Shall I go on?\".";

const NO_TOOLS = "Do not call any tool.";

export function drillStartNote(drill: Drill): string {
  const first = drill.items[0];
  if (drill.kind === "revise") return `Start revision now: ${reviseTeach(first, 1)} ${NO_TOOLS}`;
  const name = DRILL_NAME[drill.kind];
  const count = drill.items.length;
  return first.q
    ? `Start the ${name} now. Say only this, in the listener's language, and stop: "Let's start the ${name}: ${count} questions, also on your screen. Question 1: ${first.q}" Do not explain or answer it yourself, do not ask whether to start and do not read out answer choices. ${NO_TOOLS}`
    : `Start a ${name} now: ask one short question about the lesson, in the listener's language, and stop. Do not ask whether to start. ${NO_TOOLS}`;
}

export function reviseStartNote(first: DrillItem | string | undefined): string {
  return first
    ? drillStartNote({ kind: "revise", next: 0, items: [typeof first === "string" ? { idea: first, chapter: 0 } : first] })
    : `Nothing is marked to revise yet: say so in one sentence and offer a quick quiz. ${NO_TOOLS}`;
}

export function lessonQuizNote(lesson: string, drill: Drill): string {
  const first = drill.items[0];
  const line = first.q
    ? `"That is the end of the lesson ${lesson}. Quick quiz: ${drill.items.length} questions, also on your screen. Question 1: ${first.q}"`
    : `"That is the end of the lesson ${lesson}. Quick quiz!" followed by one short question about the lesson`;
  return `Not read: the lesson has ended. Say only this, in the listener's language, and stop: ${line} Do not explain or answer it yourself and do not read out answer choices. ${NO_TOOLS}`;
}

function reviseTeach(item: DrillItem, n: number): string {
  return item.q
    ? `explain the idea behind this question again, simply, with a fresh everyday example, without saying its answer, in at most four sentences. Then say only this question and stop: "Question ${n}: ${item.q}"`
    : `explain "${item.idea}" again simply, in a new way with a fresh everyday example, ${CHECK_QUESTION}`;
}

export function verdictNote(result: CheckResult, reason: string | undefined): string {
  if (result === "understood") {
    return `The app checked the answer: it is right. Begin your reply with one short, warm sentence saying it is right${reason ? `, then give the reason in one sentence: ${reason}` : ""}.`;
  }
  const part = result === "partly" ? "partly right" : "not right yet";
  return `The app checked the answer: it is ${part}. Begin your reply by saying kindly that it is almost there, then ${reason ? `say the correct answer and the reason: ${reason}` : "explain the right answer in one or two sentences."}`;
}

function drillStepNote(drill: Drill): string {
  const k = drill.next;
  const item = drill.items[k];
  const next = drill.items[k + 1];
  const name = DRILL_NAME[drill.kind];
  const finished = `say the ${name} is finished: their score and every answer with its reason are on the screen and in Progress.`;
  const done =
    drill.kind === "revise"
      ? `say the revision is finished and their answers are marked in Progress, then ask whether to go on.`
      : drill.after === "next-lesson"
        ? `${finished} Then say in a few words that the next lesson starts now, and call read_passage with from=next.`
        : drill.after === "book-end"
          ? `${finished} Then say the whole book is finished, and that they can take a whole-book test by saying "test me on the whole book".`
          : `${finished} Then ask whether to go on.`;
  const about = item.q ? `question ${k + 1}: "${item.q}"` : drill.kind === "revise" ? `your question about "${item.idea}"` : "your last question";
  const then =
    drill.kind === "revise"
      ? next
        ? reviseTeach(next, k + 2)
        : done
      : next
        ? next.q
          ? `say only this next question, in the listener's language, and stop: "Question ${k + 2}: ${next.q}"`
          : "ask one more short question about the lesson and stop."
        : done;
  const tools = !next && drill.after === "next-lesson" ? "" : ` ${NO_TOOLS}`;
  return `The listener's message is their answer to ${about}. After the sentences about their answer, ${then}${tools}`;
}

export function drillStep(drill: Drill): string {
  return drillStepNote(drill);
}

export const gradeKey = (item: DrillItem) => item.q ?? item.idea;

export function optionResult(item: DrillItem, picked: number): CheckResult {
  return picked === item.correct ? "understood" : "revise";
}

export function armedNotes(state: ContextState, book: BookBrief): ArmedNote[] {
  if (book.kind !== "textbook") return [];
  if (isDrillActive(state.drill)) {
    const item = state.drill.items[state.drill.next];
    const repeat = item.q ? `say only this question again and stop: "Question ${state.drill.next + 1}: ${item.q}"` : "ask your last question again and stop.";
    return [
      {
        text: drillStepNote(state.drill),
        check: { id: gradeKey(item), question: item.q ?? "", answer: item.a ?? "" },
        unless: `${QUESTION.source}|${STOP_DURING_DRILL.source}`,
        otherwise: `The listener asked a question during the ${DRILL_NAME[state.drill.kind]}; it is not their answer. Answer it in two or three simple sentences without giving away the answer to the current question, then ${repeat} ${NO_TOOLS}`,
      },
    ];
  }
  const lesson = currentLesson(state, book);
  const notes: ArmedNote[] = [];
  for (const [kind, pattern] of REQUESTS) {
    const drill = buildDrill(kind, state, book, lesson);
    const text = drill ? drillStartNote(drill) : kind === "revise" ? reviseStartNote(undefined) : null;
    if (text) notes.push({ text, when: pattern.source });
  }
  return notes;
}

const DOUBT =
  /\?|\b(what|why|how|when|where|which|who|whom|explain|meaning|mean|difference|example)\b|\b(enti|endhuku|ela|ante|kya|kyun|kyon|kaise|matlab|samjhao|batao)\b|ఏమిటి|ఏంటి|ఎందుకు|ఎలా|అంటే|అర్థం|క్యా|क्या|क्यों|कैसे|मतलब|समझाओ|बताओ/i;
const COMMAND =
  /^(continue|go on|start|stop|pause|resume|next|repeat|read|yes|no|ok(ay)?|reset|class|grade)\b|continue reading|start reading|నాకు .*పెట్టు/i;

export function isDoubt(text: string): boolean {
  const t = text.trim();
  if (t.split(/\s+/).length < 2 || COMMAND.test(t) || drillRequest(t) || detectLearner(t)) return false;
  return DOUBT.test(t);
}

export const isDrillStop = (text: string) =>
  /^(stop|enough|that'?s enough|end (the )?(quiz|revision|test|flashcards)|stop (the )?(quiz|revision|test|flashcards)|go on|continue( reading)?|later|not now|ఆపు|చాలు|ఆపేయ్|बस|रुको|बंद करो)(?:[\s.!?,]|$)/i.test(text.trim());

export const isAgreement = (text: string) =>
  /^(yes|yeah|yep|ok(ay)?|sure|start|go ahead|let'?s (start|go|begin)|ready|అవును|సరే|హా|हाँ|हां|ठीक है|चलो)(?:[\s.!?,]|$)/i.test(text.trim()) && text.trim().split(/\s+/).length <= 4;

export function answerPrompt(question: string, expected: string | undefined, lesson: string, answer: string, learner: string | null): string {
  return `A tutor asked a ${learner ?? "student"} this question about the lesson below: "${question}"${expected ? `\nA correct answer is: ${expected}` : ""}
Judge whether the student's answer is right. Judge only the meaning, not grammar, language or exact words; the answer may be in any language or mix of languages, and a different correct answer also counts.
Reply with JSON only: {"result": "understood" | "partly" | "revise" | "skipped"}.
- understood: the answer is right.
- partly: part of it is right but something important is missing or mixed up.
- revise: it is wrong, or they said they don't know.
- skipped: they did not try to answer (for example they asked something else).

Lesson:
${lesson}

Student's answer: ${answer}`;
}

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
