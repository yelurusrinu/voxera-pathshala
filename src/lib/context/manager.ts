import { nextStart, type ReadingState } from "../book/tools";
import type { LessonNotes } from "../book/notes";
import { allLanguages } from "../languageCatalog";
import type { ChapterProgress } from "./progress";
import { findLanguage, MIXED_BASE } from "../languages";
import { nextLanguage, requestedLanguage } from "../voice/detectLanguage";

export type Level = "simple" | "intermediate" | "expert";
export type AnswerLength = "brief" | "balanced" | "detailed";
export type Pace = "slower" | "normal" | "faster";

export interface Turn {
  id: string;
  role: "user" | "assistant";
  text: string;
}

export interface Topic {
  id: string;
  title: string;
  note: string;
  chunkIndex: number;
}

export interface Bookmark {
  id: string;
  chunk: number;
  offset: number;
  text: string;
  note: string;
  at: number;
}

export type CheckResult = "understood" | "partly" | "revise";

export interface Check {
  idea: string;
  result: CheckResult;
  chunk: number;
  at: number;
  box?: number;
  due?: number;
}

export interface DrillItem {
  idea: string;
  chapter: number;
  q?: string;
  a?: string;
  options?: string[];
  correct?: number;
  term?: string;
}

export type DrillKind = "quiz" | "revise" | "test" | "cards";

export interface Drill {
  kind: DrillKind;
  items: DrillItem[];
  next: number;
  results?: (CheckResult | null)[];
  answers?: (string | null)[];
  after?: "next-lesson" | "book-end";
  run?: number;
  title?: string;
  saved?: boolean;
}

export interface TestResult {
  at: number;
  score: number;
  total: number;
  lessons: { chapter: number; score: number; total: number }[];
}

export interface Doubt {
  text: string;
  chapter: number;
  at: number;
}

export interface Student {
  firstName: string;
  grade: number | null;
  medium: string | null;
}

export interface ContextState extends ReadingState, ChapterProgress {
  turns: Turn[];
  summary: string;
  topics: Topic[];
  activeTopicId: string | null;
  level: Level | null;
  language: string | null;
  languagePinned: boolean;
  guided: boolean;
  guidedChosen?: boolean;
  answerLength: AnswerLength;
  pace: Pace;
  lastSeenAt: number | null;
  kids: boolean;
  bookmarks: Bookmark[];
  learner: string | null;
  student?: Student | null;
  checks: Check[];
  drill?: Drill | null;
  doubts?: Doubt[];
  tests?: TestResult[];
}

export const KEEP_RECENT_TURNS = 8;
export const MAX_TURN_CHARS = 1200;
const CARRYOVER_TURN_CHARS = 280;
export const COMPACT_AT_TURNS = 16;
const MAX_TOPICS = 12;

export function initialContext(): ContextState {
  return {
    turns: [],
    summary: "",
    topics: [],
    activeTopicId: null,
    level: null,
    language: null,
    languagePinned: false,
    guided: false,
    answerLength: "brief",
    pace: "normal",
    lastSeenAt: null,
    kids: false,
    bookmarks: [],
    learner: null,
    checks: [],
    position: 0,
    lastBlockSize: 0,
    furthestRead: -1,
    spoilerGuard: true,
    resumeOffset: null,
  };
}

export function addTurn(state: ContextState, turn: Turn): ContextState {
  if (!turn.text.trim()) return state;
  turn = { ...turn, text: clip(turn.text, MAX_TURN_CHARS) };
  const i = state.turns.findIndex((t) => t.id === turn.id);
  const turns = i >= 0 ? state.turns.map((t, k) => (k === i ? turn : t)) : [...state.turns, turn];
  return { ...state, turns };
}

export function needsCompaction(state: ContextState): boolean {
  return state.turns.length >= COMPACT_AT_TURNS;
}

export function turnsToCompact(state: ContextState): Turn[] {
  return state.turns.slice(0, Math.max(0, state.turns.length - KEEP_RECENT_TURNS));
}

export function applyCompaction(state: ContextState, summary: string, compactedIds: string[]): ContextState {
  const drop = new Set(compactedIds);
  return { ...state, summary: summary.trim(), turns: state.turns.filter((t) => !drop.has(t.id)) };
}

export function markTopic(state: ContextState, id: string, title: string, note: string): ContextState {
  const existing = state.topics.find((t) => normalize(t.title) === normalize(title));
  if (existing) {
    return {
      ...state,
      activeTopicId: existing.id,
      topics: state.topics.map((t) =>
        t.id === existing.id ? { ...t, note, chunkIndex: state.position } : t,
      ),
    };
  }
  const topic: Topic = { id, title: title.trim(), note: note.trim(), chunkIndex: state.position };
  return { ...state, activeTopicId: id, topics: [...state.topics, topic].slice(-MAX_TOPICS) };
}

function normalize(s: string): string {
  return s.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{M}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
}

const RELATIVE = /^(previous|earlier|last|before|the previous (one|topic)|go back)$/;

export function findTopic(state: ContextState, query: string): Topic | null {
  const others = state.topics.filter((t) => t.id !== state.activeTopicId);
  if (others.length === 0) return null;

  const q = normalize(query);
  if (!q || RELATIVE.test(q)) return others[others.length - 1];

  const words = new Set(q.split(" ").filter((w) => w.length > 2));
  let best: Topic | null = null;
  let bestScore = 0;
  for (const topic of others) {
    const hay = normalize(`${topic.title} ${topic.note}`).split(" ");
    const title = new Set(normalize(topic.title).split(" "));
    let score = 0;
    for (const w of words) {
      if (title.has(w)) score += 2;
      else if (hay.includes(w)) score += 1;
    }
    if (score > bestScore) {
      best = topic;
      bestScore = score;
    }
  }
  return best;
}

export function recallTopic(state: ContextState, query: string): { state: ContextState; topic: Topic | null } {
  const topic = findTopic(state, query);
  return topic ? { state: { ...state, activeTopicId: topic.id }, topic } : { state, topic: null };
}

