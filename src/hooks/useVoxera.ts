"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { alignWords, bookWords, spokenWords, wordAt, type BookWord, type TimedPiece } from "@/lib/book/align";
import { sentenceSpans, sentenceStartAtOrBefore, spanAt, type Span } from "@/lib/book/sentences";
import { getPlaybackSpeed } from "@/lib/voice/pcm";
import { joinAudio, loadRecording, recordingKey, saveRecording, type Recording } from "@/lib/voice/recordings";
import { VERSE_NOTE, type ToolOutcome } from "@/lib/book/tools";
import type { Book, Passage } from "@/lib/book/types";
import type { TranscriptOptions } from "@/lib/voice/types";
import {
  addBookmark,
  addTurn,
  applyCompaction,
  applyHeardLanguage,
  buildGreeting,
  buildInstructions,
  buildStateNote,
  carryoverText,
  describePosition,
  initialContext,
  jumpTo,
  markTopic,
  needsCompaction,
  pinLanguage,
  recallTopic,
  recentTurnsText,
  recordCheck,
  removeBookmark,
  retellRule,
  setFinishedChapter,
  setLearner,
  setStudent,
  setStyle,
  turnsToCompact,
  type AnswerLength,
  type Bookmark,
  type CheckResult,
  type ContextState,
  type Level,
  type Pace,
  addDoubt,
  advanceDrill,
  currentLesson,
  isDrillActive,
  markDrill,
  type DrillKind,
  endDrill,
  dropDrill,
  resumeDrill,
  startDrill,
  type Drill,
  type DrillItem,
  STUDY_GREETING_CHOICES,
  spokenLanguage,
} from "@/lib/context/manager";
import { advanceChapter, finishByReading } from "@/lib/context/progress";
import { asksToStart, isGoOn, isNoise, isResetRequest, isStopRequest } from "@/lib/context/commands";
import { nextStartsChapter } from "@/lib/context/reading";
import { findLanguage, isMixed } from "@/lib/languages";
import { scoped } from "@/lib/profile";
import { saveNote } from "@/lib/notes/store";
import { useSession } from "@/lib/auth-client";
import { parseNoteCommand, type VoiceNote } from "@/lib/notes/voice";
import { isLocalTool, isServerTool, SILENT_TOOLS, TOOL_DEFINITIONS } from "@/lib/realtime/tools";
import { alreadyChecked, armedNotes, buildDrill, isQuestion, lessonQuizNote, detectLearner, drillRequests, drillStartNote, drillStep, finishedChapter, gradeKey, ideaOf, isDoubt, isDrillStop, isSkip, optionResult, verdictNote } from "@/lib/study";
import { loadLearner, saveLearner } from "@/lib/learner";
import { chapterNumber, drillFromAttempt, resumeNote, testDoubtNote, type AttemptRow } from "@/lib/learn/attempt";
import { answerDoubt, createDoubt } from "@/lib/learn/records";
import { createAttemptTracker } from "@/lib/learn/tracker";
import { boardReducer, initialBoardState, type BoardAction } from "@/lib/board/state";
import type { Board } from "@/lib/board/types";
import { findNcertBook } from "@/lib/ncert/catalog";
import { askExplain, cachedPlan } from "@/lib/teach/explainClient";
import { TEACH_SUBJECTS } from "@/lib/teach/types";
import type { AppActionHandler } from "@/lib/realtime/appAction";
import { toAppAction } from "@/lib/context/commands";
import { parseBoardCommand } from "@/lib/teach/voice";
import { matchPlanUnit, withAnswerPoints, boardLineNote, boardToolResult, captionBoard, normaliseBoard, pageBoard, planBoard, revealDelayMs, revealedBy, SHOW_NOTE, tryBoardAnswer, type BoardVoiceCommand } from "@/lib/teach/whiteboard";
import {
  createTransport,
  type Provider,
  type SessionGrant,
  type ToolCall,
  type VoiceHandlers,
  type VoiceTransport,
} from "@/lib/voice";

export type Status = "idle" | "connecting" | "listening" | "thinking" | "speaking";

export interface Entry {
  id: string;
  role: "user" | "assistant";
  text: string;
  final: boolean;
  passages?: Passage[];
  searched?: boolean;
}

interface Evidence {
  passages: Passage[];
  searched: boolean;
}

interface NarrationTarget {
  chunk: number;
  start: number;
  savable?: boolean;
}

interface StartOptions {
  startMuted?: boolean;
  resume?: boolean;
  text?: string;
  shown?: string;
  detect?: boolean;
  greet?: boolean;
  note?: string;
  narration?: NarrationTarget;
}

interface Narration {
  id: number;
  fromRecording: boolean;
  chunk: number;
  start: number;
  end: number;
  base: number;
  turnDone: boolean;
  savable: boolean;
  shown: number;
  spans: Span[];
  words: BookWord[];
}

export interface SpokenSentence {
  chunk: number;
  start: number;
  end: number;
  word: { start: number; end: number } | null;
}

// Estimated speaking rate, not a measurement: used only until real audio duration is known.
const CHARS_PER_SECOND = 15;
const TICK_MS = 80;
const MAX_PIECES = 600;
const MIN_ALIGNED_SHARE = 0.35;
const GRANT_FRESH_MS = 60000;
const VOICE_LIMIT_MESSAGE = "You've used today's voice time. Typing, Explain, quizzes and notes still work.";
const COMPLETE_SHARE = 0.9;
const LAST_WORD_TAIL = 1.2;
const MIN_RECORDING_SECONDS = 2;
// Gemini requests the next passage at the start of its turn, before any audio of the current one
// arrives; without a minimum share the highlight jumped to the queued passage immediately.
const MIN_SHARE = 0.7;
const SLOW_REPLY_MS = 15000;
const PLAYBACK_WAIT_MS = 180000;
const SLEEP_SETTLE_MS = 2500;

const estimatedSeconds = (chars: number) => chars / (CHARS_PER_SECOND * getPlaybackSpeed());

const HEARD_NOTE_CHARS = 300;
const OVERTAKEN_NOTE = "Not used: the listener interrupted before this arrived. Deal with what they say next.";
const SLEEP_NOTE =
  "Not read: the listener's sleep timer has ended. Say good night in one short, gentle sentence in their language and stop. Do not ask a question and do not call any tool.";
const ASKED_NOTE =
  "Not read yet: the listener said something. If it was a command (repeat, a question or exercise, an equation, a page, slower, show something), do exactly that and then wait silently for them; do not call read_passage. If it was a doubt about the lesson, answer it fully, then say in a few words that you will carry on and call read_passage with from=next again.";
const HALTED_NOTE = "The listener asked you to stop. Say nothing more and wait silently until they speak.";
const CHECK_IN_NOTE =
  "Skipped: a passage is already playing. Do not repeat anything. When your explanation of it ends, call read_passage with from=next.";
const GUIDED_NOTE =
  "Not read: guided mode is on. Finish telling the passage you have, then check in with one short question in the listener's language, call offer_choices, and wait for their answer.";
const CHAPTER_END_NOTE =
  "Not read: the chapter has ended. Say in one short sentence that this chapter is finished, without asking anything, and wait silently until the listener speaks.";

interface PendingAnswer {
  item: DrillItem;
  index: number;
  answer: string;
  asked: string;
}

const drillLabel = (drill: Drill) =>
  drill.kind === "revise" ? "Help me revise my weak topics" : drill.kind === "test" ? "Give me a chapter test" : `${drill.title ?? "Quiz me"}`;

const sessionKey = (language: string | null) => `${findLanguage(language)?.code ?? "en"}${isMixed(language) ? "+mixed" : ""}`;

const OUTSIDE_UNIT_NOTE =
  "This is not in the textbook. Still help the learner: explain it yourself in two or three simple sentences with one everyday example, and say in a few words that it goes beyond this lesson.";

const DRILL_RUNNING_NOTE =
  "Not read: a quiz is running. Follow the app's note on the listener's answer and do not read until the quiz is finished.";

const studyCheckNote = (idea: string) =>
  `Not read: the lesson "${idea}" has ended. Before going on, ask the learner in one short, friendly question to explain the main idea of this lesson in their own words. First call show_on_board with the title \"Quick check\" and one label line holding the question, so they can see it is a quiz question; do not answer it yourself, and wait for their answer. When they answer, tell them kindly what was right, add anything important they missed, then ask whether to go on.`;

const RESUMED_NOTE =
  "[App note: the connection was renewed while you were reading, and the listener heard up to their saved place. Carry on reading now with read_passage from=next. Do not apologise or mention the connection.]";
const replayNote = (passage: number, chapter: string) =>
  `[App note: the listener tapped passage ${passage} (${chapter}) on the page, and the app is now playing your earlier recording of it; it is their place. Say nothing, and do not read, retell or summarise it. Call read_passage with from=next right away: the app holds the next passage until the recording ends.]`;

const SUMMARY_PROMPT =
  "Write a compact summary, under 150 words, of the conversation below about a book: what was asked, what was explained, and any open question. Fold in the existing summary. Output only the summary.";

const storageKey = (bookId: string) => scoped(`voxera:context:${bookId}`);

function loadContext(bookId: string): ContextState {
  try {
    const raw = localStorage.getItem(storageKey(bookId));
    if (raw) {
      const saved = JSON.parse(raw) as Partial<ContextState>;
      const state = { ...initialContext(), ...saved, learner: saved.learner ?? loadLearner(), guided: saved.guidedChosen === true && saved.guided === true };
      // A quiz left open in an earlier visit came back with its answers stuck on "Checking your answer…".
      return endDrill(state);
    }
  } catch {}
  return { ...initialContext(), learner: loadLearner() };
}

export interface BoardFrom {
  chunk: number;
  page?: number;
}

export interface DoubtReply {
  question: string;
  mode: "lesson" | "test";
  status: "loading" | "done" | "busy" | "error";
  text: string;
  onBoard?: boolean;
}

const lessonOfChunk = (book: Book, chunk: number) => {
  const at = book.chapters.findIndex((c) => chunk >= c.firstChunk && chunk <= c.lastChunk);
  return at < 0 ? undefined : at;
};
const boardMetaOf = (book: Book, state: ContextState) => ({ bookId: book.id, chapter: chapterNumber(book, currentLesson(state, book)) });