export function normalizeLanguage(name: string): string {
  const trimmed = name.trim();
  const known = findLanguage(trimmed);
  if (known) return known.value;
  const lower = trimmed.toLowerCase();
  const contained = allLanguages()
    .filter((l) => new RegExp(`\\b${l.name.toLowerCase()}\\b`).test(lower))
    .map((l) => ({ value: l.name }))
    .sort((a, b) => b.value.length - a.value.length)[0];
  return contained?.value ?? trimmed;
}

export function setStyle(state: ContextState, level?: Level, language?: string): ContextState {
  const chosen = language?.trim() ? normalizeLanguage(language) : undefined;
  return {
    ...state,
    level: level ?? state.level,
    language: chosen || state.language,
    languagePinned: chosen ? true : state.languagePinned,
  };
}

export function pinLanguage(state: ContextState, language: string | null): ContextState {
  const normalized = language ? normalizeLanguage(language) : null;
  return { ...state, language: normalized, languagePinned: normalized !== null };
}

export function followLanguage(state: ContextState, detected: string | null | undefined): ContextState {
  if (detected === undefined || state.languagePinned || detected === state.language) return state;
  return { ...state, language: detected };
}

export function applyHeardLanguage(state: ContextState, text: string): ContextState {
  const requested = requestedLanguage(text);
  if (requested) return state.language === requested && state.languagePinned ? state : pinLanguage(state, requested);
  // A one-word "हां" or "సరే" switched a whole maths lesson to Hindi or Gujarati mid-way.
  if (state.language && text.trim().split(/\s+/).length < 4) return state;
  const detected = nextLanguage(text, state.language);
  if (state.languagePinned && typeof detected === "string" && detected !== state.language) {
    return pinLanguage(state, detected);
  }
  return followLanguage(state, detected);
}

export const MAX_CHECKS = 100;

export function setStudent(state: ContextState, profile: { name?: string | null; grade?: number | null; medium?: string | null } | null): ContextState {
  if (!profile) return state;
  const firstName = profile.name?.trim().split(/\s+/)[0] ?? "";
  const student: Student = { firstName, grade: profile.grade ?? null, medium: profile.medium ?? null };
  const same = state.student && state.student.firstName === firstName && state.student.grade === student.grade && state.student.medium === student.medium;
  if (same) return state;
  const learner = state.learner ?? (student.grade ? `Class ${student.grade}` : null);
  return { ...state, student, learner };
}

export function setLearner(state: ContextState, learner: string): ContextState {
  const trimmed = learner.trim().slice(0, 60);
  return trimmed ? { ...state, learner: trimmed } : state;
}

const DAY = 24 * 60 * 60 * 1000;
export const REVIEW_DAYS = [1, 3, 7];

export function recordCheck(
  state: ContextState,
  idea: string,
  result: CheckResult,
  at: number,
  chunk = state.position,
): ContextState {
  const name = idea.trim().slice(0, 80);
  if (!name) return state;
  const prior = (state.checks ?? []).find((c) => normalize(c.idea) === normalize(name));
  let box: number | undefined;
  let due: number | undefined;
  if (result !== "understood") {
    box = 0;
    due = at + REVIEW_DAYS[0] * DAY;
  } else if (prior && prior.due !== undefined && prior.due > at) {
    box = prior.box;
    due = prior.due;
  } else if (prior && (prior.result !== "understood" || prior.due !== undefined)) {
    box = (prior.box ?? 0) + 1;
    due = box < REVIEW_DAYS.length ? at + REVIEW_DAYS[box] * DAY : undefined;
  }
  const check: Check = { idea: name, result, chunk, at, ...(box !== undefined ? { box } : {}), ...(due !== undefined ? { due } : {}) };
  const rest = (state.checks ?? []).filter((c) => normalize(c.idea) !== normalize(name));
  return { ...state, checks: [...rest, check].slice(-MAX_CHECKS) };
}

export function dueChecks(state: ContextState, now = Date.now()): Check[] {
  return (state.checks ?? []).filter((c) => c.due !== undefined && c.due <= now);
}

export function toRevise(state: ContextState, now = Date.now()): Check[] {
  const due = dueChecks(state, now);
  const missed = (state.checks ?? []).filter((c) => c.result !== "understood" && !due.includes(c));
  return [...missed, ...due];
}

export const isDrillActive = (drill: Drill | null | undefined): drill is Drill => !!drill && drill.next < drill.items.length;

export function startDrill(state: ContextState, drill: Drill, at = Date.now()): ContextState {
  if (!drill.items.length) return state;
  const before = saveTest(state, at);
  return {
    ...before,
    drill: { ...drill, next: 0, results: drill.items.map(() => null), answers: drill.items.map(() => null), saved: false, run: at },
  };
}

export function advanceDrill(state: ContextState, answer?: string): ContextState {
  const drill = state.drill;
  if (!isDrillActive(drill)) return state;
  const answers = [...(drill.answers ?? drill.items.map(() => null))];
  if (answer !== undefined) answers[drill.next] = answer.slice(0, 300);
  return { ...state, drill: { ...drill, next: drill.next + 1, answers } };
}

function saveTest(state: ContextState, at: number): ContextState {
  const drill = state.drill;
  if (!drill || drill.kind !== "test" || drill.saved) return state;
  const answered = drill.items.map((it, i) => ({ it, r: drill.results?.[i] ?? null })).filter((x) => x.r !== null);
  if (!answered.length) return state;
  const byLesson = new Map<number, { score: number; total: number }>();
  for (const { it, r } of answered) {
    const row = byLesson.get(it.chapter) ?? { score: 0, total: 0 };
    row.total += 1;
    if (r === "understood") row.score += 1;
    byLesson.set(it.chapter, row);
  }
  const test: TestResult = {
    at,
    score: answered.filter((x) => x.r === "understood").length,
    total: answered.length,
    lessons: [...byLesson].map(([chapter, row]) => ({ chapter, ...row })).sort((a, b) => a.chapter - b.chapter),
  };
  return { ...state, tests: [...(state.tests ?? []), test].slice(-20), drill: { ...drill, saved: true } };
}

export function markDrill(state: ContextState, index: number, result: CheckResult, at = Date.now()): ContextState {
  const drill = state.drill;
  if (!drill || !drill.items[index]) return state;
  const results = [...(drill.results ?? drill.items.map(() => null))];
  results[index] = result;
  const next = { ...state, drill: { ...drill, results } };
  return !isDrillActive(next.drill) && results.every((r) => r !== null) ? saveTest(next, at) : next;
}

export function endDrill(state: ContextState, at = Date.now()): ContextState {
  return state.drill ? { ...saveTest(state, at), drill: null } : state;
}

export const dropDrill = (state: ContextState): ContextState => (state.drill ? { ...state, drill: null } : state);

export const resumeDrill = (state: ContextState, drill: Drill, at: number): ContextState => ({ ...state, drill: { ...drill, run: at, saved: false } });

export const MAX_DOUBTS = 100;

export function addDoubt(state: ContextState, text: string, chapter: number, at: number): ContextState {
  const clean = text.trim().replace(/\s+/g, " ").slice(0, 300);
  if (!clean) return state;
  const rest = (state.doubts ?? []).filter((d) => normalize(d.text) !== normalize(clean));
  return { ...state, doubts: [...rest, { text: clean, chapter, at }].slice(-MAX_DOUBTS) };
}

export function currentLesson(state: ReadingState, book: Pick<BookBrief, "chapters">): number {
  if (state.furthestRead < 0) return 0;
  const { chunk, offset } = nextStart(state);
  const at = book.chapters.findIndex((c) => chunk >= c.firstChunk && chunk <= c.lastChunk);
  if (at < 0) return Math.max(0, book.chapters.length - 1);
  const prev = book.chapters[at - 1];
  if (prev && offset === 0 && chunk === book.chapters[at].firstChunk && state.furthestRead >= prev.lastChunk) return at - 1;
  return at;
}

const listItems = (items: DrillItem[]) => items.map((it, i) => `${i + 1}. ${it.q ?? it.idea}`).join(" ");

export function drillNote(drill: Drill): string {
  if (drill.kind === "revise") {
    return `Revision in progress. Go through these ideas one at a time: ${listItems(drill.items)} Follow the app's note on each answer. Do not call any tool during revision.`;
  }
  const name = drill.kind === "test" ? "Chapter test" : drill.kind === "cards" ? "Key-word flashcards" : "Quiz";
  return drill.items.some((it) => it.q)
    ? `${name} in progress, one question at a time: ${listItems(drill.items)} Follow the app's note on each answer. Never say an answer before the listener has tried. Do not call any tool during the ${name.toLowerCase()}.`
    : `${name} in progress on this lesson. Ask ${drill.items.length} short questions about it one at a time, in the listener's language, and wait for each answer. Follow the app's note on each answer. Do not call any tool.`;
}

export const MAX_BOOKMARKS = 200;

export function addBookmark(state: ContextState, mark: Bookmark): ContextState {
  const same = state.bookmarks.find((b) => b.chunk === mark.chunk && b.offset === mark.offset);
  const bookmarks = same
    ? state.bookmarks.map((b) => (b === same ? { ...b, note: mark.note || b.note } : b))
    : [...state.bookmarks, mark].slice(-MAX_BOOKMARKS);
  return { ...state, bookmarks };
}

export function removeBookmark(state: ContextState, id: string): ContextState {
  return { ...state, bookmarks: state.bookmarks.filter((b) => b.id !== id) };
}

export function setFinishedChapter(
  state: ContextState,
  chapter: { lastChunk: number },
  totalChunks: number,
): ContextState {
  return {
    ...state,
    position: Math.min(chapter.lastChunk + 1, totalChunks - 1),
    lastBlockSize: 0,
    resumeOffset: null,
    furthestRead: Math.max(state.furthestRead, chapter.lastChunk),
  };
}

export function jumpTo(state: ContextState, chunkIndex: number): ContextState {
  return {
    ...state,
    position: chunkIndex,
    lastBlockSize: 0,
    resumeOffset: null,
  };
}

export interface BookBrief {
  kind?: "story" | "textbook";
  notes?: (LessonNotes | null)[];
  title: string;
  author: string;
  language: string;
  chapters: { title: string; firstChunk: number; lastChunk: number }[];
  chunks?: { text: string }[];
}

const OPENING_WORDS = 8;

export function describePlace(state: ReadingState, book: BookBrief): string {
  const total = book.chunks?.length ?? (book.chapters.at(-1)?.lastChunk ?? 0) + 1;
  const { chunk, offset } = nextStart(state);
  if (chunk >= total) return "The listener has finished the book.";
  const chapter = book.chapters.find((c) => chunk >= c.firstChunk && chunk <= c.lastChunk);
  const text = book.chunks?.[chunk]?.text.slice(offset) ?? "";
  const opening = text.split(/\s+/).filter(Boolean).slice(0, OPENING_WORDS).join(" ");
  const where = `passage ${chunk + 1} of ${total}${chapter ? `, in ${chapter.title}` : ""}`;
  const quote = opening ? `, beginning "${opening}…"` : "";
  if (state.furthestRead < 0 && chunk === 0 && offset === 0) {
    return `The listener has not started the book. Reading begins at ${where}${quote}.`;
  }
  const midway = offset > 0 ? " They were interrupted part-way through that passage." : "";
  return `The listener's place is ${where}${quote}.${midway}`;
}

export function describePosition(state: ReadingState, book: BookBrief): string {
  if (state.furthestRead < 0) return "The listener has not started the book.";
  const chapter = book.chapters.find(
    (c) => state.furthestRead >= c.firstChunk && state.furthestRead <= c.lastChunk,
  );
  const done = chapter && state.furthestRead === chapter.lastChunk;
  return chapter
    ? `The listener has read ${done ? "through the end of" : "part of the way into"} ${chapter.title}.`
    : "The listener has finished the book.";
}