export function useVoxera(book: Book, provider: Provider, preferredLanguage: string | null = null) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const account = useSession().data?.user as { name?: string; grade?: number | null; medium?: string; role?: string } | undefined;
  const [muted, setMuted] = useState(false);
  const [ctx, setCtx] = useState<ContextState>(() => {
    const saved = loadContext(book.id);
    return preferredLanguage ? pinLanguage(saved, preferredLanguage) : saved;
  });
  const [entries, setEntries] = useState<Entry[]>(() => ctx.turns.map((t) => ({ ...t, final: true })));
  const [cited, setCited] = useState<number[]>([]);
  const [focus, setFocus] = useState<{ chunk: number; n: number; user: boolean } | null>(null);
  const [narrating, setNarrating] = useState(false);
  const [choices, setChoices] = useState<string[]>([]);
  const [speaking, setSpeaking] = useState<SpokenSentence | null>(null);
  const [narrationRun, setNarrationRun] = useState(0);

  const ctxRef = useRef(ctx);
  const bookRef = useRef(book);
  const providerRef = useRef(provider);
  const transportRef = useRef<VoiceTransport | null>(null);
  const micRef = useRef<MediaStream | null>(null);
  const buffers = useRef(new Map<string, string>());
  const pendingEvidence = useRef<Evidence | null>(null);
  const evidenceByItem = useRef(new Map<string, Evidence>());
  const starting = useRef(false);
  const generation = useRef(0);
  const carryover = useRef("");
  const compacting = useRef<string[] | null>(null);
  const lastInstructions = useRef("");
  const narrationsRef = useRef<Narration[]>([]);
  const speakingRef = useRef<SpokenSentence | null>(null);
  const sessionLanguage = useRef("en");
  const piecesRef = useRef<TimedPiece[]>([]);
  const grantRef = useRef<{ grant: SessionGrant; at: number } | null>(null);
  const recordedRef = useRef(new Map<number, { pcm: Int16Array; rate: number; at: number }[]>());
  const narrationIds = useRef(0);
  const sessionVoice = useRef("");
  const readsSinceListener = useRef(0);
  const awaitingGoOn = useRef(false);
  const sleepingRef = useRef(false);
  const [sleepFired, setSleepFired] = useState(false);
  const sleepRef = useRef<{ until: number | null; chapter: boolean }>({ until: null, chapter: false });
  const [sleep, setSleepState] = useState<{ until: number | null; chapter: boolean }>({ until: null, chapter: false });
  const interrupts = useRef(0);
  const gateSpeech = useRef(0);
  const closeGate = useCallback((closed: boolean) => {
    awaitingGoOn.current = closed;
    gateSpeech.current = interrupts.current;
  }, []);
  const halted = useRef(false);
  const checkAsked = useRef(new Set<number>());
  const pendingCheck = useRef<number | null>(null);
  const checkAnswer = useRef<{ chapter: number; answer: string } | null>(null);
  const drillAnswers = useRef<PendingAnswer[]>([]);
  const awaitingGrade = useRef(new Map<string, PendingAnswer>());
  const answerOpen = useRef<PendingAnswer | null>(null);
  const sendTextRef = useRef<(raw: string, opts?: { shown?: string }) => void>(() => {});
  const teachListener = useRef<((heard: string) => boolean) | null>(null);
  const viewListener = useRef<((heard: string) => boolean) | null>(null);
  const pageListener = useRef<((page: number) => number) | null>(null);
  const actionListener = useRef<AppActionHandler | null>(null);
  const readInFlight = useRef(-1);
  const sleepLine = useRef<{ chunk: number; start: number } | null>(null);
  const sleepNow = useRef<() => void>(() => {});

  useEffect(() => {
    bookRef.current = book;
    providerRef.current = provider;
  }, [book, provider]);

  const updateCtx = useCallback((fn: (s: ContextState) => ContextState) => {
    const next = fn(ctxRef.current);
    if (next === ctxRef.current) return;
    ctxRef.current = next;
    setCtx(next);
    try {
      localStorage.setItem(storageKey(bookRef.current.id), JSON.stringify(next));
    } catch {}
  }, []);

  const drillFor = useCallback(
    (kind: DrillKind, chapter: number, items?: DrillItem[]): Drill | null => buildDrill(kind, ctxRef.current, bookRef.current, chapter, items),
    [],
  );

  const tracker = useMemo(() => createAttemptTracker(book.id, book), [book]);
  useEffect(() => {
    if (book.ncert) tracker.sync(ctx.drill);
  }, [ctx.drill, tracker, book.ncert]);

  const studentName = account?.role === "teacher" ? undefined : account?.name;
  const studentGrade = account?.grade;
  const studentMedium = account?.medium;
  useEffect(() => {
    if (studentName) updateCtx((s) => setStudent(s, { name: studentName, grade: studentGrade, medium: studentMedium }));
  }, [studentName, studentGrade, studentMedium, updateCtx]);

  const pendingDoubt = useRef<Promise<string | null> | null>(null);
  const noteDoubt = useCallback(
    (text: string, chapter: number, source: "lesson" | "test") => {
      updateCtx((s) => addDoubt(s, text, chapter, Date.now()));
      const b = bookRef.current;
      if (b.ncert) pendingDoubt.current = createDoubt({ bookId: b.id, chapter: chapterNumber(b, chapter), source, question: text.trim().replace(/\s+/g, " ") });
    },
    [updateCtx],
  );

  const [board, dispatchBoard] = useReducer(boardReducer, initialBoardState);
  const boardRef = useRef(board);
  const boardCaption = useRef(new Map<string, string>());
  const boardTurn = useRef(false);
  const boardHeld = useRef(false);
  const boardSeen = useRef(new Set<string>());
  const narratingRef = useRef(false);
  const [doubtReply, setDoubtReply] = useState<DoubtReply | null>(null);
  const lastDoubt = useRef<{ question: string; mode: "lesson" | "test"; doubt: Promise<string | null> | null; context?: string; viewing?: number } | null>(null);

  useEffect(() => {
    narratingRef.current = narrating;
  }, [narrating]);

  const boardDo = useCallback((action: BoardAction) => {
    boardRef.current = boardReducer(boardRef.current, action);
    dispatchBoard(action);
  }, []);

  const [boardFrom, setBoardFrom] = useState<BoardFrom | null>(null);
  const openBoard = useCallback(
    (next: Board, reveal = 0, from: BoardFrom | null = null) => {
      setBoardFrom(from);
      boardCaption.current = new Map();
      boardSeen.current.add(next.id);
      boardDo({ type: "open", board: next });
      if (reveal) boardDo({ type: "reveal", n: reveal });
    },
    [boardDo],
  );

  const followBoard = useCallback(
    (id: string, text: string, final: boolean) => {
      const state = boardRef.current;
      const b = bookRef.current;
      const explainId = `explain-${id}`;
      const free = !state.open || !state.board || state.board.source === "tutor";
      if (free && b.kind === "textbook" && !boardHeld.current && !boardTurn.current && !narratingRef.current && !isDrillActive(ctxRef.current.drill)) {
        const mine = state.board?.id === explainId;
        const next = captionBoard(text, { ...boardMetaOf(b, ctxRef.current), id: explainId });
        if (next && (next.lines.length >= 2 || (final && mine)) && (!mine || next.lines.length !== state.board?.lines.length)) {
          boardCaption.current = new Map();
          if (!mine) setBoardFrom(null);
          boardDo({ type: "open", board: next });
          boardDo({ type: "speaking", i: next.lines.length - 1 });
          return;
        }
      }
      if (!state.open || !state.board || state.board.id.startsWith("explain-") || state.shown >= state.board.lines.length) return;
      boardCaption.current.set(id, text);
      const n = revealedBy([...boardCaption.current.values()].join(" "), state.board.lines, state.shown);
      if (n > state.shown) boardDo({ type: "speaking", i: n - 1 });
    },
    [boardDo],
  );

  const boardVoice = useCallback(
    (cmd: BoardVoiceCommand, label?: string) => {
      const state = boardRef.current;
      const b = state.board;
      if (!b || (cmd === "next" && state.shown >= b.lines.length)) return;
      const at = cmd === "next" ? state.shown : (state.speaking ?? state.shown - 1);
      if (cmd === "next") boardDo({ type: "next" });
      if (cmd === "repeat") boardDo({ type: "repeat" });
      const transport = transportRef.current;
      if (!transport) return;
      transport.armNotes([{ text: boardLineNote(b.lines[at], cmd, b.tryIt) }]);
      if (label) sendTextRef.current(label);
    },
    [boardDo],
  );

  const boardCommand = useCallback(
    (heard: string): boolean => {
      const cmd = parseBoardCommand(heard);
      const state = boardRef.current;
      if (!cmd || boardHeld.current) return false;
      if (cmd === "show") {
        if (state.board && !state.open) openBoard(state.board, state.board.lines.length);
        else transportRef.current?.armNotes([{ text: SHOW_NOTE }]);
        return true;
      }
      if (!state.open || !state.board) return false;
      if (cmd === "next" && state.shown >= state.board.lines.length) return false;
      boardVoice(cmd);
      return true;
    },
    [boardVoice, openBoard],
  );

  const explainTyped = useCallback(
    async (text: string, mode: "lesson" | "test" = "lesson", retry = false, passageContext?: string, viewing?: number) => {
      const clean = text.trim().replace(/\s+/g, " ").slice(0, 1000);
      if (!clean) return;
      const b = bookRef.current;
      const state = ctxRef.current;
      const drill = state.drill;
      const inTest = mode === "test" && isDrillActive(drill);
      const chapterIndex = inTest ? (drill.items[drill.next]?.chapter ?? currentLesson(state, b)) : (viewing ?? currentLesson(state, b));
      if (!retry) {
        if (mode === "lesson") noteDoubt(clean, chapterIndex, "lesson");
        lastDoubt.current = { question: clean, mode, doubt: pendingDoubt.current, context: passageContext, viewing };
        pendingDoubt.current = null;
        setEntries((list) => [...list, { id: `local_${crypto.randomUUID()}`, role: "user", text: clean, final: true }]);
      }
      const doubt = lastDoubt.current?.question === clean ? lastDoubt.current.doubt : null;
      const passage = b.chunks[speakingRef.current?.chunk ?? state.position]?.text;
      const context = inTest ? `Test question: ${drill.items[drill.next]?.q ?? ""}` : (passageContext ?? passage)?.slice(0, 1500);
      setDoubtReply({ question: clean, mode, status: "loading", text: "" });
      const out = await askExplain({ bookId: b.id, chapter: chapterNumber(b, chapterIndex), question: clean, context, language: state.language ?? undefined });
      if ("error" in out) {
        setDoubtReply({ question: clean, mode, status: "error", text: out.error });
        return;
      }
      const onBoard = Boolean(out.board && !boardHeld.current);
      setDoubtReply({ question: clean, mode, status: out.fallback ? "busy" : "done", text: out.answer, onBoard });
      if (out.fallback && !out.board) return;
      setEntries((list) => [...list, { id: `local_${crypto.randomUUID()}`, role: "assistant", text: out.answer, final: true }]);
      if (out.board && onBoard) openBoard(out.fallback ? out.board : withAnswerPoints(out.board, out.answer), 1);
      if (doubt && !out.fallback) {
        void answerDoubt(doubt, out.answer);
        if (lastDoubt.current?.doubt === doubt) lastDoubt.current.doubt = null;
      }
    },
    [noteDoubt, openBoard],
  );

  const readingChunk = narrating ? (speaking?.chunk ?? null) : null;
  useEffect(() => {
    const b = bookRef.current;
    if (readingChunk === null || boardHeld.current || b.kind !== "textbook") return;
    const text = b.chunks[readingChunk]?.text ?? "";
    const meta = boardMetaOf(b, ctxRef.current);
    const code = b.ncert?.code;
    const teachable = Boolean(code && TEACH_SUBJECTS.includes(findNcertBook(code)?.subject ?? ""));
    let live = true;
    void (async () => {
      const plan = teachable && /Example\s+\d|→|⟶/.test(text) ? await cachedPlan(code!, meta.chapter) : null;
      const fromPlan = plan ? planBoard(plan, text, meta) : null;
      const next = fromPlan || pageBoard(text, { ...meta, id: `page-${readingChunk}` });
      const page = fromPlan && plan ? plan.units[matchPlanUnit(plan, text)]?.page : undefined;
      if (!live || !next || boardHeld.current || boardSeen.current.has(next.id)) return;
      const cur = boardRef.current;
      if (cur.open && cur.board && cur.board.source !== "page" && cur.board.source !== "plan") return;
      openBoard(next, 0, { chunk: readingChunk, ...(page ? { page } : {}) });
    })();
    return () => {
      live = false;
    };
  }, [readingChunk, openBoard]);

  useEffect(() => {
    const b = board.board;
    if (!board.open || !b || b.source !== "tutor" || b.id.startsWith("explain-") || board.shown >= b.lines.length || status === "idle") return;
    const wait = board.shown === 0 ? 1200 : revealDelayMs(b.lines[board.shown - 1].say) + 1000;
    const timer = setTimeout(() => boardDo({ type: "speaking", i: boardRef.current.shown }), wait);
    return () => clearTimeout(timer);
  }, [board, status, boardDo]);

  useEffect(() => {
    const cur = boardRef.current;
    if (narrating && cur.open && cur.board && (cur.board.source === "tutor" || cur.board.source === "doubt")) boardDo({ type: "close" });
  }, [narrating, boardDo]);

  const [boardPaused, setBoardPaused] = useState(false);
  useEffect(() => {
    const b = board.board;
    if (!board.open || !b || b.source !== "doubt" || status !== "idle" || board.shown >= b.lines.length) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const now = setTimeout(() => boardDo({ type: "reveal", n: b.lines.length }), 0);
      return () => clearTimeout(now);
    }
    if (boardPaused) return;
    const timer = setTimeout(() => boardDo({ type: "next" }), 2500);
    return () => clearTimeout(timer);
  }, [board, status, boardPaused, boardDo]);

  const boardHold = useCallback(
    (hold: boolean) => {
      boardHeld.current = hold;
      if (hold && boardRef.current.open) boardDo({ type: "close" });
    },
    [boardDo],
  );

  const settle = useCallback(
    (pending: PendingAnswer, result: CheckResult) => {
      const chapter = bookRef.current.chapters[pending.item.chapter];
      if (!chapter) return;
      updateCtx((s) => {
        const marked = s.drill?.items[pending.index] === pending.item || gradeKey(s.drill?.items[pending.index] ?? pending.item) === gradeKey(pending.item) ? markDrill(s, pending.index, result) : s;
        return recordCheck(marked, pending.item.idea, result, Date.now(), chapter.lastChunk);
      });
    },
    [updateCtx],
  );

  const hearStudy = useCallback(
    (text: string): string | null => {
      if (bookRef.current.kind !== "textbook") return null;
      const learner = ctxRef.current.learner ? null : detectLearner(text);
      if (learner) {
        updateCtx((s) => setLearner(s, learner));
        saveLearner(learner);
      }
      const drill = ctxRef.current.drill;
      if (isDrillActive(drill)) {
        if (isDrillStop(text)) {
          updateCtx((s) => endDrill(s));
          return null;
        }
        if (isQuestion(text)) {
          noteDoubt(text, currentLesson(ctxRef.current, bookRef.current), "test");
          return null;
        }
        const open = answerOpen.current;
        if (open) {
          // whisper split one answer across a pause; the server merged both pieces into one turn.
          open.answer = `${open.answer} ${text}`.trim();
          return null;
        }
        const item = drill.items[drill.next];
        const asked = [...ctxRef.current.turns].reverse().find((t) => t.role === "assistant")?.text ?? "";
        const pending = { item, index: drill.next, answer: text, asked };
        if (transportRef.current?.gradesAnswers === false) drillAnswers.current.push(pending);
        else awaitingGrade.current.set(gradeKey(item), pending);
        answerOpen.current = pending;
        updateCtx((s) => advanceDrill(s, text));
        return null;
      }
      const lesson = currentLesson(ctxRef.current, bookRef.current);
      const next = drillRequests(text)
        .map((kind) => drillFor(kind, lesson))
        .find((d): d is Drill => d !== null);
      if (next) {
        pendingCheck.current = null;
        updateCtx((s) => startDrill(s, next));
        return null;
      }
      if (isDoubt(text)) noteDoubt(text, lesson, "lesson");
      const chapter = pendingCheck.current;
      if (chapter === null) return null;
      pendingCheck.current = null;
      if (!isSkip(text)) checkAnswer.current = { chapter, answer: text };
      return null;
    },
    [drillFor, noteDoubt, updateCtx],
  );

  const judge = useCallback(
    (body: Record<string, unknown>, onResult: (result: CheckResult, idea: string) => void, skippedIsMiss = false, onFail?: () => void) => {
      const book = bookRef.current;
      void fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookId: book.id, learner: ctxRef.current.learner, ...body }),
      })
        .then((res) => (res.ok ? (res.json() as Promise<{ idea: string; result: string }>) : null))
        .then((data) => {
          if (bookRef.current.id !== book.id) return;
          if (data?.result === "understood" || data?.result === "partly" || data?.result === "revise") onResult(data.result, data.idea);
          else if (data?.result === "skipped" && skippedIsMiss) onResult("revise", data.idea);
          else onFail?.();
        })
        .catch(() => {
          if (bookRef.current.id === book.id) onFail?.();
        });
    },
    [],
  );

  const judgeAnswer = useCallback(() => {
    const book = bookRef.current;
    for (const pending of drillAnswers.current.splice(0)) {
      const { item, answer, asked } = pending;
      judge({ chapter: item.chapter, answer, question: item.q ?? (asked || item.idea), expected: item.a }, (result) => settle(pending, result), true);
    }
    const pending = checkAnswer.current;
    if (!pending) return;
    checkAnswer.current = null;
    const chapter = book.chapters[pending.chapter];
    if (!chapter) return;
    judge({ chapter: pending.chapter, answer: pending.answer }, (result, idea) =>
      updateCtx((s) => recordCheck(s, idea, result, Date.now(), chapter.lastChunk)),
    );
  }, [judge, settle, updateCtx]);

  const beginDrill = useCallback(
    (kind: DrillKind, chapter: number, items?: DrillItem[]) => {
      const drill = drillFor(kind, chapter, items);
      if (!drill) return false;
      pendingCheck.current = null;
      updateCtx((s) => startDrill(s, drill));
      const label = drillLabel(drill);
      const start = drillStartNote(drill);
      const transport = transportRef.current;
      if (transport) {
        transport.armNotes([{ text: start }]);
        sendTextRef.current(label);
      }
      return true;
    },
    [drillFor, updateCtx],
  );

  const markSelf = useCallback(
    (knew: boolean) => {
      const drill = ctxRef.current.drill;
      if (!isDrillActive(drill)) return;
      const index = drill.next;
      const item = drill.items[index];
      const result: CheckResult = knew ? "understood" : "revise";
      const chapter = bookRef.current.chapters[item.chapter];
      updateCtx((s) => {
        const marked = markDrill(advanceDrill(s, knew ? "I knew it" : "Not yet"), index, result);
        return chapter ? recordCheck(marked, item.idea, result, Date.now(), chapter.lastChunk) : marked;
      });
      const transport = transportRef.current;
      if (transport) {
        transport.armNotes([{ text: `${verdictNote(result, item.a)} ${drillStep({ ...drill, next: index })}` }]);
        sendTextRef.current(knew ? "I knew this one" : "I did not know this one");
      }
    },
    [updateCtx],
  );

  const answerText = useCallback(
    (text: string) => {
      const drill = ctxRef.current.drill;
      if (!isDrillActive(drill)) return;
      const index = drill.next;
      const item = drill.items[index];
      const answer = text.trim().slice(0, 1000);
      if (!answer || item.options) return;
      const pending: PendingAnswer = { item, index, answer, asked: item.q ?? item.idea };
      updateCtx((s) => advanceDrill(s, answer));
      judge(
        { chapter: item.chapter, answer, question: item.q ?? item.idea, expected: item.a },
        (result) => settle(pending, result),
        true,
        () => {
          settle(pending, "revise");
          setNotice("Could not check one answer, so it is marked to revise. Your answer is saved.");
        },
      );
    },
    [judge, settle, updateCtx],
  );

  const answerOption = useCallback(
    (picked: number) => {
      const drill = ctxRef.current.drill;
      if (!isDrillActive(drill)) return;
      const index = drill.next;
      const item = drill.items[index];
      const choice = item.options?.[picked];
      if (choice === undefined) return;
      const result = optionResult(item, picked);
      const chapter = bookRef.current.chapters[item.chapter];
      updateCtx((s) => {
        const marked = markDrill(advanceDrill(s, choice), index, result);
        return chapter ? recordCheck(marked, item.idea, result, Date.now(), chapter.lastChunk) : marked;
      });
      const step = drillStep({ ...drill, next: index });
      const transport = transportRef.current;
      const label = `My answer: ${choice}`;
      if (transport) {
        transport.armNotes([{ text: `${verdictNote(result, item.a)} ${step}` }]);
        sendTextRef.current(label);
      }
    },
    [updateCtx],
  );

  const focusOn = useCallback((chunk: number, user = false) => {
    setFocus((f) => ({ chunk, n: (f?.n ?? 0) + 1, user }));
  }, []);

  const withCarryover = useCallback(
    (base: string) =>
      carryover.current
        ? `${base}\n\nThe most recent exchanges from the previous session:\n${carryover.current}`
        : base,
    [],
  );

  const endNarration = useCallback(() => {
    narrationsRef.current = [];
    recordedRef.current.clear();
    speakingRef.current = null;
    setSpeaking(null);
  }, []);

  const markTurnDone = useCallback(() => {
    narrationsRef.current = narrationsRef.current.map((n) => ({ ...n, turnDone: true }));
  }, []);

  const recordingKeyFor = useCallback(
    (chunk: number, language: string) =>
      recordingKey({
        bookId: bookRef.current.id,
        engine: providerRef.current,
        voice: sessionVoice.current,
        language,
        chunk,
      }),
    [],
  );

  const saveNarration = useCallback(
    (n: Narration, end: number) => {
      const chunks = recordedRef.current.get(n.id) ?? [];
      recordedRef.current.delete(n.id);
      if (!n.savable || n.start !== 0 || chunks.length === 0 || bookRef.current.kind === "textbook") return;
      const pieces = piecesRef.current.filter((p) => p.at >= n.base - 0.15 && p.at < end);
      const said = spokenWords(pieces, CHARS_PER_SECOND);
      const mapped = alignWords(said, n.words);
      const aligned = said.length >= 6 && mapped.length / said.length >= MIN_ALIGNED_SHARE;
      let cut = end;
      // Unaligned retellings also captured the commentary and check-in question, so every replay repeated them.
      if (!aligned) return;
      const last = mapped[mapped.length - 1];
      if (last.word < n.words.length * COMPLETE_SHARE) return;
      cut = Math.min(end, last.time + LAST_WORD_TAIL);
      const language = bookRef.current.language;
      const startAt = chunks[0].at;
      const joined = joinAudio(chunks.filter((c) => c.at < cut));
      if (!joined) return;
      const samples = Math.min(joined.pcm.length, Math.round((cut - startAt) * joined.rate));
      if (samples < joined.rate * MIN_RECORDING_SECONDS) return;
      void saveRecording({
        key: recordingKeyFor(n.chunk, language),
        pcm: joined.pcm.slice(0, samples),
        rate: joined.rate,
        pieces: pieces.filter((p) => p.at < cut).map((p) => ({ offset: Math.max(0, p.at - startAt), text: p.text })),
        duration: samples / joined.rate,
        savedAt: Date.now(),
      });
    },
    [recordingKeyFor],
  );

  const beginNarration = useCallback(
    (target: NarrationTarget, fromRecording = false, savable = true) => {
      const text = bookRef.current.chunks[target.chunk]?.text;
      if (!text) return;
      const id = ++narrationIds.current;
      recordedRef.current.set(id, []);
      const clock = transportRef.current?.audioClock() ?? { scheduled: 0, played: 0 };
      const list = narrationsRef.current;
      // Once the earlier passage has played out, its estimated share only delays this highlight
      // (27 s late in a sim whose voice ran faster than CHARS_PER_SECOND).
      if (list.length > 0 && clock.scheduled > list[list.length - 1].base + 0.5 && clock.played >= clock.scheduled - 0.2) {
        list.forEach((n, i) => saveNarration(n, list[i + 1]?.base ?? clock.scheduled));
        list.length = 0;
      }
      const prev = list.at(-1);
      const prevShare = prev ? MIN_SHARE * estimatedSeconds(prev.end - prev.start) : 0;
      list.push({
        id,
        fromRecording,
        chunk: target.chunk,
        start: target.start,
        end: text.length,
        base: prev ? Math.max(clock.scheduled, prev.base + prevShare) : clock.scheduled,
        turnDone: fromRecording,
        savable: savable && !fromRecording,
        shown: target.start,
        spans: sentenceSpans(text).filter((s) => s.end > target.start),
        words: bookWords(text, target.start),
      });
      setNarrationRun((n) => n + 1);
    },
    [saveNarration],
  );

  const activeNarration = useCallback(
    (played: number) => {
      const list = narrationsRef.current;
      let index = -1;
      for (let i = 0; i < list.length; i++) if (list[i].base <= played + 0.05) index = i;
      for (let i = 0; i < index; i++) saveNarration(list[i], list[i + 1].base);
      if (index > 0) list.splice(0, index);
      return index >= 0 ? list[0] : null;
    },
    [saveNarration],
  );

  const replayRecording = useCallback(
    (chunk: number, recording: Recording) => {
      const transport = transportRef.current;
      if (!transport) return false;
      beginNarration({ chunk, start: 0 }, true);
      const at = transport.playRecording(recording.pcm, recording.rate);
      if (at === null) return false;
      for (const p of recording.pieces) piecesRef.current.push({ at: at + p.offset, text: p.text });
      return true;
    },
    [beginNarration],
  );

  const recordingLanguage = () => ctxRef.current.language ?? bookRef.current.language;

  const noteInterruption = useCallback(
    (force: boolean) => {
      if (force) interrupts.current += 1;
      const transport = transportRef.current;
      if (narrationsRef.current.length === 0) return;
      const clock = transport?.audioClock() ?? { scheduled: 0, played: 0 };
      const n = activeNarration(clock.played) ?? narrationsRef.current[0];
      const last = narrationsRef.current[narrationsRef.current.length - 1];
      if (!force && clock.played < n.base + 0.05) return;
      if (!force && n === last && n.turnDone && clock.played >= clock.scheduled - 0.1) return;
      const at = speakingRef.current?.chunk === n.chunk ? speakingRef.current.start : n.start;
      updateCtx((s) => (s.lastBlockSize > 0 ? { ...s, position: n.chunk, resumeOffset: at } : s));
      endNarration();
    },
    [activeNarration, endNarration, updateCtx],
  );

  const interrupt = useCallback(() => {
    halted.current = true;
    noteInterruption(true);
    transportRef.current?.interrupt();
    setStatus("listening");
  }, [noteInterruption]);

  const armDrillNote = useCallback((note: string, label: string, shown?: string) => {
    const transport = transportRef.current;
    if (transport) {
      transport.armNotes([{ text: note }]);
      sendTextRef.current(label);
    } else sendTextRef.current(`${label}\n\n[App note: ${note}]`, { shown: shown ?? label });
  }, []);

  const pauseDrill = useCallback(() => {
    tracker.sync(ctxRef.current.drill);
    void tracker.flush();
    updateCtx(dropDrill);
    if (transportRef.current) interrupt();
  }, [interrupt, tracker, updateCtx]);

  const resumeAttempt = useCallback(
    (row: AttemptRow) => {
      const drill = drillFromAttempt(row, bookRef.current);
      if (!drill) return false;
      const at = Date.now();
      tracker.adopt(row.id, at);
      pendingCheck.current = null;
      updateCtx((s) => resumeDrill(s, drill, at));
      if (isDrillActive(drill) && transportRef.current) armDrillNote(resumeNote(drill), "Let's continue my test");
      return true;
    },
    [armDrillNote, tracker, updateCtx],
  );

  const askTestDoubt = useCallback(
    (text: string) => {
      const drill = ctxRef.current.drill;
      const clean = text.trim();
      if (!isDrillActive(drill) || !clean) return;
      noteDoubt(clean, drill.items[drill.next]?.chapter ?? currentLesson(ctxRef.current, bookRef.current), "test");
      if (transportRef.current) armDrillNote(testDoubtNote(drill), clean);
      else void explainTyped(clean, "test");
    },
    [armDrillNote, explainTyped, noteDoubt],
  );

  useEffect(() => {
    if (!narrationRun) return;
    const id = setInterval(() => {
      const transport = transportRef.current;
      if (!transport || narrationsRef.current.length === 0) return;
      const { scheduled, played } = transport.audioClock();
      const n = activeNarration(played);
      if (!n) return;
      const next = narrationsRef.current[1];
      const total = (next ? next.base : scheduled) - n.base;
      if (total < 0.05) return;
      const done = Math.max(0, played - n.base);
      const expected = estimatedSeconds(n.end - n.start);
      let word: BookWord | null = null;
      let sentence: Span | null = null;
      let readThrough = false;
      const followsText = (ctxRef.current.language ?? bookRef.current.language) === bookRef.current.language;
      if (followsText) {
        const pieces = piecesRef.current.filter((p) => p.at >= n.base - 0.15 && (!next || p.at < next.base));
        const said = spokenWords(pieces, CHARS_PER_SECOND * getPlaybackSpeed());
        const mapped = alignWords(said, n.words);
        if (said.length < 6 || mapped.length / said.length >= MIN_ALIGNED_SHARE) {
          const index = wordAt(mapped, played);
          if (index !== null) word = n.words[index];
          if (word) sentence = spanAt(n.spans, word.start);
          const last = mapped[mapped.length - 1];
          readThrough =
            said.length >= 6 &&
            !!last &&
            last.word >= n.words.length * COMPLETE_SHARE &&
            played >= Math.min(last.time + LAST_WORD_TAIL, scheduled - 0.05);
        }
      }
      if (!sentence) {
        const fraction = Math.min(1, done / Math.max(total, next ? 0 : n.turnDone ? expected * 0.35 : expected));
        sentence = spanAt(n.spans, Math.max(n.shown, n.start + fraction * (n.end - n.start)));
      }

      if (sentence) n.shown = Math.max(n.shown, sentence.start);
      const current = speakingRef.current;
      if (
        sentence &&
        (current?.chunk !== n.chunk || current.start !== sentence.start || current.word?.start !== word?.start)
      ) {
        speakingRef.current = {
          chunk: n.chunk,
          start: sentence.start,
          end: sentence.end,
          word: word ? { start: word.start, end: word.end } : null,
        };
        setSpeaking(speakingRef.current);
      }
      const line = sleepLine.current;
      const now = speakingRef.current;
      if (line && sleepingRef.current && now && (now.chunk !== line.chunk || now.start !== line.start)) {
        sleepNow.current();
        return;
      }
      if (!next && (readThrough || (n.turnDone && played >= scheduled - 0.05 && done >= expected * 0.2))) {
        saveNarration(n, scheduled);
        endNarration();
      }
    }, TICK_MS);
    return () => clearInterval(id);
  }, [narrationRun, activeNarration, endNarration, saveNarration]);

  const instructions = useMemo(() => buildInstructions({ ...ctx, turns: [] }, book), [ctx, book]);

  useEffect(() => {
    const transport = transportRef.current;
    if (!transport || !lastInstructions.current) return;
    const next = withCarryover(instructions);
    if (next === lastInstructions.current) return;
    lastInstructions.current = next;
    transport.updateInstructions(next, buildStateNote(ctxRef.current, bookRef.current));
  }, [instructions, withCarryover]);

  const resetMemory = useCallback(() => {
    endNarration();
    checkAsked.current.clear();
    pendingCheck.current = null;
    checkAnswer.current = null;
    carryover.current = "";
    setEntries([]);
    setCited([]);
    setChoices([]);
    setNarrating(false);
    updateCtx((s) => ({
      ...initialContext(),
      spoilerGuard: s.spoilerGuard,
      guided: s.guided,
      level: s.level,
      language: s.language,
      languagePinned: s.languagePinned,
    }));
    focusOn(0);
    setNotice("Memory reset. Voxera will start this book from the beginning of Chapter I.");
  }, [endNarration, focusOn, updateCtx]);

  const resetNote = (said: string) =>
    `[The listener reset the app's memory for this book. Forget their earlier place and progress: nothing has been read, and reading starts at passage 1, the beginning of the first chapter. They said: "${said.slice(0, 300)}". ${
      asksToStart(said)
        ? "They want to begin now, so call read_passage with from=next straight away."
        : "Confirm in one short sentence and wait."
    }]`;

  const applyTranscriptRef = useRef<(id: string, role: Entry["role"], chunk: string, opts: { append: boolean; final: boolean }) => void>(() => {});

  const paced = useRef<{ id: string; text: string; opts: TranscriptOptions }[]>([]);
  // Transports hand over a sentence's text when its audio is queued, often seconds before it plays;
  // shown at once, captions and the transcript ran a sentence or more ahead of the voice.
  const flushPaced = useCallback(() => {
    const clock = transportRef.current?.audioClock();
    const idle = !clock || clock.played >= clock.scheduled - 0.02;
    while (paced.current.length) {
      const next = paced.current[0];
      if (!idle && next.opts.at !== undefined && clock && next.opts.at > clock.played + 0.05) break;
      paced.current.shift();
      applyTranscriptRef.current(next.id, "assistant", next.text, next.opts);
    }
  }, []);

  useEffect(() => {
    const id = setInterval(() => paced.current.length && flushPaced(), TICK_MS);
    return () => clearInterval(id);
  }, [flushPaced]);

  const keepVoiceNote = useCallback((heard: VoiceNote, said: string) => {
    const current = bookRef.current;
    const spoken = speakingRef.current;
    const state = ctxRef.current;
    const chunk = spoken?.chunk ?? (state.furthestRead >= 0 ? state.position : null);
    const text = chunk !== null ? current.chunks[chunk]?.text : undefined;
    let quote: string | undefined;
    if (chunk !== null && text) {
      const at = spoken?.chunk === chunk ? spoken.start : (state.resumeOffset ?? 0);
      const span = spanAt(sentenceSpans(text), at);
      const start = span?.start ?? sentenceStartAtOrBefore(text, at);
      quote = text.slice(start, span?.end ?? start + 200).trim();
    }
    const saved = saveNote({
      bookId: current.id,
      lesson: (chunk !== null ? current.chunks[chunk]?.chapterIndex : undefined) ?? current.chapters[0]?.index ?? 0,
      text: heard.text,
      quote,
      type: heard.type,
    });
    if (!saved) {
      setNotice("That note was not saved. Say “note this” and then what you want to remember.");
      return;
    }
    setNotice("Saved to your notes.");
    transportRef.current?.sendText(
      `[The listener said: "${said.slice(0, 200)}". That note is already saved in their notebook. Say only a very short "Noted" in the listener's language, then wait. Do not read on or explain.]`,
    );
  }, []);

  const applyTranscript = useCallback(
    (id: string, role: Entry["role"], chunk: string, opts: { append: boolean; final: boolean }) => {
      const text = opts.append ? (buffers.current.get(id) ?? "") + chunk : chunk;
      buffers.current.set(id, text);

      if (role === "assistant" && pendingEvidence.current && !evidenceByItem.current.has(id)) {
        evidenceByItem.current.set(id, pendingEvidence.current);
        pendingEvidence.current = null;
      }

      const clean = text.trim();
      if (opts.final && !clean) {
        buffers.current.delete(id);
        setEntries((list) => list.filter((e) => e.id !== id));
        return;
      }
      const shown = opts.final ? clean : text;
      if (role === "assistant") followBoard(id, text, opts.final);
      setEntries((list) => {
        const i = list.findIndex((e) => e.id === id);
        if (i >= 0) {
          return list.map((e, k) => (k === i ? { ...e, text: shown, final: opts.final, ...evidenceByItem.current.get(id) } : e));
        }
        return [...list, { id, role, text: shown, final: opts.final, ...evidenceByItem.current.get(id) }];
      });

      if (!opts.final) return;
      buffers.current.delete(id);
      updateCtx((s) => ({ ...addTurn(s, { id, role, text: clean }), lastSeenAt: Date.now() }));
      if (role === "assistant" && pendingDoubt.current) {
        const doubt = pendingDoubt.current;
        pendingDoubt.current = null;
        void answerDoubt(doubt, clean);
      }
      if (role === "user") {
        setChoices([]);
        if (isStopRequest(clean)) {
          updateCtx(endDrill);
          interrupt();
          setNarrating(false);
          setNotice("Stopped. Say “continue” or tap a reply when you want to go on.");
          return;
        }
        readsSinceListener.current = 0;
        halted.current = false;
        if (bookRef.current.kind === "textbook" && !isDrillActive(ctxRef.current.drill) && !detectLearner(clean)) {
          if (isNoise(clean)) gateSpeech.current = interrupts.current;
          else closeGate(!isGoOn(clean));
        }
        setNotice((n) => (n?.startsWith("Stopped.") ? null : n));
        boardTurn.current = false;
        if (!isDrillActive(ctxRef.current.drill) && teachListener.current?.(clean)) return;
        if (!isDrillActive(ctxRef.current.drill) && viewListener.current?.(clean)) return;
        if (boardCommand(clean)) return;
        const asNote = parseNoteCommand(clean);
        if (asNote) {
          keepVoiceNote(asNote, clean);
          return;
        }
        if (isResetRequest(clean)) {
          resetMemory();
          transportRef.current?.sendText(resetNote(clean));
          return;
        }
        updateCtx((s) => applyHeardLanguage(s, clean));
        hearStudy(clean);
      }
    },
    [boardCommand, closeGate, followBoard, hearStudy, interrupt, keepVoiceNote, resetMemory, updateCtx],
  );

  useEffect(() => {
    applyTranscriptRef.current = applyTranscript;
  }, [applyTranscript]);

  const bookmarkHere = useCallback((note: string, at?: { chunk: number; offset: number }): Bookmark | null => {
    const book = bookRef.current;
    const spoken = speakingRef.current;
    const place = at ?? (spoken ? { chunk: spoken.chunk, offset: spoken.start } : null) ?? (() => {
      const state = ctxRef.current;
      if (state.furthestRead < 0) return null;
      return { chunk: state.position, offset: state.resumeOffset ?? 0 };
    })();
    const text = place ? book.chunks[place.chunk]?.text : undefined;
    if (!place || !text) return null;
    const span = spanAt(sentenceSpans(text), place.offset);
    const start = span?.start ?? sentenceStartAtOrBefore(text, place.offset);
    return {
      id: crypto.randomUUID(),
      chunk: place.chunk,
      offset: start,
      text: text.slice(start, span?.end ?? start + 200).trim(),
      note,
      at: Date.now(),
    };
  }, []);

  const runTool = useCallback(
    async (
      name: string,
      args: Record<string, unknown>,
      mine = { gen: generation.current, cut: interrupts.current },
    ): Promise<Record<string, unknown>> => {
      const state = ctxRef.current;
      const currentBook = bookRef.current;
      const overtaken = () => generation.current !== mine.gen || interrupts.current !== mine.cut || halted.current;

      if (isServerTool(name)) {
        try {
          const res = await fetch("/api/tools", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              bookId: currentBook.id,
              name,
              args: currentBook.kind === "textbook" && name === "search_book" ? { ...args, scope: "whole_book" } : args,
              state: {
                position: state.position,
                lastBlockSize: state.lastBlockSize,
                furthestRead: state.furthestRead,
                spoilerGuard: currentBook.kind === "textbook" ? false : state.spoilerGuard,
                resumeOffset: state.resumeOffset,
              },
            }),
          });
          const data = (await res.json()) as ToolOutcome & { error?: string };
          if (!res.ok) return { error: data.error || "The book lookup failed." };
          if (overtaken()) return { skipped: OVERTAKEN_NOTE };
          if (data.patch) updateCtx((s) => ({ ...s, ...data.patch, lastSeenAt: Date.now() }));
          const delivered = name === "read_passage" ? data.passages[0]?.chunkIndex : undefined;
          if (delivered !== undefined) updateCtx((s) => advanceChapter(s, currentBook.chapters, delivered));
          const language = ctxRef.current.language;
          if (name === "read_passage" && language && language !== currentBook.language && data.passages.length > 0) {
            const verse = data.result.is_verse === true ? `\n${VERSE_NOTE}` : "";
            data.result = { ...data.result, note: `${retellRule(language, currentBook.language, currentBook.kind)}${verse}\nSpeak only ${spokenLanguage(language)}. To go on afterwards, follow the interaction style.` };
          }
          const passage = data.passages[0];
          // Replayed recordings from earlier sessions changed the voice mid-lesson and repeated old readings.
          if (name === "read_passage" && passage && (data.start ?? 0) === 0 && currentBook.kind !== "textbook") {
            const saved = await loadRecording(recordingKeyFor(passage.chunkIndex, recordingLanguage()));
            if (saved && narrationsRef.current.length === 0 && !overtaken() && replayRecording(passage.chunkIndex, saved)) {
              setNarrating(true);
              setCited([]);
              focusOn(passage.chunkIndex);
              return {
                passage: passage.chunkIndex + 1,
                chapter: passage.chapterTitle,
                replayed_from_recording: true,
                note: "The app is playing your earlier recording of this passage to the listener right now. Do not read, retell or summarise it. When it ends, call read_passage with from=next to go on, without saying anything in between.",
              };
            }
          }
          setNarrating(name === "read_passage" && data.passages.length > 0);
          if (name === "search_book") {
            pendingEvidence.current = { passages: data.passages, searched: true };
            setCited(data.passages.map((p) => p.chunkIndex));
            if (data.passages[0]) focusOn(data.passages[0].chunkIndex);
            if (currentBook.kind === "textbook" && data.passages.length === 0) return { ...data.result, note: OUTSIDE_UNIT_NOTE };
          } else if (data.passages[0]) {
            setCited([]);
            focusOn(data.passages[0].chunkIndex);
            beginNarration({ chunk: data.passages[0].chunkIndex, start: data.start ?? 0 });
          }
          return data.result;
        } catch {
          return { error: "The book lookup could not be reached. Tell the listener there was a connection problem." };
        }
      }

      if (!isLocalTool(name)) return { error: `Unknown tool ${name}.` };

      if (name === "show_on_board") {
        if (boardHeld.current) return { note: "The Teach me board is open. Explain with it instead of the whiteboard." };
        const result = normaliseBoard(args, { source: "tutor", ...boardMetaOf(currentBook, state) });
        if (result.board) {
          boardTurn.current = true;
          const at = speakingRef.current?.chunk;
          openBoard(result.board, 0, at === undefined ? null : { chunk: at });
        }
        return boardToolResult(result);
      }

      if (name === "save_bookmark") {
        const mark = bookmarkHere(String(args.note ?? "").slice(0, 200));
        if (!mark) return { error: "Nothing has been read yet, so there is no line to save." };
        updateCtx((s) => addBookmark(s, mark));
        return { ok: true, saved: mark.text.slice(0, 120) };
      }
      if (name === "offer_choices") {
        const options = Array.isArray(args.options)
          ? args.options
              .filter((o): o is string => typeof o === "string" && o.trim().length > 0)
              .map((o) => o.trim().slice(0, 60))
              .slice(0, 4)
          : [];
        setChoices(options);
        return { shown: options.length };
      }
      if (name === "reset_reading") {
        resetMemory();
        return { ok: true, place: "passage 1, the beginning of the book. Nothing has been read." };
      }
      if (name === "set_reading_position") {
        const chapter = currentBook.chapters[Number(args.finished_chapter) - 1];
        if (!chapter) return { error: `The book has ${currentBook.chapters.length} chapters.` };
        updateCtx((s) => setFinishedChapter(s, chapter, currentBook.chunks.length));
        return { ok: true, position: describePosition(ctxRef.current, currentBook) };
      }
      if (name === "add_note") {
        const text = String(args.text ?? "").trim();
        if (!text) return { error: "add_note needs the text to save." };
        const mark = bookmarkHere("");
        const chunk = currentBook.chunks[mark?.chunk ?? state.position] ?? currentBook.chunks[0];
        const type = (["note", "important", "formula", "exam", "doubt"] as const).find((t) => t === args.type) ?? "note";
        const note = saveNote({ bookId: currentBook.id, lesson: chunk?.chapterIndex ?? 0, quote: mark?.text, text, type });
        if (!note) return { error: "The notebook is full or the note was empty." };
        setNotice(`Saved to your notes · ${chunk?.chapterTitle ?? "this lesson"}`);
        return { ok: true, lesson: chunk?.chapterTitle };
      }
      if (name === "go_to_page") {
        const page = Math.floor(Number(args.page));
        const chunk = page > 0 ? (pageListener.current?.(page) ?? -1) : -1;
        const passage = currentBook.chunks[chunk];
        if (!passage) return { error: "That page could not be opened. Ask the listener to switch to Book view, or check the page number shown under the book." };
        updateCtx((s) => ({ ...s, position: chunk, lastBlockSize: 1, resumeOffset: null }));
        focusOn(chunk, true);
        return { page, chapter: passage.chapterTitle, text: passage.text, note: "The book now shows this page. Teach this passage as the interaction style says, then wait for the listener." };
      }
      if (name === "app_action") {
        const action = toAppAction(args);
        if (!action) return { error: "That app action was not understood. Check the action name and its parameters." };
        const handler = actionListener.current;
        if (!handler) return { error: "The reader screen is not ready for that. Ask the listener to open the book." };
        const result = await handler(action);
        return { done: result.ok, message: result.message };
      }
      if (name === "set_pace") {
        const pace = (["slower", "normal", "faster"] as const).find((p) => p === args.pace) ?? "normal";
        updateCtx((s) => ({ ...s, pace }));
        return { ok: true, pace, note: `From now on speak ${pace === "normal" ? "at a natural speed" : pace === "slower" ? "slower, with clear pauses between sentences" : "a little faster, with short pauses"}.` };
      }
      if (name === "mark_topic") {
        const title = String(args.title ?? "").slice(0, 120);
        if (!title.trim()) return { error: "mark_topic needs a title." };
        updateCtx((s) => markTopic(s, crypto.randomUUID(), title, String(args.note ?? "").slice(0, 400)));
        return { ok: true };
      }
      if (name === "recall_topic") {
        const { state: next, topic } = recallTopic(state, String(args.query ?? ""));
        if (!topic) return { found: false, known_topics: state.topics.map((t) => t.title) };
        updateCtx(() => next);
        focusOn(topic.chunkIndex, true);
        return {
          found: true,
          title: topic.title,
          where_it_stood: topic.note,
          chapter: currentBook.chunks[topic.chunkIndex]?.chapterTitle,
        };
      }
      const level = ["simple", "intermediate", "expert"].includes(String(args.level))
        ? (args.level as Level)
        : undefined;
      const language = typeof args.language === "string" ? args.language.slice(0, 40) : undefined;
      updateCtx((s) => setStyle(s, level, language));
      return { ok: true, level: ctxRef.current.level, language: ctxRef.current.language };
    },
    [beginNarration, bookmarkHere, focusOn, openBoard, recordingKeyFor, replayRecording, resetMemory, updateCtx],
  );

  const maybeCompact = useCallback(() => {
    const state = ctxRef.current;
    const transport = transportRef.current;
    if (!transport || compacting.current || !needsCompaction(state)) return;
    const old = turnsToCompact(state);
    const ids = old.map((t) => t.id);
    const asked = transport.requestSummary(
      SUMMARY_PROMPT,
      `Existing summary: ${state.summary || "none"}\n\nConversation:\n${recentTurnsText(old)}`,
    );
    if (asked) compacting.current = ids;
    else updateCtx((s) => applyCompaction(s, s.summary, ids));
  }, [updateCtx]);

  // Without a limit Gemini chained read_passage calls and kept reading for minutes, even in guided mode.
  const readLimit = useCallback((args: Record<string, unknown>): string | null => {
    if (halted.current) return HALTED_NOTE;
    if (sleepingRef.current) return SLEEP_NOTE;
    // Gemini can call read_passage before the transcript of the "go on" that prompted it arrives.
    // Waiting for "go on" after every question stopped the lesson each time; now the gate only makes Gemini answer first, once.
    if (awaitingGoOn.current && (args.from ?? "next") === "next" && interrupts.current === gateSpeech.current) {
      awaitingGoOn.current = false;
      return ASKED_NOTE;
    }
    if (sleepRef.current.chapter && readsSinceListener.current > 0) {
      if (nextStartsChapter(ctxRef.current, bookRef.current.chapters)) {
        sleepingRef.current = true;
        sleepRef.current = { until: null, chapter: false };
        setSleepState({ until: null, chapter: false });
        setSleepFired(true);
        return SLEEP_NOTE;
      }
    }
    const state = ctxRef.current;
    const book = bookRef.current;
    if (book.kind === "textbook") {
      if (isDrillActive(state.drill)) return DRILL_RUNNING_NOTE;
      if ((args.from ?? "next") === "next") {
        const done = finishedChapter(state, book.chapters);
        const index = done ? book.chapters.indexOf(done) : -1;
        if (done && !alreadyChecked(state, done) && !checkAsked.current.has(index)) {
          checkAsked.current.add(index);
          const quiz = buildDrill("quiz", state, book, index);
          if (quiz) {
            const auto = { ...quiz, after: index < book.chapters.length - 1 ? ("next-lesson" as const) : ("book-end" as const) };
            pendingCheck.current = null;
            updateCtx((s) => startDrill(s, auto));
            return lessonQuizNote(ideaOf(done), auto);
          }
          pendingCheck.current = index;
          return studyCheckNote(ideaOf(done));
        }
      }
      return null;
    }
    const reads = readsSinceListener.current;
    if (reads === 0 || (args.from ?? "next") !== "next") return null;
    if (state.guided) return GUIDED_NOTE;
    return nextStartsChapter(state, bookRef.current.chapters) ? CHAPTER_END_NOTE : null;
  }, [updateCtx]);

  // Gemini asks for the next passage while the current one is still buffered; answering at once moved
  // the page and the saved place to the next passage ~30% before the current one finished playing.
  const afterPlayback = useCallback(async () => {
    const mine = { gen: generation.current, cut: interrupts.current };
    const end = Date.now() + PLAYBACK_WAIT_MS;
    while (Date.now() < end && generation.current === mine.gen && interrupts.current === mine.cut) {
      const clock = transportRef.current?.audioClock();
      if (!clock || narrationsRef.current.length === 0 || clock.played >= clock.scheduled - 0.15) return;
      await new Promise((r) => setTimeout(r, TICK_MS));
    }
  }, []);

  const continueAfterResume = useCallback(async () => {
    const transport = transportRef.current;
    if (!transport || halted.current || narrationsRef.current.length === 0) return;
    const mine = { gen: generation.current, cut: interrupts.current };
    await afterPlayback();
    if (transportRef.current !== transport || interrupts.current !== mine.cut || halted.current) return;
    noteInterruption(true);
    transport.sendText(RESUMED_NOTE);
  }, [afterPlayback, noteInterruption]);

  const handleToolCalls = useCallback(
    async (transport: VoiceTransport, calls: ToolCall[], spoke: boolean) => {
      const silentOnly = calls.every((c) => SILENT_TOOLS.includes(c.name));
      if (!silentOnly) setStatus((current) => (current === "speaking" ? current : "thinking"));
      const mine = { gen: generation.current, cut: interrupts.current };
      const results = [];
      let reading = false;
      try {
        for (const call of calls) {
          if (call.name === "read_passage") {
            const skipped = reading || readInFlight.current === mine.gen ? CHECK_IN_NOTE : readLimit(call.args);
            if (skipped) {
              results.push({ id: call.id, name: call.name, output: { skipped } });
              continue;
            }
            if ((call.args.from ?? "next") === "next") updateCtx((s) => finishByReading(s, bookRef.current.chapters));
            reading = true;
            readInFlight.current = mine.gen;
            readsSinceListener.current += 1;
            await afterPlayback();
          }
          results.push({ id: call.id, name: call.name, output: await runTool(call.name, call.args, mine) });
        }
      } finally {
        if (reading && readInFlight.current === mine.gen) readInFlight.current = -1;
      }
      if (transportRef.current !== transport) return;
      const delivered = transport.sendToolResults(results, !(spoke && silentOnly));
      if (!delivered) setStatus((s) => (s === "thinking" ? "listening" : s));
    },
    [afterPlayback, readLimit, runTool, updateCtx],
  );

  const teardown = useCallback(() => {
    generation.current += 1;
    starting.current = false;
    transportRef.current?.close();
    transportRef.current = null;
    micRef.current?.getTracks().forEach((t) => t.stop());
    micRef.current = null;
    compacting.current = null;
    pendingEvidence.current = null;
    evidenceByItem.current.clear();
    buffers.current.clear();
    piecesRef.current = [];
    lastInstructions.current = "";
  }, []);

  const stop = useCallback(() => {
    noteInterruption(true);
    teardown();
    endNarration();
    setNarrating(false);
    setChoices([]);
    setStatus("idle");
    setMuted(false);
  }, [endNarration, noteInterruption, teardown]);

  useEffect(() => teardown, [teardown]);

  // A lesson left running in another tab talked over the new one; only the newest lesson keeps its voice.
  const lessonChannel = useRef<BroadcastChannel | null>(null);
  const [lessonId] = useState(() => crypto.randomUUID());
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel("voxera:voice-lesson");
    channel.onmessage = (e: MessageEvent<{ from?: string }>) => {
      if (e.data?.from === lessonId || !transportRef.current) return;
      stop();
      setNotice("This lesson stopped because you started one in another tab or window.");
    };
    lessonChannel.current = channel;
    return () => {
      channel.close();
      lessonChannel.current = null;
    };
  }, [lessonId, stop]);

  useEffect(() => {
    const save = () => noteInterruption(true);
    window.addEventListener("pagehide", save);
    return () => window.removeEventListener("pagehide", save);
  }, [noteInterruption]);

  // Gemini writes ahead of playback, so without this "explain it" pointed at text the listener never heard.
  const tellWhatWasHeard = () => {
    const transport = transportRef.current;
    if (!transport) return;
    const { played, scheduled } = transport.audioClock();
    if (scheduled - played < 0.3) return;
    const heard = piecesRef.current
      .filter((p) => p.at <= played)
      .map((p) => p.text)
      .join("")
      .replace(/\s+/g, " ")
      .trim()
      .slice(-HEARD_NOTE_CHARS);
    if (heard) transport.tell(`The listener stopped you while hearing: "${heard}" They did not hear anything you said after that.`);
  };

  const handlers: VoiceHandlers = {
    closed: (message) => {
      stop();
      setNotice(message);
    },
    error: (message) => setError(message),
    userSpeechStarted: () => {
      setError(null);
      setNotice((n) => (n?.startsWith("Stopped.") ? null : n));
      tellWhatWasHeard();
      interrupts.current += 1;
      noteInterruption(false);
      setStatus("listening");
    },
    userSpeechStopped: () => setStatus((s) => (halted.current ? s : "thinking")),
    userTranscript: (id, text, opts) => applyTranscript(`${generation.current}:${id}`, "user", text, opts),
    assistantTranscript: (id, text, opts) => {
      paced.current.push({ id: `${generation.current}:${id}`, text, opts });
      flushPaced();
    },
    assistantAudio: (pcm, rate, at) => {
      const list = narrationsRef.current;
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i].base <= at + 0.01) {
          if (list[i].savable && getPlaybackSpeed() === 1) recordedRef.current.get(list[i].id)?.push({ pcm, rate, at });
          break;
        }
      }
    },
    spokenText: (text, at) => {
      piecesRef.current.push({ at, text });
      if (piecesRef.current.length > MAX_PIECES) piecesRef.current.splice(0, piecesRef.current.length - MAX_PIECES);
    },
    speakingStarted: () => {
      setNotice((n) => (n?.startsWith("Voxera is taking longer") ? null : n));
      setStatus("speaking");
    },
    speakingStopped: () => setStatus((s) => (s === "speaking" ? "listening" : s)),
    toolCalls: (calls, spoke) => {
      const transport = transportRef.current;
      if (transport) void handleToolCalls(transport, calls, spoke);
    },
    resumed: (cutMidTurn) => {
      if (cutMidTurn) void continueAfterResume();
    },
    graded: (question, result) => {
      const pending = awaitingGrade.current.get(question);
      if (!pending) return;
      awaitingGrade.current.delete(question);
      if (result === "understood" || result === "partly" || result === "revise") settle(pending, result);
      else drillAnswers.current.push(pending);
    },
    turnCompleted: () => {
      answerOpen.current = null;
      markTurnDone();
      judgeAnswer();
      setStatus((s) => (s === "thinking" ? "listening" : s));
      maybeCompact();
    },
    summary: (text) => {
      const ids = compacting.current;
      compacting.current = null;
      if (!ids || !text) return;
      updateCtx((s) => applyCompaction(s, text, ids));
      transportRef.current?.forget(ids);
    },
  };

  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    if (status !== "thinking") return;
    const id = setTimeout(() => {
      setNotice(
        "Voxera is taking longer than usual. The voice service may be busy; try again, or switch the voice engine in Reading settings.",
      );
    }, SLOW_REPLY_MS);
    return () => clearTimeout(id);
  }, [status]);

  const lessonNow = book.kind === "textbook" ? currentLesson(ctx, book) : -1;
  useEffect(() => {
    transportRef.current?.armNotes(armedNotes(ctx, book));
  }, [ctx, book, lessonNow, status]);

  const getLevel = useCallback(() => transportRef.current?.getLevel() ?? 0, []);

  const submitText = useCallback(
    (text: string, shown: string = text, detect = false, narration?: NarrationTarget) => {
      const transport = transportRef.current;
      if (!transport) return;
      readsSinceListener.current = narration ? 1 : 0;
      if (bookRef.current.kind === "textbook" && !isDrillActive(ctxRef.current.drill)) closeGate(!narration && !isGoOn(shown));
      halted.current = false;
      setNotice((n) => (n?.startsWith("Stopped.") ? null : n));
      if (narration) endNarration();
      else noteInterruption(true);
      const id = `local_${crypto.randomUUID()}`;
      setEntries((list) => [...list, { id, role: "user", text: shown, final: true }]);
      setChoices([]);
      updateCtx((s) => addTurn(s, { id, role: "user", text: shown }));
      const before = ctxRef.current.language;
      let studyNote: string | null = null;
      if (detect) {
        updateCtx((s) => applyHeardLanguage(s, text));
        studyNote = hearStudy(text);
      }
      const after = ctxRef.current.language;
      const switched = after && after !== before ? `\n\n[App note: the listener switched to ${after}. Reply only in ${after} from now on, starting with this reply.]` : "";
      transport.sendText(`${text}${switched}${studyNote ? `\n\n[App note: ${studyNote}]` : ""}`);
      if (narration) beginNarration(narration, false, narration.savable ?? true);
      setStatus("thinking");
    },
    [beginNarration, closeGate, endNarration, hearStudy, noteInterruption, updateCtx],
  );

  const start = useCallback(
    async (opts: StartOptions = {}) => {
      if (transportRef.current || starting.current) return;
      starting.current = true;
      const mine = generation.current;
      const stale = () => generation.current !== mine;
      setError(null);
      setNotice(null);

      if (!navigator.mediaDevices?.getUserMedia) {
        starting.current = false;
        setError("This browser does not support realtime voice. Try a current Chrome, Edge, Safari or Firefox.");
        return;
      }

      setStatus("connecting");
      let mic: MediaStream;
      try {
        mic = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
            voiceIsolation: true,
          } as MediaTrackConstraints,
        });
      } catch {
        if (stale()) return;
        starting.current = false;
        setStatus("idle");
        setError("Microphone access was blocked. Allow it for this page to talk with the teacher. Without voice you can still type a doubt, tap Explain on any paragraph, and take quizzes.");
        return;
      }
      if (stale()) {
        mic.getTracks().forEach((t) => t.stop());
        return;
      }
      micRef.current = mic;

      carryover.current = carryoverText(ctxRef.current.turns);
      const sessionInstructions = withCarryover(
        buildInstructions({ ...ctxRef.current, turns: [] }, bookRef.current),
      );

      const mint = async (resume = false): Promise<SessionGrant> => {
        const res = await fetch("/api/realtime/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: providerRef.current,
            instructions: lastInstructions.current || sessionInstructions,
            ...(resume ? { resume: true } : {}),
          }),
        });
        const data = (await res.json().catch(() => ({}))) as Partial<SessionGrant> & { error?: string; code?: string };
        if (res.status === 429) throw new Error(VOICE_LIMIT_MESSAGE);
        if (!res.ok || !data.token) throw new Error(data.error || "Could not start a voice session.");
        return data as SessionGrant;
      };

      const guarded = new Proxy({} as VoiceHandlers, {
        get:
          (_target, key: string) =>
          (...args: unknown[]) => {
            if (stale()) return;
            const handler = handlersRef.current[key as keyof VoiceHandlers] as (...a: unknown[]) => void;
            handler(...args);
          },
      });

      let transport: VoiceTransport | null = null;
      try {
        const cached = grantRef.current;
        grantRef.current = null;
        const grant =
          cached && cached.grant.provider === providerRef.current && Date.now() - cached.at < GRANT_FRESH_MS
            ? cached.grant
            : await mint(Boolean(opts.resume));
        if (stale()) return;
        transport = createTransport(grant, guarded, {
          instructions: sessionInstructions,
          languageCode: findLanguage(ctxRef.current.language)?.code ?? null,
          mixed: isMixed(ctxRef.current.language),
          tools: TOOL_DEFINITIONS,
          mint: () => mint(true),
        });
        await transport.connect(mic);
        if (stale()) {
          transport.close();
          return;
        }
        transportRef.current = transport;
        lessonChannel.current?.postMessage({ from: lessonId });
        endNarration();
        sessionVoice.current = grant.voice;
        readsSinceListener.current = 0;
        awaitingGoOn.current = false;
        halted.current = false;
        sessionLanguage.current = sessionKey(ctxRef.current.language);
        lastInstructions.current = sessionInstructions;
        starting.current = false;
        transport.setMuted(Boolean(opts.startMuted));
        setMuted(Boolean(opts.startMuted));
        setStatus("listening");
        if (opts.text) submitText(opts.text, opts.shown, opts.detect, opts.narration);
        else if (opts.note) transport.greet(opts.note);
        else if (opts.greet) {
          // A greeting that called offer_choices restarted itself after the tool reply: "Namaste Ravi!" two or three times.
          if (bookRef.current.kind === "textbook" && ctxRef.current.student?.firstName) setChoices(STUDY_GREETING_CHOICES);
          transport.greet(buildGreeting(ctxRef.current, bookRef.current));
        }
      } catch (err) {
        transport?.close();
        if (stale()) return;
        teardown();
        setStatus("idle");
        setError(err instanceof Error ? err.message : "Could not start a voice session.");
      }
    },
    [endNarration, lessonId, submitText, teardown, withCarryover],
  );

  const sendText = useCallback(
    (raw: string, opts: { shown?: string; detect?: boolean; narration?: NarrationTarget } = {}) => {
      const text = raw.trim().slice(0, 6000);
      if (!text) return;
      boardTurn.current = false;
      if (opts.detect && isResetRequest(text)) {
        resetMemory();
        const transport = transportRef.current;
        if (transport) {
          const id = `local_${crypto.randomUUID()}`;
          setEntries([{ id, role: "user", text, final: true }]);
          transport.sendText(resetNote(text));
          setStatus("thinking");
        }
        return;
      }
      if (opts.detect && transportRef.current && isStopRequest(text)) {
        updateCtx(endDrill);
        setEntries((list) => [...list, { id: `local_${crypto.randomUUID()}`, role: "user", text, final: true }]);
        setChoices([]);
        interrupt();
        setNarrating(false);
        setNotice("Stopped. Say “continue” or tap a reply when you want to go on.");
        return;
      }
      if (transportRef.current) submitText(text, opts.shown, opts.detect, opts.narration);
      else void start({ text, shown: opts.shown, detect: opts.detect, narration: opts.narration });
    },
    [interrupt, resetMemory, start, submitText, updateCtx],
  );

  useEffect(() => {
    sendTextRef.current = sendText;
  }, [sendText]);

  const askAboutPassage = useCallback(
    (chunkIndex: number, action: "read" | "explain" | "simplify", offset = 0) => {
      const chunk = bookRef.current.chunks[chunkIndex];
      if (!chunk) return;
      const from = sentenceStartAtOrBefore(chunk.text, Math.max(0, Math.min(offset, chunk.text.length)));
      const passage = chunk.text.slice(from);
      if (action !== "read" && !transportRef.current && bookRef.current.kind === "textbook") {
        updateCtx((s) => ({ ...s, position: chunkIndex }));
        setCited([chunkIndex]);
        focusOn(chunkIndex);
        void explainTyped(action === "explain" ? "Explain this part of the lesson simply." : "Say this part of the lesson in simpler words.", "lesson", false, passage, lessonOfChunk(bookRef.current, chunkIndex));
        return;
      }
      const label = { read: "Read from here", explain: "Explain this", simplify: "Make this simpler" }[action];
      const shown = `${label} (passage ${chunkIndex + 1}, ${chunk.chapterTitle})`;
      updateCtx((s) => ({
        ...s,
        position: chunkIndex,
        lastBlockSize: 1,
        resumeOffset: null,
        furthestRead: Math.max(s.furthestRead, chunkIndex),
      }));
      if (action === "read") updateCtx((s) => advanceChapter(s, bookRef.current.chapters, chunkIndex));
      setNarrating(true);
      setCited(action === "read" ? [] : [chunkIndex]);
      focusOn(chunkIndex);

      const intro = `[The listener tapped passage ${chunkIndex + 1} (${chunk.chapterTitle}) on the page${from > 0 ? ", part-way through" : ""}. It is now their place. The text from that point:]`;
      const task = {
        read: "Read it now following the Language rules: word for word if you are speaking English, otherwise a faithful retelling in the listener's language. Then follow the interaction style; to go on, call read_passage with from=next.",
        explain:
          "Explain what is happening in this passage and what it means, in the listener's language, going through it in order from its first sentence. Then stop and wait; do not ask anything.",
        simplify:
          "Explain this passage in very simple words, as you would to a child, in the listener's language, going through it in order from its first sentence. Then stop and wait; do not ask anything.",
      }[action];
      const ask = () => {
        sendText(`${intro}\n"${passage}"\n\n${task}`, { shown, narration: { chunk: chunkIndex, start: from, savable: action === "read" } });
        if (action !== "read" && bookRef.current.kind === "textbook") closeGate(true);
      };
      const transport = transportRef.current;
      if (action !== "read" || from !== 0 || !transport || bookRef.current.kind === "textbook") {
        ask();
        return;
      }
      void loadRecording(recordingKeyFor(chunkIndex, recordingLanguage())).then((saved) => {
        if (!saved || transportRef.current !== transport) {
          ask();
          return;
        }
        transport.interrupt();
        endNarration();
        halted.current = false;
        readsSinceListener.current = 1;
        setEntries((list) => [...list, { id: `local_${crypto.randomUUID()}`, role: "user", text: `${shown} · saved narration`, final: true }]);
        transport.sendText(replayNote(chunkIndex + 1, chunk.chapterTitle));
        if (!replayRecording(chunkIndex, saved)) ask();
      });
    },
    [closeGate, endNarration, explainTyped, focusOn, recordingKeyFor, replayRecording, sendText, updateCtx],
  );

  const toggleMute = useCallback(() => {
    const transport = transportRef.current;
    if (!transport) return;
    setMuted((m) => {
      transport.setMuted(!m);
      return !m;
    });
  }, []);



  const restartRef = useRef<(language: string | null) => void>(() => {});
  useEffect(() => {
    restartRef.current = (language) => {
      if (!transportRef.current) return;
      stop();
      const name = language ?? "English";
      void start({
        resume: true,
        note: `[The app reconnected so it can hear the listener in ${name}. Continue the conversation in ${name} from where it left off, answering their last message if it is still open. Do not greet them again and do not repeat what was already said.]`,
      });
    };
  });

  useEffect(() => {
    const transport = transportRef.current;
    if (!transport?.fixedLanguage) return;
    const code = sessionKey(ctx.language);
    if (code === sessionLanguage.current) return;
    sessionLanguage.current = code;
    const id = setTimeout(() => restartRef.current(ctx.language), 0);
    return () => clearTimeout(id);
  }, [ctx.language]);

  const setSpoilerGuard = useCallback(
    (on: boolean) => updateCtx((s) => ({ ...s, spoilerGuard: on })),
    [updateCtx],
  );

  const setGuided = useCallback((on: boolean) => updateCtx((s) => ({ ...s, guided: on, guidedChosen: true })), [updateCtx]);

  const setAnswerLength = useCallback(
    (answerLength: AnswerLength) => updateCtx((s) => ({ ...s, answerLength })),
    [updateCtx],
  );

  const setPace = useCallback((pace: Pace) => updateCtx((s) => ({ ...s, pace })), [updateCtx]);

  const notePlace = useCallback(
    (chunk: number, offset: number | null) =>
      updateCtx((s) => ({
        ...s,
        position: chunk,
        lastBlockSize: 1,
        resumeOffset: offset && offset > 0 ? offset : null,
        lastSeenAt: Date.now(),
      })),
    [updateCtx],
  );

  const setKids = useCallback((kids: boolean) => updateCtx((s) => ({ ...s, kids })), [updateCtx]);

  const saveBookmark = useCallback(
    (chunk: number, offset: number) => {
      const mark = bookmarkHere("", { chunk, offset });
      if (mark) updateCtx((s) => addBookmark(s, mark));
    },
    [bookmarkHere, updateCtx],
  );

  const deleteBookmark = useCallback((id: string) => updateCtx((s) => removeBookmark(s, id)), [updateCtx]);

  const askAboutWord = useCallback(
    (chunkIndex: number, word: string) => {
      const chunk = bookRef.current.chunks[chunkIndex];
      if (!chunk || !word.trim()) return;
      if (!transportRef.current && bookRef.current.kind === "textbook") {
        void explainTyped(`What is the meaning of the word "${word}" here?`, "lesson", false, chunk.text, lessonOfChunk(bookRef.current, chunkIndex));
        return;
      }
      sendText(
        `[The listener tapped the word "${word}" in passage ${chunkIndex + 1} (${chunk.chapterTitle}). Explain what it means here in one or two short sentences in the listener's language, with a simple everyday example, then stop. Do not read the passage and do not call read_passage.]`,
        { shown: `Meaning of “${word}”` },
      );
    },
    [explainTyped, sendText],
  );

  const setSleep = useCallback((minutes: number | null, chapter = false) => {
    const next = { until: minutes ? Date.now() + minutes * 60000 : null, chapter };
    sleepRef.current = next;
    setSleepState(next);
  }, []);

  useEffect(() => {
    if (!sleep.until) return;
    const id = setTimeout(() => {
      sleepRef.current = { until: null, chapter: false };
      setSleepState({ until: null, chapter: false });
      const line = speakingRef.current;
      sleepLine.current = line ? { chunk: line.chunk, start: line.start } : null;
      sleepingRef.current = true;
      setSleepFired(true);
    }, Math.max(0, sleep.until - Date.now()));
    return () => clearTimeout(id);
  }, [sleep.until]);

  useEffect(() => {
    sleepNow.current = () => {
      sleepLine.current = null;
      sleepingRef.current = false;
      setSleepFired(false);
      stop();
      setNotice("Sleep timer ended. Your place is saved. Good night.");
    };
  });

  useEffect(() => {
    if (!sleepFired || status !== "listening") return;
    const id = setTimeout(() => sleepNow.current(), SLEEP_SETTLE_MS);
    return () => clearTimeout(id);
  }, [sleepFired, status]);

  const setLanguage = useCallback(
    (language: string | null) => {
      updateCtx((s) => pinLanguage(s, language));
      const transport = transportRef.current;
      if (!transport || transport.fixedLanguage) return;
      const name = language ?? "the language the listener speaks";
      transport.sendText(
        `[The listener just chose ${name} in the app's language menu. From now on speak only ${name}. Say one short sentence in ${name} to confirm, then carry on from where you were; if you were reading, continue with read_passage from=next.]`,
      );
    },
    [updateCtx],
  );

  const setLevel = useCallback(
    (level: Level | null) => updateCtx((s) => ({ ...s, level })),
    [updateCtx],
  );

  const markReadHere = useCallback(
    (chunkIndex: number) => {
      updateCtx((s) => jumpTo(s, chunkIndex));
      setNarrating(false);
      focusOn(chunkIndex, true);
    },
    [focusOn, updateCtx],
  );

  const markRead = useCallback(
    (chunkIndex: number, finished = false) => updateCtx((s) => advanceChapter(s, bookRef.current.chapters, chunkIndex, finished)),
    [updateCtx],
  );

  const showPassage = useCallback(
    (chunkIndex: number) => {
      setCited([chunkIndex]);
      focusOn(chunkIndex, true);
    },
    [focusOn],
  );

  const resetConversation = useCallback(() => {
    stop();
    carryover.current = "";
    setEntries([]);
    setCited([]);
    updateCtx((s) => ({
      ...initialContext(),
      spoilerGuard: s.spoilerGuard,
      guided: s.guided,
      language: s.languagePinned ? s.language : null,
      languagePinned: s.languagePinned,
    }));
  }, [stop, updateCtx]);

  const teachSay = useCallback((label: string, note: string) => {
    const transport = transportRef.current;
    if (!transport) return false;
    transport.armNotes([{ text: note }]);
    sendTextRef.current(label);
    return true;
  }, []);
  const teachNote = useCallback((note: string) => {
    transportRef.current?.armNotes([{ text: note }]);
  }, []);
  const teachListen = useCallback((fn: ((heard: string) => boolean) | null) => {
    teachListener.current = fn;
  }, []);
  const viewListen = useCallback((fn: ((heard: string) => boolean) | null) => {
    viewListener.current = fn;
  }, []);
  const actionListen = useCallback((fn: AppActionHandler | null) => {
    actionListener.current = fn;
  }, []);
  const pageListen = useCallback((fn: ((page: number) => number) | null) => {
    pageListener.current = fn;
  }, []);

  return {
    status,
    error,
    notice,
    muted,
    entries,
    ctx,
    narrating,
    speaking,
    choices,
    cited,
    focus,
    focusOn,
    start,
    stop,
    sendText,
    beginDrill,
    pauseDrill,
    answerText,
    resumeAttempt,
    askTestDoubt,
    answerOption,
    markSelf,
    teachSay,
    teachNote,
    teachListen,
    viewListen,
    pageListen,
    actionListen,
    board,
    doubtReply,
    explaining: doubtReply?.status === "loading",
    explained: doubtReply && doubtReply.status !== "loading" ? doubtReply.text : null,
    explainTyped,
    retryDoubt: () => {
      const last = lastDoubt.current;
      if (last) void explainTyped(last.question, last.mode, true, last.context, last.viewing);
    },
    closeDoubtReply: () => setDoubtReply(null),
    boardPaused,
    setBoardPaused,
    boardFrom,
    boardShow: () => {
      const b = boardRef.current.board;
      if (b && !boardHeld.current) openBoard(b, b.lines.length);
    },
    boardHold,
    boardNext: () => boardVoice("next", "Next line"),
    boardRepeat: () => boardVoice("repeat", "Say that line again"),
    boardWhy: (i: number) => {
      const b = boardRef.current.board;
      if (b && transportRef.current) teachSay("Why this step?", boardLineNote(b.lines[i], "why"));
    },
    boardTry: async (answer: string) => tryBoardAnswer(boardRef.current.board, answer),
    boardClose: () => boardDo({ type: "close" }),
    endDrill: () => updateCtx((s) => endDrill(s)),
    askAboutPassage,
    toggleMute,
    interrupt,
    getLevel,
    setSpoilerGuard,
    setGuided,
    setAnswerLength,
    setPace,
    setKids,
    notePlace,
    saveBookmark,
    deleteBookmark,
    askAboutWord,
    sleep,
    setSleep,
    setLanguage,
    setLevel,
    markReadHere,
    markRead,
    showPassage,
    resetConversation,
    dismissMessage: () => {
      setError(null);
      setNotice(null);
    },
  };
}