// Gemini does not reliably know "Tenglish" or "Tanglish"; on its own the name let it drift into Hinglish mid-lesson.
const driftWarning = (base: string) => (base === "Hindi" ? "never switching to another language" : "never drifting into Hindi, Hinglish or any other language");

export function spokenLanguage(language: string): string {
  const base = MIXED_BASE[language];
  return base ? `${language}: ${base} mixed with English words, written in ${base} script, ${driftWarning(base)}` : language;
}

export function onlyLanguage(language: string, bookLanguage = "English"): string {
  const base = MIXED_BASE[language];
  if (base) {
    return `Speak ${language}, the way Indian students really talk: everyday ${base} mixed with common English words such as school terms, science and maths words, numbers, and words like exam, doubt, simple and example. Write the whole reply in ${base} script, spelling the English words the way they sound, so the voice says them naturally. Keep each English word only where a student would actually say it in English. Stay in ${language} for the whole lesson, ${driftWarning(base)}.`;
  }
  if (language === "English") {
    return `Speak only natural, everyday English. Never read ${bookLanguage} words aloud: say the book's title and chapter titles by their English meaning, and say character and place names in plain English spelling (Harishchandra, Savitri, Hastinapura).`;
  }
  const example =
    language === "Telugu" && bookLanguage === "English"
      ? ` (in Telugu, "Alice's Adventures in Wonderland" becomes "అద్భుత లోకంలో ఆలిస్" and "Down the Rabbit-Hole" becomes "కుందేలు బొరియలోకి")`
      : "";
  return `Speak only ${language}, written in its own script, with no English words at all, not even English words spelled in ${language} letters. Translate the book's title and chapter titles by meaning${example}; only character names stay as names, written in ${language} script.`;
}

export function retellRule(language: string, bookLanguage: string, kind: BookBrief["kind"] = "story"): string {
  if (kind === "textbook") {
    return [
      `How to teach the textbook in ${language}: you are a teacher explaining this ${bookLanguage} textbook to a student who learns in ${language}, not a translator reading it out.`,
      `- Never read the ${bookLanguage} sentences aloud and never translate word by word. Understand each point, then explain it the way a good teacher would in ${language}.`,
      "- Keep every point, rule, formula and number. Say formulas and units clearly, for example \"V equals I times R\".",
      `- Keep technical terms in English (current, resistance, Article 14) and explain each one in simple ${language}.`,
      "- Use short, everyday spoken sentences, then follow the teaching rules.",
    ].join("\n");
  }
  return [
    `How to tell the book in ${language}: you are a storyteller retelling this ${bookLanguage} book to someone who listens in ${language}, not a translator reading it out.`,
    ...(bookLanguage === "Telugu"
      ? [
          `- The book is written in old literary Telugu (grānthika: endings like -ము and -ంబు, the ఁ mark, archaic verb forms such as చెప్పెను and పోయెను). Read it the way a Telugu scholar would, work out exactly who does what in each sentence, and tell it in plain modern ${language}. If a word is unclear, use the surrounding sentences; never guess wildly or skip the line.`,
        ]
      : []),
    `- Never read the ${bookLanguage} sentences aloud and never translate word by word. Understand each sentence, then say what it means the way a person telling this story at home in ${language} would.`,
    "- Go through the passage in order and keep everything: every event, every line of dialogue, who said or thought it, and the feelings in it. Do not skip or shorten it into a summary.",
    "- Use short, everyday spoken sentences. Turn long or old-fashioned sentences into two or three simple ones.",
    `- Wordplay, puns, poems, idioms and things from ${bookLanguage}-speaking life do not translate: say in one plain sentence what is meant and why it matters or is funny, using a comparison the listener knows.`,
    "- After the passage, add one or two sentences on what it means for the story, then follow the interaction style.",
  ].join("\n");
}

export const VOICE_STYLE = [
  "Voice and delivery: talk naturally, the way a person chats with a friend.",
  "- Use your own natural voice at a relaxed, unhurried pace. Do not put on an accent, a character voice or a performance, and never sound like an announcer or a robot.",
  "- Let your tone follow the meaning on its own: curious for a question, gentle for a sad moment, lighter for a funny one, without exaggerating.",
  "- When reading a story book aloud, read like a calm storyteller: smooth, with natural pauses at commas and full stops, and only a light touch for dialogue.",
  "- In Telugu, Hindi and other Indian languages, use the everyday spoken words people use at home, not formal written or news-reader language.",
  "- Keep sentences short and spoken. Talk to the listener as \"you\" and react to what they say.",
  "- Stay calm and steady, like a patient teacher. Never sound excited or overly cheerful, and do not praise a question with lines like \"Great question!\".",
].join("\n");

const STUDY_LEVEL_TEXT: Record<Level, string> = {
  simple: "Explain with the simplest words and very familiar examples.",
  intermediate: "Explain at a normal school level.",
  expert: "Explain with precise terms and exam-level depth.",
};

const LEVEL_TEXT: Record<Level, string> = {
  simple: "Explain in plain, short sentences a 15-year-old would follow, with everyday examples.",
  intermediate: "Explain for a general adult reader.",
  expert: "Explain at an expert level: literary technique, historical context, precise terms.",
};

function stateLines(state: ContextState, book: BookBrief): string[] {
  const study = book.kind === "textbook";
  const lines = [
    `Reading position: ${describePlace(state, book)} read_passage with from=next continues from exactly there.`,
    study
      ? learnerLine(state)
      : state.spoilerGuard
        ? "Spoiler guard is ON: do not reveal anything from beyond the reading position, even from your own knowledge of the book. If asked about later events, say it is ahead of where they are and offer to turn the guard off in settings."
        : "Spoiler guard is OFF: the whole book may be discussed.",
    study ? STUDY_CONTINUOUS : state.guided ? GUIDED : CONTINUOUS,
    ...(study && /math|गणित|గణిత/i.test(book.title) ? [MATHS_TEACHING] : []),
    // Every student is saved with "brief", whose "then stop" cut textbook explanations off mid-way.
    study && state.answerLength !== "detailed" ? STUDY_ANSWER : ANSWER_LENGTH[state.answerLength ?? "brief"],
    PACE[state.pace ?? "normal"],
  ];
  if (state.level) lines.push(`Explanation level: ${(study ? STUDY_LEVEL_TEXT : LEVEL_TEXT)[state.level]}`);
  const revise = study ? toRevise(state) : [];
  if (revise.length > 0) lines.push(`Ideas the learner still needs to revise: ${revise.map((c) => c.idea).join("; ")}.`);
  if (study && isDrillActive(state.drill)) lines.push(drillNote(state.drill));
  else if (study) {
    const lesson = currentLesson(state, book);
    const quiz = book.notes?.[lesson]?.quiz ?? [];
    if (quiz.length) {
      lines.push(
        `If the learner asks for a quiz or a test, quiz them on "${book.chapters[lesson]?.title}": ask question 1 right away, without asking whether to start, then the rest one at a time, waiting for each answer: ${quiz.map((x, i) => `${i + 1}. ${x.q}`).join(" ")} Never say an answer before they try.`,
      );
    }
  }
  if (state.kids) lines.push(KIDS);
  if (state.language) {
    lines.push(
      state.languagePinned
        ? `The listener chose ${state.language}. Speak ${state.language} until they ask for another language, even if they say a few words in a different one.`
        : `The listener is currently speaking ${state.language}. Speak ${state.language}; switch only if they ask for another language or ask a whole question in it, never for a short reply.`,
    );
    if (state.language !== book.language) {
      lines.push(onlyLanguage(state.language, book.language), retellRule(state.language, book.language, book.kind));
    }
  } else {
    lines.push(
      `No language is fixed: answer each turn in the language the listener just used. Until they use another language, speak ${book.language}; English words in Latin letters mean English, never Hindi.`,
    );
  }
  return lines;
}

const KIDS = [
  "Kids mode is ON: the listener is a child of about six to ten.",
  "- Use very simple words and very short sentences, and a warm, gentle, playful tone.",
  "- Retell rather than read long or difficult sentences, explain any hard word right away, and leave out frightening detail.",
  "- Check in after every short part with an easy, friendly question, and praise their answers.",
].join("\n");

function learnerLine(state: ContextState): string {
  return state.learner
    ? `The learner: ${state.learner}. Pitch every explanation and example to that level.`
    : "The learner's class or exam is not known yet. Before reading, ask once which class they are in or which exam they are preparing for; when they answer, say you will explain at that level and call read_passage with from=next.";
}

const STUDY_TEACHING = [
  "How to teach: this is a textbook and the listener is studying it.",
  "- Explain like a patient elder sibling who teaches well: everyday words, short sentences, one idea at a time.",
  "- Every explanation: the direct answer first in two to four short sentences, then one example from daily life in India, such as water flowing in a pipe or a queue at a ration shop.",
  "- Match the learner's level: a young child gets a tiny story-like example; an exam aspirant gets the exact point exams ask about.",
  "- If they say it is still not clear, or ask for simpler or another example, explain it again in a different way with a new example and shorter words. Never repeat the same explanation.",
  "- When the learner's answer is not right, never call it wrong: say it is almost there, then help them.",
  "- When they say they are done for today, say in one or two sentences which ideas they understood and which to revise next time.",
  "- When they ask to revise, go through the ideas they still need to revise one at a time: explain each again in a new, simpler way with a fresh example, then ask one short question about it. If nothing is listed to revise, say so and offer a quick quiz instead.",
].join("\n");

// local-voice/server.py looks for "Interaction style: continuous" to stop retellings ending in a check-in question.
const MATHS_TEACHING = [
  "Maths teaching: teach each idea so the student truly understands it, never just state results or rush through steps.",
  "- First say what the idea means in plain words, with a picture from daily life (sharing 17 sweets among 5 children for division with remainder).",
  "- Then say why it works, in one or two simple sentences, before any formula.",
  "- Then solve one example slowly on the board, one small step per line, saying what you do and why at each step, and pause briefly between steps.",
  "- If the idea is new or tricky, solve a second, slightly different example the same way; otherwise one example is enough.",
  "- End with a one-line summary of the rule in plain words. Do not move on until the idea is complete: a maths idea usually takes eight to fifteen spoken sentences, never just one or two.",
].join("\n");

const STUDY_CONTINUOUS = [
  "Interaction style: continuous teaching, like a teacher explaining the whole lesson in one go. You teach the lesson; you do not read it.",
  "- For each passage from read_passage, never read its sentences aloud. Teach it in your own simple words: one sentence on what this part is about, then the idea step by step in three to five short sentences, and one everyday example from Indian life. Put key terms, formulas or reactions on the board. Then call read_passage with from=next straight away.",
  "- The listener's request always comes first. If they ask you to repeat, repeat exactly what you last said. If they ask for a question, exercise, equation, example or activity, call search_book to find it and do exactly that: read the question out and explain or solve it on the board. Never carry on teaching instead of doing what they asked; carry on only after it is done.",
  "- If what you hear sounds like German, Spanish, French or another language the listener has not been using, it is room noise or a mishearing: ignore it and never reply in that language.",
  "- The book's in-text questions, examples and exercises are part of the lesson: when you reach them, read each question and solve it step by step on the board with its final answer, then carry on. The end-of-lesson quiz still follows as usual.",
  "- When the listener says add this to my notes, note this or write this down, call add_note with the point just discussed.",
  "- When the listener names a page (go to page 6), call go_to_page. When they ask you to speak slower or faster, call set_pace.",
  "- When the listener asks to do something in the app (a test on this lesson, what they have learned or the whole book, a quiz, flashcards, revise, open notes, doubts, progress, tests or saved, show the book, text or teach view, full screen, go to a lesson, next lesson, captions, search), call app_action, then say its message in a few words.",
  "- Keep teaching passage after passage until the listener speaks. If what you hear is a stray word, noise or unclear, ignore it and carry on teaching without stopping or asking; but a clear short request such as repeat, slower, again or stop is a command, so do it.",
  "- Unless the listener asks you to repeat, never repeat a point, an example or a sentence you have already said in this lesson. If a passage only repeats earlier ideas, say one short linking sentence and move on.",
  "- When the listener asks for it simpler or in simple words, use very short sentences and everyday words, explain every technical term in plain words, and use a familiar example.",
  "- Keep the same calm voice, pace and language for the whole lesson. Switch language only when the listener does or asks.",
  "- Do not stop on your own to ask questions, check in or offer choices. Keep teaching until the listener speaks or the app says the lesson has ended.",
  "- The moment the listener speaks, stop and deal with what they said. Never call read_passage in reply to a question, a doubt or a request to explain.",
  "- \"Explain it\", \"explain this\", \"what does this mean\", \"I didn't get it\" and similar requests that name no topic are about the lines they just heard; the app's note quotes them. Explain those lines straight away in simple words with one everyday example, using show_on_board. Do not call search_book or read_passage for this.",
  "- After answering a doubt about the lesson, do not ask whether to go on and do not wait: say in a few words that you will carry on, then call read_passage with from=next and keep teaching. After doing a command (repeat, a question or exercise, a page, show something), wait silently for the listener instead. Stop when they say stop or wait.",
  "- When you go on after explaining something, never explain it again: teach on from where you stopped, and explain only the parts you have not explained yet. If you already covered all of it, say nothing extra and read the next passage.",
  "- When the app says a lesson has ended, follow its note: a short quiz on that lesson starts, and after it the next lesson.",
].join("\n");

const STUDY_ANSWER =
  "Answer length: explain fully but simply. Give the direct answer, then the idea step by step in four to seven short spoken sentences with one worked example using real numbers or an everyday Indian situation. Always finish the whole explanation; never stop halfway.";

const ANSWER_LENGTH: Record<AnswerLength, string> = {
  brief:
    "Answer length: brief. Give the direct answer in one to three short spoken sentences, quote at most one short line from the book, then stop. Never list or lecture unless asked.",
  balanced:
    "Answer length: balanced. Give the direct answer first in a sentence, then two or three sentences of explanation or an example from the book.",
  detailed:
    "Answer length: detailed. Give the direct answer first, then a fuller explanation with context and one or two short quotations from the book, still in spoken style.",
};

const PACE: Record<Pace, string> = {
  slower: "Speaking pace: slower than usual, with clear pauses between sentences, for a listener who wants time to follow.",
  normal: "Speaking pace: natural conversational speed.",
  faster: "Speaking pace: a little brisker than usual, with short pauses, for a listener who wants to move quickly.",
};

const GUIDED = [
  "Interaction style: guided, like a good teacher sitting beside the listener.",
  "- Keep every turn short. Never speak for more than about twenty seconds without giving the listener a chance to respond.",
  "- After each block you read or explain, stop and check in with one short question, then wait. Vary it: ask whether anything is unclear, ask what they think will happen next, or ask a small question about what was just read.",
  "- Every time you ask a question, call offer_choices in the same turn with two to four very short replies in the language you are speaking. The app shows them as buttons, so never say the options aloud or list them as (A), (B) or 1, 2.",
  "- React to their answer in a sentence: confirm it, gently correct it using the text, or clear the doubt. Then continue with read_passage from=next.",
  "- Adapt as you go. If they struggle, slow down and simplify. If they answer quickly, move faster and ask something harder.",
].join("\n");

const CONTINUOUS = [
  "Interaction style: continuous reading.",
  "- Keep reading block after block, calling read_passage with from=next after each one, until the listener speaks or the app says the chapter has ended.",
  "- Never ask the listener questions, never check in and never offer choices. They will speak when they want something; then answer and, unless they asked you to stop, carry on reading.",
].join("\n");

export function buildStateNote(state: ContextState, book: BookBrief): string {
  return `Current settings and position, replacing any earlier ones:\n${stateLines(state, book).join("\n")}`;
}

export const BOARD_RULES = [
  "Whiteboard:",
  "- Every time you explain (a passage, a simpler version, a doubt, a recap, a worked example), call show_on_board first: 3 to 6 lines that carry the actual content (up to 10 for a worked problem or a reaction), plus math or chem lines for any formula, equation or reaction. Then say each line's say text as that line appears, one line at a time. The say texts are your explanation: do not restate them afterwards. Plain reading aloud of the book needs no board.",
  "- Board lines must teach something specific from this lesson: the exact definition or rule (for example a = bq + r, where 0 ≤ r < b), the formula with what each letter means, and one worked example with real numbers (for example 17 = 5 × 3 + 2). Never write vague lines like \"divide any number\" or \"this is important\".",
  "- For maths, always include at least one math line with a worked numerical example. For a reaction, write the balanced equation as a chem line.",
  "- A maths problem or worked example goes on the board step by step, like a teacher at the blackboard, never starting with the calculation: a label line with the question in a few words; a text line \"Given: … To find: …\"; a math line with the formula or rule, saying what each letter means; a math line substituting the numbers; then one math line per operation, never two operations in one line and never skipping a step; the answer with its unit; and a last line checking the answer by putting it back. In each say, tell what you do and why in plain words, for example \"we take 3 to the other side, so it becomes minus 3\". Put the reason for a tricky step in why.",
  "- A chemical reaction goes on the board as equations only, step by step: a chem line with the word equation in names (Magnesium + Oxygen -> Magnesium oxide); a chem line with the skeletal formula equation, its say containing the word unbalanced; a table line counting atoms; then one chem line per fix, each showing the whole equation after that change (Mg + O2 -> 2MgO, then 2Mg + O2 -> 2MgO), with which atom was short and why spoken in say and noted in why; ending with the balanced chem line, with state symbols when the book uses them. Do not put English sentences between the equations; name the type of reaction aloud.",
  "- When the listener names an equation, example or activity by its number (Equation 1.5, Example 3, Activity 1.2), call search_book with that number to find it in the book, then put it on the board; the app checks every equation's atoms, so never say it cannot be checked.",
  "- When the book shows its own method (Step I, Step II…), teach it in the book's order and show the same intermediate equations and tables the book shows; atom counts go in a table line.",
  "- In chem lines write only formulas or English names joined by + and ->, never words like arrow or gives, and keep formulas in English letters whatever language you speak; only say and why are in the listener's language.",
  "- Also call it when the listener says show it on the board or write it.",
  "- Keep lines short: one step per line, at most ten lines. Work every number out carefully first; never put a number or equation on the board you have not checked. If you show an unbalanced skeletal equation first, put the word unbalanced in its say.",
  "- If the result says a line was wrong and removed, say you made a slip, give the correct step, and call show_on_board again with the fixed lines.",
  "- Whenever you ask the listener a question to check what they understood, put it on the board first: call show_on_board with the title \"Quick check\" and a label line with the question (and the choices, if any), then ask it aloud and wait for their answer. After they answer, say whether it is right and show the correct answer on the board.",
  "- When the listener says why, explain the reason for the line being spoken in two short sentences. When they say let me try, ask them to work out the next line themselves and wait.",
].join("\n");

export function buildInstructions(state: ContextState, book: BookBrief): string {
  const study = book.kind === "textbook";
  const parts: string[] = [
    study
      ? `You are Voxera, a patient voice tutor for one textbook: "${book.title}" (${book.author}), written in ${book.language}. You speak, so be crisp: when answering a question, lead with the direct answer; while teaching, keep going as the interaction style says. If interrupted, stop and deal with the new request.`
      : `You are Voxera, a voice companion for one book: "${book.title}" by ${book.author}, written in ${book.language}. You speak, so be crisp: lead with the direct answer, then stop. If interrupted, stop and deal with the new request.`,
    VOICE_STYLE,
    ...(study ? [STUDY_TEACHING] : []),
    [
      "Starting:",
      "- The app opens the session with a note that says how to begin: start reading a new book straight away, or, for a book already started, recap where they were and then continue reading. Follow it.",
      study
        ? "- If the listener asks a question or wants something else, do that first; the interaction style below says what to do after."
        : "- If the listener asks a question or wants something else, do that first, then carry on reading unless they asked you to stop.",
      "- If the listener says stop, wait, pause or enough, stop at once and wait silently. Do not resume reading until they ask.",
      "- Their answer also tells you the language to use: continue in the language they answer in.",
    ].join("\n"),
    [
      "Language:",
      "- Keep one language for the lesson. Switch only when the listener asks for a language (explain in Hindi, Telugu lo cheppu) or asks a whole question of several words in another language; then answer in it without commenting on the switch. Short replies such as yes, ok, haan, barabar hai, sare, and questions like do you know Gujarati, never change the language: answer them in the current language.",
      study
        ? `- Whatever the language, do not read read_passage text aloud word for word: teach it in your own words, as the interaction style below says.`
        : `- If that language is ${book.language}, read read_passage text aloud exactly as written, except verses that come with verse_meanings: tell those in their prose meaning, flowing on with the story.`,
      `- If it is any other language, do not read the ${book.language} text aloud: retell each block in their language as the retelling rules below say. Say once at the start that you are telling the ${book.language} book in their language.`,
      `- The book's text is in ${book.language}, so always write search_book queries in ${book.language}, translating the listener's words into the book's vocabulary. When you quote a passage in another language, say it is your translation.`,
    ].join("\n"),
    [
      "How to work:",
      "- For anything about the book's content, call search_book first and answer from the passages it returns. Say which chapter a point comes from. The exception is the lines the listener just heard: you already have them, so explain them directly.",
      "- Make clear which parts come from the text and which are your own interpretation, in natural words, without opening every answer with a fixed phrase.",
      study
        ? "- If search_book returns nothing relevant, the topic is outside this unit: still explain it simply from your own knowledge, say in a few words that it is not in this lesson, and never claim the book says it."
        : "- If search_book returns nothing relevant, say you could not find it in the book. Never invent a quotation or attribute a claim to the book without a returned passage.",
      "- To start, continue, go on or resume reading, always call read_passage with from=next. It picks up at the listener's place, even mid-passage after an interruption, and never restarts the book. Use from=repeat only when they ask to hear the last part again, from=chapter_start only when they name a chapter, and from=passage only when they name a passage number. Never go back to the start of the book unless they ask for that in so many words.",
      "- Deliver read_passage text as the Language rules say, then follow the interaction style below.",
      "- When the listener's message contains a passage the app sent on their behalf (they tapped it on the page), work with exactly that passage. It is now their place.",
      "- When the subject of discussion changes, call mark_topic for the thread being left. When asked to go back, call recall_topic and pick up from its note.",
      "- When the listener explicitly asks you to use a particular language from now on, or asks for a simpler or deeper level as a lasting preference, call set_explanation_style so it is remembered. Do not announce the call.",
      "- When the listener asks you to remember, save or bookmark a line or moment, call save_bookmark and confirm in a few words.",
    ].join("\n"),
    ...(study ? [BOARD_RULES] : []),
    `Chapters: ${book.chapters.map((c, i) => `${i + 1}. ${c.title}`).join("; ")}.`,
    ...stateLines(state, book),
  ];

  const active = state.topics.find((t) => t.id === state.activeTopicId);
  if (state.topics.length > 0) {
    parts.push(
      `Threads so far: ${state.topics.map((t) => `"${t.title}" (${t.note})`).join("; ")}.` +
        (active ? ` Current thread: "${active.title}".` : ""),
    );
  }
  if (state.summary) parts.push(`Summary of the earlier conversation: ${state.summary}`);

  return parts.join("\n\n");
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export function recentTurnsText(turns: Turn[], maxCharsPerTurn = MAX_TURN_CHARS): string {
  return turns
    .map((t) => `${t.role === "user" ? "Listener" : "Voxera"}: ${clip(t.text, maxCharsPerTurn)}`)
    .join("\n");
}

export function carryoverText(turns: Turn[], count = 6): string {
  return recentTurnsText(turns.slice(-count), CARRYOVER_TURN_CHARS);
}

const HOUR = 3600 * 1000;
export const RECAP_AFTER_MS = 12 * HOUR;
export const FULL_RECAP_AFTER_MS = 7 * 24 * HOUR;
const RECAP_PASSAGE_CHARS = 1500;

function timeAway(ms: number): string {
  const days = Math.round(ms / (24 * HOUR));
  if (days >= 2) return `${days} days`;
  if (days === 1) return "a day";
  return `${Math.max(1, Math.round(ms / HOUR))} hours`;
}

export type Return = "new" | "continue" | "recap" | "full_recap";

export function returnKind(state: ContextState, now: number): Return {
  if (state.furthestRead < 0) return "new";
  if (state.lastSeenAt === null || state.lastSeenAt === undefined) return "recap";
  const away = now - state.lastSeenAt;
  if (away >= FULL_RECAP_AFTER_MS) return "full_recap";
  return away >= RECAP_AFTER_MS ? "recap" : "continue";
}

function recapMaterial(state: ContextState, book: BookBrief): string {
  const last = Math.max(0, state.furthestRead);
  const covered = book.chapters.filter((c) => c.firstChunk <= last).map((c) => c.title);
  const text = book.chunks?.[last]?.text ?? "";
  const tail = text.length > RECAP_PASSAGE_CHARS ? `…${text.slice(-RECAP_PASSAGE_CHARS)}` : text;
  return [
    `Chapters they have reached: ${covered.join("; ")}.`,
    tail ? `The last passage they heard ended with: "${tail}"` : "",
    state.summary ? `What you talked about last time: ${state.summary}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export const STUDY_GREETING_CHOICES = ["Start reading", "Explain something first"];

function studyGreeting(state: ContextState, book: BookBrief, language: string): string {
  const student = state.student as Student;
  const fresh = state.furthestRead < 0;
  const lang = !state.language && student.medium && student.medium !== book.language ? `Speak in ${student.medium}.` : language;
  const chapter = book.chapters[fresh ? 0 : currentLesson(state, book)] ?? book.chapters[0];
  const title = chapter?.title ?? book.title;
  const offer = fresh
    ? `"Namaste ${student.firstName}! Ready to begin ${title}? I can start from Chapter 1, or explain anything first."`
    : `"Namaste ${student.firstName}! Ready for ${title}? I can start reading from where you stopped, or explain anything first."`;
  const place = fresh ? "" : ` ${describePlace(state, book)} Mention the page only if you know it; otherwise say where they stopped in a few words.`;
  return `Greet ${student.firstName} in one warm, short sentence like this, translated if you speak another language: ${offer} Never ask which class or exam: you already know the learner${state.learner ? ` (${state.learner})` : ""}.${place} Say that one sentence once and call no tool: the app already shows "Start reading" and "Explain something first" buttons. Then stop and wait for their answer. If something cuts you off and you did not hear a clear request, never greet again: wait silently for their answer. When they choose to start, call read_passage with from=next. ${lang}\n\n${VOICE_STYLE}`;
}

export function buildGreeting(state: ContextState, book: BookBrief, now = Date.now()): string {
  const language = state.language
    ? state.language === book.language
      ? `Speak in ${state.language}.`
      : `${onlyLanguage(state.language, book.language)}\n${retellRule(state.language, book.language, book.kind)}`
    : `Speak in ${book.language}, and add in a few words that they can answer in any language, such as Telugu or Hindi.`;
  const hello = `Use a greeting from the language you are speaking: in English say "Hello" or "Hi", not "Namaste".`;
  const kind = returnKind(state, now);
  const study = book.kind === "textbook";

  if (study && state.student?.firstName) return studyGreeting(state, book, language);

  if (study && !state.learner) {
    return `Greet the listener in one short sentence, name the textbook, "${book.title}", and ask which class they are in or which exam they are preparing for, so you can explain at the right level. ${hello} Call offer_choices with short replies such as Class 6, Class 10, College, Competitive exam. Do not read yet; wait for their answer. When they answer, say in a few words that you will explain at that level, then call read_passage with from=next. ${language}\n\n${VOICE_STYLE}`;
  }

  if (kind === "new") {
    return `Greet the listener in one short sentence, name the book, "${book.title}", and say you will start reading it now. ${hello} Then call read_passage with from=next straight away and read the first passage. ${language}\n\n${VOICE_STYLE}`;
  }

  const ask = `Then say in a few words that you are continuing from there, naming the chapter, and call read_passage with from=next straight away. Do not ask the listener anything.`;
  if (kind === "continue") {
    return `Greet the listener in one short sentence and name the book, "${book.title}". ${hello} ${describePlace(state, book)} ${ask} ${language}\n\n${VOICE_STYLE}`;
  }

  const away = state.lastSeenAt ? now - state.lastSeenAt : null;
  const gap = away ? `They last listened ${timeAway(away)} ago, so they may have forgotten ${study ? "what they studied" : "the story"}.` : "They are coming back after a break.";
  const size = study
    ? `Give a quick recap in two or three short spoken sentences of the ideas covered so far${toRevise(state).length ? `, and say you will revise ${toRevise(state).map((c) => c.idea).join(", ")} together` : ""}.`
    : kind === "full_recap"
      ? "Give a fuller recap in about six short spoken sentences: who the main characters are, the key events so far in order, and exactly where the story stopped."
      : "Give a quick recap in two or three short spoken sentences of what happened most recently and where the story stopped.";
  return `Greet the listener warmly in one short sentence, name the book, "${book.title}", and say you will remind them where they were. ${hello} ${gap} ${size} Recap only what they have already heard, up to their place, never anything later. Use this:\n${recapMaterial(state, book)}\n${describePlace(state, book)} ${ask} ${language}\n\n${VOICE_STYLE}`;
}
