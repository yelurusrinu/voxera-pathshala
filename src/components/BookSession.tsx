"use client";

import type { AppAction, AppActionResult, NotebookTab } from "@/lib/realtime/appAction";
import { pickTest, testChapters, type TestScope } from "@/lib/study";

import { AlignLeft, ArrowLeft, ArrowUp, BookOpen, ChevronDown, FileText, GraduationCap, ListOrdered, Maximize2, Minimize2, MoreHorizontal, NotebookPen, Pause, Play, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { BookSidebar } from "@/components/BookSidebar";
import { Drawer, useMedia } from "@/components/Drawer";
import { AssistantDock } from "@/components/AssistantDock";
import { BookPages } from "@/components/BookPages";
import { Button, cx, SegmentedTabs, SheetHeader } from "@/components/ui";
import { Notebook } from "@/components/Notebook";
import { NoteComposer, type NoteDraft } from "@/components/notes/NoteComposer";
import { UndoToast } from "@/components/notes/UndoToast";
import { saveNote, type MyNote } from "@/lib/notes/store";
import { sentenceSpans, spanAt } from "@/lib/book/sentences";
import { ChapterPdf, cleanLessonTitle, LessonPicker, lessonNumber, ncertLessons, OriginalPages } from "@/components/OriginalPages";
import { useNcertAdded } from "@/components/NcertLibrary";
import { fetchNotes, StudyNotes } from "@/components/StudyNotes";
import { DrillCard } from "@/components/DrillCard";
import type { AttemptRow } from "@/lib/learn/attempt";
import { recordProgress } from "@/lib/learn/records";
import { chapterRecords, chunkPdfPage, pdfPageChunk } from "@/lib/context/progress";
import { TeachingBoard } from "@/components/teach/TeachingBoard";
import { Whiteboard } from "@/components/board/Whiteboard";
import { parseViewCommand } from "@/lib/teach/voice";
import { chooseBoardLayout, chromeFor, compactHeaderSlots, layoutIssues, showSidebar, stageMinHeight } from "@/lib/teach/boardLayout";
import { findNcertBook } from "@/lib/ncert/catalog";
import { TEACH_SUBJECTS } from "@/lib/teach/types";
import { TranslationPanel } from "@/components/TranslationPanel";
import { SearchPanel } from "@/components/SearchPanel";
import { SettingsMenu } from "@/components/SettingsMenu";
import { ShortcutsHelp } from "@/components/ShortcutsHelp";
import { Transcript } from "@/components/Transcript";
import { useVoxera } from "@/hooks/useVoxera";
import { nextStart } from "@/lib/book/tools";
import type { Book } from "@/lib/book/types";
import { findLanguage, LANGUAGES } from "@/lib/languages";
import { loadCaptions, saveCaptions } from "@/lib/captions";
import { loadTextSize, saveTextSize, scaleOf } from "@/lib/textSize";
import { setAssistantSpeaking, setPlaybackSpeed, setVoiceFocus, setVoiceProfile } from "@/lib/voice/pcm";
import { sharePassage } from "@/lib/share";
import { loadSpeed, saveSpeed } from "@/lib/speed";
import { addListening, markChapterFinished } from "@/lib/stats";
import { useMediaSession } from "@/hooks/useMediaSession";
import type { PassageExtra } from "@/components/BookPages";
import { loadProfile } from "@/lib/voice/voiceProfile";
import { loadVoiceFocus, saveVoiceFocus } from "@/lib/voiceFocus";
import type { Provider } from "@/lib/voice/types";

const DRAWER_KEY = "voxera:conversation-open";
const VIEW_KEY = "voxera:reader-view";

type ReaderView = "book" | "text";

function loadView(): ReaderView {
  try {
    return localStorage.getItem(VIEW_KEY) === "text" ? "text" : "book";
  } catch {
    return "book";
  }
}
const SIDEBAR_KEY = "voxera:book-sidebar";

function loadSidebar(): boolean {
  try {
    const saved = localStorage.getItem(SIDEBAR_KEY);
    if (saved) return saved === "1";
  } catch {}
  return false;
}
const WIDE = "(min-width: 1024px)";

const isWide = () => typeof window !== "undefined" && window.matchMedia(WIDE).matches;

function loadDrawer(): boolean {
  try {
    return isWide() && localStorage.getItem(DRAWER_KEY) === "1";
  } catch {
    return false;
  }
}

function wordAt(text: string, offset: number): string {
  const isWord = (ch: string) => /[\p{L}\p{M}\p{N}'’-]/u.test(ch);
  let start = Math.min(Math.max(0, offset), text.length - 1);
  if (!isWord(text[start] ?? "") && isWord(text[start - 1] ?? "")) start -= 1;
  let end = start;
  while (start > 0 && isWord(text[start - 1])) start -= 1;
  while (end < text.length && isWord(text[end])) end += 1;
  return text.slice(start, end).replace(/^['’-]+|['’-]+$/g, "");
}

const STATS_TICK_S = 15;

// SearchPanel, Notebook and SettingsMenu hide their trigger labels on phones; these selectors
// depend on their `div > button > span` trigger markup and must change with it.
const FOLD_PANEL = cx(
  "absolute right-1.5 top-full z-30 mt-1 grid w-[min(21rem,calc(100vw-0.75rem))] grid-cols-2 gap-1 rounded-card border border-line bg-surface p-1.5 shadow-pop *:min-w-0",
  "[&>button]:w-full [&>button]:justify-start [&>div>button]:w-full [&>div>button]:justify-start",
  "[&>div>button>span]:not-sr-only [&>div>button>span]:inline",
);

function overflowing(): string {
  const out: string[] = [];
  for (const el of Array.from(document.body.querySelectorAll<HTMLElement>("*"))) {
    if (el.getBoundingClientRect().right <= window.innerWidth + 0.5) continue;
    out.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`);
    if (out.length >= 3) break;
  }
  return out.join(" | ");
}

// Popovers of the chosen tool live inside the toolbar, so it is hidden visually rather than unmounted.
const TOOL_PICKED = "invisible absolute [&_.fixed]:visible [&_[role=dialog]]:visible";

const PDF_PAGE_MS = 1000;
const PDF_FINISH_MS = 3000;

function quickReplies(language: string | null, reading: boolean, started: boolean, study = false): string[] {
  if (reading) return study ? ["Explain simply", "Give an everyday example", "Continue reading"] : ["Explain that", "Continue reading", "Recap so far"];
  const chosen = findLanguage(language);
  if (started) return study ? ["Quiz me", "Revise my weak topics"] : ["Continue where we stopped", "Recap so far", "Reset the memory"];
  if (chosen) return [chosen.startPrompt, "Tell me about this book first"];
  return [
    LANGUAGES[0].startPrompt,
    LANGUAGES[1].startPrompt,
    LANGUAGES[2].startPrompt,
    "Tell me about this book first",
  ];
}

interface SessionProps {
  language: string;
  engine: Provider;
  engines: Provider[];
  onEngine: (value: Provider) => void;
  onLanguage: (value: string) => void;
  onExit: () => void;
  initialLesson?: number;
  initialTeach?: string;
  initialQuiz?: boolean;
  resume?: AttemptRow;
  onLesson?: (lesson: number) => void;
}

export function BookSession({ bookId, onExit, ...rest }: SessionProps & { bookId: string; openAt?: number }) {
  const [book, setBook] = useState<Book | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);

  useNcertAdded((id) => {
    if (id === bookId) setVersion((n) => n + 1);
  });

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/books/${encodeURIComponent(bookId)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const data = (await res.json()) as Book;
        if (!cancelled) setBook(data);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [bookId, version]);

  if (failed) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="font-display text-2xl font-semibold text-ink">This book could not be opened.</p>
        <p className="text-base text-muted">Check your internet connection, then try again.</p>
        <Button variant="secondary" onClick={onExit} icon={<ArrowLeft size={18} aria-hidden />} className="mt-2">
          Back to books
        </Button>
      </div>
    );
  }

  if (!book) return <BookSkeleton onExit={onExit} />;

  return <Session key={rest.engine} book={book} onExit={onExit} {...rest} />;
}

function Session({
  book,
  language,
  engine,
  engines,
  onEngine,
  onLanguage,
  onExit,
  openAt,
  initialLesson,
  initialTeach,
  initialQuiz,
  resume,
  onLesson,
}: SessionProps & { book: Book; openAt?: number }) {
  const v = useVoxera(book, engine, language || null);
  const wideLayout = useMedia(WIDE);
  const [sidebar, setSidebarState] = useState(loadSidebar);
  const [sideDrawer, setSideDrawer] = useState(false);
  const [moreTools, setMoreToolsState] = useState(false);
  const [toolPicked, setToolPicked] = useState(false);
  const setMoreTools = (next: boolean | ((open: boolean) => boolean)) => {
    setToolPicked(false);
    setMoreToolsState(next);
  };
  const [resumeOffer, setResumeOffer] = useState<number | null>(null);
  const closeSideDrawer = useCallback(() => setSideDrawer(false), []);
  const wanted = initialLesson !== undefined && openAt === undefined ? initialLesson : undefined;
  const initialPos =
    wanted === undefined
      ? -1
      : book.chapters.reduce((best, _, i) => (best < 0 || Math.abs(lessonNumber(book, i) - wanted) < Math.abs(lessonNumber(book, best) - wanted) ? i : best), -1);
  const initial = initialPos >= 0 ? book.chapters[initialPos] : undefined;
  const [startNotice, setStartNotice] = useState(() =>
    wanted !== undefined && initialPos >= 0 && lessonNumber(book, initialPos) !== wanted
      ? `Lesson ${wanted} is not on this device yet, so this is the nearest one, lesson ${lessonNumber(book, initialPos)}.`
      : null,
  );
  const [visibleChapter, setVisibleChapter] = useState(initial?.index ?? 0);
  const setSidebar = (open: boolean) => {
    setSidebarState(open);
    try {
      localStorage.setItem(SIDEBAR_KEY, open ? "1" : "0");
    } catch {}
  };
  const toggleSidebar = () => (wideLayout ? setSidebar(!sidebar) : setSideDrawer((o) => !o));
  const jumped = useRef(false);
  const showPassage = v.showPassage;
  useEffect(() => {
    if (jumped.current || openAt === undefined) return;
    jumped.current = true;
    showPassage(openAt);
  }, [openAt, showPassage]);
  const [drawer, setDrawerState] = useState(loadDrawer);
  const [draft, setDraft] = useState("");
  const [textSize, setTextSize] = useState(loadTextSize);
  const [voiceFocus, setFocus] = useState(loadVoiceFocus);
  const [speed, setSpeed] = useState(loadSpeed);
  const [translating, setTranslating] = useState<number | null>(null);
  const [notesFor, setNotesFor] = useState<number | null>(null);
  const [pagesFor, setPagesFor] = useState<number | null>(null);
  const [notebookRequest, setNotebookRequest] = useState<{ tab: NotebookTab; id: number } | null>(null);
  const [notebookClose, setNotebookClose] = useState(0);
  const [searchRequest, setSearchRequest] = useState<{ query: string; id: number } | null>(null);
  const [view, setViewState] = useState<ReaderView>(loadView);
  const [textStart, setTextStart] = useState<number | undefined>(initial?.firstChunk);
  const chapterOf = (chunk: number) => book.chunks[chunk]?.chapterIndex ?? book.chapters[0]?.index ?? 0;
  const tutorChapter = chapterOf(v.ctx.position);
  const focusKey = v.focus ? v.focus.n : -1;
  const [follow, setFollow] = useState(() => ({
    tutor: tutorChapter,
    focus: focusKey,
    chapter: initial?.index ?? (v.focus ? chapterOf(v.focus.chunk) : tutorChapter),
  }));
  if (follow.tutor !== tutorChapter || follow.focus !== focusKey) {
    const chapter = follow.focus !== focusKey && v.focus ? chapterOf(v.focus.chunk) : tutorChapter;
    setFollow({ tutor: tutorChapter, focus: focusKey, chapter });
  }
  const ncertBook = book.ncert ? { ...book, ncert: book.ncert } : null;
  const teachable = Boolean(book.ncert && TEACH_SUBJECTS.includes(findNcertBook(book.ncert.code)?.subject ?? ""));
  const [teaching, setTeaching] = useState(() => Boolean(initialTeach && teachable));
  const teachOpen = teaching && teachable;
  const { boardHold } = v;
  useEffect(() => boardHold(teachOpen), [boardHold, teachOpen]);
  const boardOpen = v.board.open && Boolean(v.board.board) && !teachOpen;
  const fullAnswer = v.board.board?.source === "doubt" && v.doubtReply?.onBoard ? v.doubtReply.text : null;
  const [showAnswer, setShowAnswer] = useState(false);
  const [boardBig, setBoardBig] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const width = el.clientWidth;
      const height = el.clientHeight;
      setStage((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const layout = chooseBoardLayout(stage, boardBig);
  const iconActions = layout.compact || stage.width * (1 - layout.pagePct / 100) < 560 || layout.direction === "column";
  const [viewport, setViewport] = useState({ width: 1280, height: 800 });
  useEffect(() => {
    const read = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      setViewport((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    };
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  const sidebarShown = sidebar && showSidebar(viewport.width, { boardOpen, chatOpen: drawer, teachOpen });
  const chrome = chromeFor(viewport, boardOpen);
  const shortTeach = teachOpen && viewport.height < 500 && viewport.width > viewport.height;
  const rootRef = useRef<HTMLDivElement>(null);
  const fold = chrome.compactHeader || viewport.width < 640;
  const slots = compactHeaderSlots(viewport.width);
  const checkLayout = useRef(() => {});
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    let frame = 0;
    checkLayout.current = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const issues = layoutIssues({
          viewport: window.innerWidth,
          docWidth: document.documentElement.scrollWidth,
          rootWidth: rootRef.current?.scrollWidth ?? 0,
          rootClient: rootRef.current?.clientWidth,
          stage: stageRef.current ? stageRef.current.clientHeight : null,
        });
        if (issues.length > 0) console.warn(`[reader layout] ${issues.join("; ")}`, overflowing());
      });
    };
    const ro = new ResizeObserver(() => checkLayout.current());
    if (rootRef.current) ro.observe(rootRef.current);
    if (stageRef.current) ro.observe(stageRef.current);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, []);
  useEffect(() => checkLayout.current(), [boardOpen, chrome.compactHeader, fold, v.doubtReply?.status, drawer, sidebarShown, viewport]);
  const boardFromChunk = v.boardFrom?.chunk;
  const { showPassage: showBoardPassage } = v;
  useEffect(() => {
    if (boardFromChunk !== undefined && boardOpen) showBoardPassage(boardFromChunk);
  }, [boardFromChunk, boardOpen, showBoardPassage]);
  const typedDoubt = (text: string) => {
    if (teachOpen) {
      setTeaching(false);
      boardHold(false);
    }
    if (v.status === "idle" && book.kind === "textbook" && (text.trim().split(/\s+/).length >= 3 || text.includes("?"))) void v.explainTyped(text, "lesson", false, undefined, lessonIndex);
    else v.sendText(text, { detect: true });
  };
  const [composer, setComposer] = useState<NoteDraft | null>(null);
  const [undo, setUndo] = useState<MyNote | null>(null);
  const [jumpTo, setJumpTo] = useState<{ chapter: number; page: number; id: number } | null>(null);
  const pageRef = useRef<number | undefined>(undefined);
  const followChapter = useRef(follow.chapter);
  useEffect(() => {
    followChapter.current = follow.chapter;
  }, [follow.chapter]);
  const pdfRead = useRef<{ key: string; timer?: ReturnType<typeof setTimeout> }>({ key: "" });
  const markRead = v.markRead;
  const [pdfTotal, setPdfTotal] = useState(0);
  const onPdfPage = useCallback(
    (n: number, total: number) => {
      pageRef.current = n;
      setPdfTotal(total);
      const at = book.chapters.findIndex((c) => c.index === followChapter.current);
      if (at < 0 || total <= 0) return;
      const key = `${at}:${n}`;
      if (pdfRead.current.key === key) return;
      clearTimeout(pdfRead.current.timer);
      const chunk = pdfPageChunk(book.chapters[at], n, total);
      const last = n >= total;
      pdfRead.current = { key, timer: chunk < 0 ? undefined : setTimeout(() => markRead(chunk, last), last ? PDF_FINISH_MS : PDF_PAGE_MS) };
    },
    [book.chapters, markRead],
  );
  const showBook = ncertBook !== null && view === "book";
  const taughtChunk = v.focus?.chunk ?? -1;
  useEffect(() => {
    if (!showBook || taughtChunk < 0 || pdfTotal <= 0) return;
    const chapter = book.chapters.find((c) => c.index === followChapter.current);
    const page = chapter ? chunkPdfPage(chapter, taughtChunk, pdfTotal) : -1;
    if (page > 0 && page !== pageRef.current) setJumpTo({ chapter: followChapter.current, page, id: Date.now() });
  }, [book.chapters, pdfTotal, showBook, taughtChunk]);
  const setView = (next: ReaderView) => {
    if (next === "book" && view !== "book") setFollow((f) => ({ ...f, chapter: visibleChapter }));
    if (next === "text" && view !== "text") {
      const target = book.chapters.find((c) => c.index === follow.chapter);
      setTextStart(target && follow.chapter !== tutorChapter ? target.firstChunk : undefined);
    }
    setViewState(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {}
  };
  const openLessonAt = (chunk: number) => {
    v.notePlace(chunk, null);
    v.focusOn(chunk, true);
  };
  const pickLesson = (index: number) => {
    const target = book.chapters.find((c) => c.index === index);
    setFollow((f) => ({ ...f, chapter: index }));
    if (target) openLessonAt(target.firstChunk);
  };
  const live = v.status !== "idle" && v.status !== "connecting";
  const otherLanguage =
    v.ctx.language && v.ctx.language !== book.language
      ? v.ctx.language
      : language && language !== book.language
        ? language
        : book.language === "English"
          ? "Telugu"
          : "English";
  const insightLanguage = v.ctx.language ?? (language || book.language);

  useEffect(() => {
    setPlaybackSpeed(speed);
  }, [speed]);

  useEffect(() => {
    void fetch("/api/warm", { method: "POST", body: JSON.stringify({ engine }) }).catch(() => {});
  }, [engine]);

  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => addListening(STATS_TICK_S), STATS_TICK_S * 1000);
    return () => clearInterval(id);
  }, [live]);

  const finishedChapters = v.ctx.finishedChapters?.length ?? 0;
  useEffect(() => {
    if (finishedChapters > 0) markChapterFinished(book.id, finishedChapters);
  }, [book.id, finishedChapters]);

  useMediaSession({
    active: v.status !== "idle",
    title: book.title,
    artist: book.author,
    speaking: v.status === "speaking",
    onPlay: () => v.sendText("Continue reading", { detect: true }),
    onPause: v.interrupt,
    onStop: v.stop,
  });

  const onExtra = (chunk: number, action: PassageExtra, offset: number) => {
    const text = book.chunks[chunk]?.text ?? "";
    if (action === "save") {
      v.saveBookmark(chunk, offset);
      return;
    }
    if (action === "word") {
      const word = wordAt(text, offset);
      if (word) v.askAboutWord(chunk, word);
      return;
    }
    if (action === "share") {
      void sharePassage(book, text);
      return;
    }
    if (action === "note") {
      const spans = sentenceSpans(text);
      const span = spanAt(spans, offset);
      const quote = (span ? text.slice(span.start, span.end) : text.slice(offset, offset + 300)).trim();
      setComposer({ bookId: book.id, lesson: chapterOf(chunk), quote });
      return;
    }
    setTranslating(chunk);
  };

  const addLessonNote = () => {
    const index = book.chapters[lessonIndex]?.index ?? 0;
    setComposer({ bookId: book.id, lesson: index, ...(showBook && pageRef.current ? { page: pageRef.current } : {}) });
  };

  const openNote = (n: MyNote) => {
    const target = book.chapters.find((c) => c.index === n.lesson);
    if (!target) return;
    const probe = n.quote?.slice(0, 60);
    const chunk = probe ? book.chunks.findIndex((c) => c.chapterIndex === n.lesson && c.text.includes(probe)) : -1;
    if (showBook) {
      setFollow((f) => ({ ...f, chapter: n.lesson }));
      if (n.page) setJumpTo({ chapter: n.lesson, page: n.page, id: Date.now() });
    } else if (chunk >= 0) {
      v.showPassage(chunk);
    } else {
      setTextStart(target.firstChunk);
      v.focusOn(target.firstChunk, true);
    }
  };

  const whereLabel = (draft: NoteDraft) => {
    const position = book.chapters.findIndex((c) => c.index === draft.lesson);
    const chapter = book.chapters[position];
    if (!chapter) return book.title;
    return `Lesson ${lessonNumber(book, position)}: ${cleanLessonTitle(chapter.title)}${draft.page ? ` · page ${draft.page}` : ""}`;
  };

  const listenTo = (label: string, text: string) =>
    v.sendText(
      `[The listener asked to hear this ${label}. Read it aloud exactly as written, in its own language, then stop and wait without asking anything:]\n${text}`,
      { shown: `Listen: ${label}` },
    );

  useEffect(() => {
    setVoiceFocus(voiceFocus);
  }, [voiceFocus]);

  useEffect(() => {
    setVoiceProfile(loadProfile());
  }, []);

  useEffect(() => {
    setAssistantSpeaking(v.status === "speaking");
  }, [v.status]);

  const setDrawer = useCallback((open: boolean) => {
    setDrawerState(open);
    if (!isWide()) return;
    try {
      localStorage.setItem(DRAWER_KEY, open ? "1" : "0");
    } catch {
      return;
    }
  }, []);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawer(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer, setDrawer]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    typedDoubt(draft);
    setDraft("");
  };

  const [captions, setCaptions] = useState(loadCaptions);
  const [captionsFrom, setCaptionsFrom] = useState<{ id: string; offset: number } | null>(null);
  const lastEntry = v.entries.length > 0 ? v.entries[v.entries.length - 1] : null;
  const applyCaptions = (on: boolean) => {
    setCaptions(on);
    saveCaptions(on);
    setCaptionsFrom(on && lastEntry ? { id: lastEntry.id, offset: lastEntry.text.length } : null);
  };
  const latest = (() => {
    if (!captions || !lastEntry) return null;
    if (!captionsFrom || lastEntry.id !== captionsFrom.id) {
      const startIndex = captionsFrom ? v.entries.findIndex((e) => e.id === captionsFrom.id) : -1;
      return v.entries.length - 1 > startIndex ? lastEntry : null;
    }
    const fresh = lastEntry.text.slice(captionsFrom.offset).replace(/^\S*\s*/, "");
    return fresh ? { ...lastEntry, text: fresh } : null;
  })();
  const shownChapter = showBook ? follow.chapter : visibleChapter;
  const lessonIndex = Math.max(0, book.chapters.findIndex((c) => c.index === shownChapter));
  const reading = showBook && v.speaking ? book.chunks[v.speaking.chunk]?.text : undefined;
  const lesson = book.chapters[lessonIndex];
  const lessonNo = lessonNumber(book, lessonIndex);
  const lessonTotal = ncertLessons(book).total;
  useEffect(() => {
    if (book.ncert) recordProgress(book.id, lessonNo, 1, false);
  }, [book, lessonNo]);
  useEffect(() => onLesson?.(lessonNo), [onLesson, lessonNo]);
  const chapterFurthest = v.ctx.chapterFurthest;
  const finishedList = v.ctx.finishedChapters;
  useEffect(() => {
    if (!book.ncert) return;
    for (const r of chapterRecords({ chapterFurthest, finishedChapters: finishedList }, book.chapters)) {
      recordProgress(book.id, lessonNumber(book, r.index), r.furthest, r.finished);
    }
  }, [book, chapterFurthest, finishedList]);
  const spoken = v.speaking;
  useEffect(() => {
    if (!spoken) return;
    const text = book.chunks[spoken.chunk]?.text;
    if (text && spoken.end >= text.trimEnd().length - 1 && book.chapters.some((c) => c.lastChunk === spoken.chunk)) markRead(spoken.chunk, true);
  }, [spoken, book, markRead]);
  const [quizNote, setQuizNote] = useState<string | null>(null);
  const beginDrill = v.beginDrill;
  const startQuiz = useCallback(
    async (chapter: number) => {
      if (book.notes?.[chapter]?.quiz.length) {
        beginDrill("quiz", chapter);
        return;
      }
      setQuizNote("Getting your quiz ready…");
      try {
        const notes = await fetchNotes(book, chapter);
        if (!notes.quiz.length) throw new Error("empty");
        const items = notes.quiz.map((x) => ({ idea: x.q, chapter, q: x.q, a: x.a, ...(x.options ? { options: x.options, correct: x.correct } : {}) }));
        setQuizNote(null);
        beginDrill("quiz", chapter, items);
      } catch {
        setQuizNote("Could not prepare this quiz right now. Please try again in a moment.");
      }
    },
    [beginDrill, book],
  );
  const startCards = useCallback(
    async (chapter: number) => {
      if (book.notes?.[chapter]?.words?.length && beginDrill("cards", chapter)) return;
      setQuizNote("Getting your flashcards ready…");
      try {
        const notes = await fetchNotes(book, chapter);
        const words = notes.words.map((w) => ({ idea: w.term, chapter, term: w.term, q: w.term, a: w.meaning }));
        const asked = notes.quiz.map((x) => ({ idea: x.q, chapter, term: x.q, q: x.q, a: x.a }));
        const items = words.length ? words : asked;
        if (!items.length) throw new Error("empty");
        setQuizNote(null);
        beginDrill("cards", chapter, items);
      } catch {
        setQuizNote("Could not prepare flashcards for this lesson right now. Please try again in a moment.");
      }
    },
    [beginDrill, book],
  );
  const learnedUpTo = Math.max(-1, ...Object.keys(v.ctx.chapterFurthest ?? {}).map(Number).filter((n) => Number.isInteger(n)));
  const testLanguage = v.ctx.language ?? book.language;
  const startTest = useCallback(
    async (scope: TestScope) => {
      const chapters = testChapters(scope, lessonIndex, learnedUpTo, book.chapters.length);
      setQuizNote("Getting your test ready…");
      const key = `voxera:recent-test:${book.id}`;
      let recent: string[] = [];
      try {
        recent = JSON.parse(localStorage.getItem(key) ?? "[]") as string[];
      } catch {}
      type Fresh = { chapter?: number; q: string; a: string; options?: string[]; correct?: number };
      const toItem = (x: Fresh, chapter: number) => ({ idea: x.q, chapter, q: x.q, a: x.a, ...(x.options ? { options: x.options, correct: x.correct } : {}) });
      try {
        const fresh: Fresh[] = await fetch("/api/insights", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: "test", bookId: book.id, chapters, avoid: recent.slice(0, 40), language: testLanguage }),
        })
          .then(async (r) => (r.ok ? (((await r.json()) as { quiz?: Fresh[] }).quiz ?? []) : []))
          .catch(() => []);
        const items =
          fresh.length >= 5
            ? fresh.map((x) => toItem(x, chapters.includes(x.chapter ?? -1) ? (x.chapter as number) : chapters[0]))
            : pickTest(
                (await Promise.all(chapters.map((i) => fetchNotes(book, i).then((n) => n.quiz.map((x) => toItem(x, i))).catch(() => [])))).flat(),
                recent,
              );
        if (!items.length) throw new Error("empty");
        try {
          localStorage.setItem(key, JSON.stringify([...items.map((x) => x.q), ...recent].slice(0, 60)));
        } catch {}
        setQuizNote(null);
        beginDrill("test", chapters[0], items);
      } catch {
        setQuizNote("Could not prepare this test right now. Please try again in a moment.");
      }
    },
    [beginDrill, book, learnedUpTo, lessonIndex, testLanguage],
  );
  useEffect(() => {
    if (!quizNote || quizNote.endsWith("…")) return;
    const id = setTimeout(() => setQuizNote(null), 6000);
    return () => clearTimeout(id);
  }, [quizNote]);
  const quizOpened = useRef(false);
  useEffect(() => {
    if (!initialQuiz || initialPos < 0 || quizOpened.current) return;
    quizOpened.current = true;
    void startQuiz(initialPos);
  }, [initialQuiz, initialPos, startQuiz]);

  const resumed = useRef(false);
  const resumeAttempt = v.resumeAttempt;
  useEffect(() => {
    if (!resume || resumed.current) return;
    resumed.current = true;
    resumeAttempt(resume);
  }, [resume, resumeAttempt]);
  const goToLesson = (chapter: number) => {
    v.endDrill();
    pickLesson(Math.max(0, chapter));
  };
  const chipReply = (text: string) => {
    if (v.status !== "idle" || book.kind !== "textbook") return v.sendText(text, { detect: true });
    if (text === "Explain simply") return void v.explainTyped("Explain this part of the lesson simply.", "lesson", false, undefined, lessonIndex);
    if (text === "Give an everyday example") return void v.explainTyped("Give an everyday example for this part of the lesson.", "lesson", false, undefined, lessonIndex);
    if (text === "Quiz me") return void startQuiz(shownChapter);
    if (text === "Revise my weak topics") return v.beginDrill("revise", 0);
    if (text === "Continue where we stopped") {
      v.showPassage(v.ctx.position);
      setResumeOffer(v.ctx.position);
      return;
    }
    v.sendText(text, { detect: true });
  };
  const lessonsOpen = wideLayout ? sidebarShown : sideDrawer;
  const menuReplies = v.choices.length > 0 ? v.choices : quickReplies(v.ctx.language, v.narrating, v.ctx.furthestRead >= 0, book.kind === "textbook");
  const { teachSay, teachNote, teachListen } = v;
  const { viewListen } = v;
  const voiceView = useRef<(heard: string) => boolean>(() => false);
  useEffect(() => {
    voiceView.current = (heard) => {
      const cmd = parseViewCommand(heard);
      if (cmd === "teach" && teachable) {
        setTeaching(true);
        return true;
      }
      if ((cmd === "book" && ncertBook) || cmd === "text") {
        setView(cmd);
        return true;
      }
      return false;
    };
  });
  useEffect(() => {
    viewListen((heard) => voiceView.current(heard));
    return () => viewListen(null);
  }, [viewListen]);
  const { pageListen } = v;
  const voicePage = useRef<(page: number) => number>(() => -1);
  useEffect(() => {
    voicePage.current = (page) => {
      const chapter = book.chapters.find((c) => c.index === followChapter.current);
      if (!chapter || !showBook || pdfTotal <= 0 || page > pdfTotal) return -1;
      setJumpTo({ chapter: followChapter.current, page, id: Date.now() });
      return page <= 1 ? chapter.firstChunk : Math.min(chapter.lastChunk, Math.max(chapter.firstChunk, pdfPageChunk(chapter, page - 1, pdfTotal) + 1));
    };
  });
  useEffect(() => {
    pageListen((page) => voicePage.current(page));
    return () => pageListen(null);
  }, [pageListen]);
  const { actionListen } = v;
  const voiceAction = useRef<(a: AppAction) => AppActionResult>(() => ({ ok: false, message: "Not ready yet." }));
  useEffect(() => {
    const lessonAt = (i: number): AppActionResult => {
      const target = book.chapters[i];
      if (!target) return { ok: false, message: `This book has ${book.chapters.length} lessons.` };
      goToLesson(target.index);
      return { ok: true, message: `Lesson ${lessonNumber(book, i)}: ${cleanLessonTitle(target.title)}.` };
    };
    const lessonName = (i: number) => lessonNumber(book, i);
    voiceAction.current = (a) => {
      switch (a.action) {
        case "test": {
          const chapters = testChapters(a.scope, lessonIndex, learnedUpTo, book.chapters.length);
          void startTest(a.scope);
          const span = chapters.length > 1 ? `lessons ${lessonName(chapters[0])} to ${lessonName(chapters[chapters.length - 1])}` : `lesson ${lessonName(chapters[0] ?? lessonIndex)}`;
          return { ok: true, message: `Getting a test ready on ${span}.` };
        }
        case "quiz":
          void startQuiz(shownChapter);
          return { ok: true, message: `Getting a quiz ready on lesson ${lessonNo}.` };
        case "flashcards":
          void startCards(shownChapter);
          return { ok: true, message: `Getting flashcards ready for lesson ${lessonNo}.` };
        case "revise":
          return v.beginDrill("revise", 0)
            ? { ok: true, message: "Started revising your weak topics." }
            : { ok: false, message: "There are no weak topics to revise yet." };
        case "open_notebook": {
          if (book.kind !== "textbook" && a.tab !== "saved" && a.tab !== "study") return { ok: false, message: "This book's notebook only has chapters and saved lines." };
          setNotebookRequest((r) => ({ tab: a.tab, id: (r?.id ?? 0) + 1 }));
          const names: Record<NotebookTab, string> = { notes: "your notes", study: "your study notes", doubts: "your doubts", progress: "your progress", tests: "your tests", saved: "your saved lines" };
          return { ok: true, message: `Opened ${names[a.tab]}.` };
        }
        case "close_panel":
          setNotebookClose((n) => n + 1);
          setNotesFor(null);
          setPagesFor(null);
          return { ok: true, message: "Closed." };
        case "view":
          if (a.view === "teach") {
            if (!teachable) return { ok: false, message: "Teaching mode is not available for this book." };
            setTeaching(true);
            return { ok: true, message: "Teaching mode is on." };
          }
          if (a.view === "fullscreen") {
            if (!ncertBook) return { ok: false, message: "Full-screen pages are only for textbooks." };
            setPagesFor(follow.chapter);
            return { ok: true, message: "Showing the pages full screen." };
          }
          if (a.view === "book" && !ncertBook) return { ok: false, message: "The original book pages are not available here." };
          setTeaching(false);
          setView(a.view);
          return { ok: true, message: a.view === "book" ? "Showing the book." : "Showing the text." };
        case "lesson":
          return lessonAt(a.number - 1);
        case "next_lesson":
          return lessonIndex + 1 < book.chapters.length ? lessonAt(lessonIndex + 1) : { ok: false, message: "This is the last lesson." };
        case "previous_lesson":
          return lessonIndex > 0 ? lessonAt(lessonIndex - 1) : { ok: false, message: "This is the first lesson." };
        case "captions":
          applyCaptions(a.on);
          return { ok: true, message: a.on ? "Captions are on." : "Captions are off." };
        case "search":
          if (!a.query.trim()) return { ok: false, message: "What should I search for?" };
          setSearchRequest((r) => ({ query: a.query.trim(), id: (r?.id ?? 0) + 1 }));
          return { ok: true, message: `Searching for ${a.query.trim()}.` };
      }
    };
  });
  useEffect(() => {
    actionListen((a) => voiceAction.current(a));
    return () => actionListen(null);
  }, [actionListen]);
  const teachVoice = useMemo(() => ({ live, say: teachSay, note: teachNote, listen: teachListen }), [live, teachSay, teachNote, teachListen]);
  const teachLang = (v.ctx.language ?? book.language) === "Hindi" ? "hi" : "en";

  return (
    <div ref={rootRef} className="flex h-dvh min-w-0 flex-col overflow-x-clip">
      <header className="relative z-20 shrink-0 border-b border-line/70 bg-surface/95 pt-[env(safe-area-inset-top)] backdrop-blur-sm">
        <div className={cx("flex min-w-0 items-center gap-x-2 gap-y-1 px-1.5 sm:gap-x-3 sm:px-4 lg:px-5", chrome.compactHeader ? "flex-nowrap py-0.5" : "flex-wrap py-1.5 sm:py-2")}>
          <Button
            variant="ghost"
            onClick={onExit}
            title="Back to books"
            aria-label="Back to books"
            icon={<ArrowLeft size={20} aria-hidden />}
            className="px-2.5 text-muted hover:text-ink max-sm:w-11 max-sm:px-0 sm:px-3"
          >
            <span className="max-sm:sr-only">Back</span>
          </Button>
          <span aria-hidden className="h-8 w-px bg-line max-sm:hidden" />
          <div className={cx("min-w-0 flex-1 sm:basis-48", chrome.compactHeader && ncertBook && !slots.title && "invisible")}>
            <h1 lang={book.lang} className={cx("font-display truncate font-semibold leading-tight text-ink", chrome.compactHeader ? "text-base" : "text-[1.0625rem] sm:text-xl")}>
              {book.title}
            </h1>
            {lesson && !chrome.compactHeader && (
              <p className="mt-0.5 truncate text-[0.8125rem] text-muted sm:text-sm">
                <span className="font-semibold text-violet-strong">
                  Lesson {lessonNo} of {lessonTotal}
                </span>
                <span className={cx(ncertBook && "max-sm:hidden")}>
                  <span aria-hidden className="mx-1.5 text-line">
                    ●
                  </span>
                  <span lang={book.lang}>{cleanLessonTitle(lesson.title)}</span>
                </span>
              </p>
            )}
          </div>
          {chrome.compactHeader && ncertBook && (
            <>
              <button
                type="button"
                onClick={toggleSidebar}
                aria-expanded={lessonsOpen}
                aria-label={`Lesson ${lessonNo} of ${lessonTotal}. Show all lessons`}
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2 text-sm font-semibold text-ink hover:bg-soft"
              >
                <ListOrdered size={18} aria-hidden className="text-violet-strong" />
                Lesson {lessonNo}
                <ChevronDown size={16} aria-hidden className="text-muted" />
              </button>
              <SegmentedTabs
                label="Show the book as"
                value={view}
                onChange={setView}
                className="shrink-0 [&_[aria-checked=true]]:text-violet-strong [&_[aria-checked=true]]:ring-violet/35"
                options={[
                  { value: "book", label: "Book", title: "The original NCERT pages" },
                  { value: "text", label: "Text", title: "Plain text that highlights each word as it is read" },
                ]}
              />
              {teachable && slots.teachInRow && (
                <Button
                  variant="ghost"
                  onClick={() => setTeaching((t) => !t)}
                  aria-pressed={teaching}
                  title="A teacher's board that explains this lesson step by step"
                  icon={<GraduationCap size={18} aria-hidden />}
                  className={cx("shrink-0 whitespace-nowrap px-2.5", teaching ? "bg-violet-soft text-violet-strong hover:bg-violet-soft" : "text-muted hover:text-ink")}
                >
                  Teach me
                </Button>
              )}
            </>
          )}
          {fold && (
          <Button
            variant="ghost"
            onClick={() => setMoreTools((o) => !o || toolPicked)}
            aria-expanded={moreTools && !toolPicked}
            aria-label={moreTools && !toolPicked ? "Hide reading tools" : "Reading tools: Search, Notes, Settings"}
            title="Reading tools: Search, Notes and Settings"
            icon={moreTools && !toolPicked ? <X size={20} aria-hidden /> : <MoreHorizontal size={22} aria-hidden />}
            className={cx("shrink-0 px-2.5 text-muted hover:text-ink max-sm:w-11 max-sm:px-0", moreTools && !toolPicked && "bg-violet-soft text-violet-strong")}
          >
            <span className="max-sm:sr-only">Tools</span>
          </Button>
          )}

          <div
            role="toolbar"
            aria-label="Reading tools"
            onClickCapture={(e) => {
              const target = e.target as HTMLElement;
              if (moreTools && fold && target.closest("button") && !target.closest("[role=dialog]")) setToolPicked(true);
            }}
            className={cx(
              "ml-auto flex shrink-0 items-center gap-0.5",
              fold ? (moreTools ? FOLD_PANEL : "hidden") : "",
              moreTools && toolPicked && fold && TOOL_PICKED,
            )}
          >
            <Button
              variant="ghost"
              onClick={toggleSidebar}
              title="List of lessons"
              aria-expanded={lessonsOpen}
              icon={<ListOrdered size={20} aria-hidden />}
              className={cx("px-2.5 max-sm:hidden sm:px-3", chrome.compactHeader && "hidden", lessonsOpen && "bg-violet-soft text-violet-strong hover:bg-violet-soft hover:text-violet-strong")}
            >
              Lessons
            </Button>
            {chrome.compactHeader && teachable && !slots.teachInRow && (
              <Button
                variant="ghost"
                onClick={() => {
                  setTeaching((t) => !t);
                  setMoreTools(false);
                }}
                aria-pressed={teaching}
                title="A teacher's board that explains this lesson step by step"
                icon={<GraduationCap size={20} aria-hidden />}
                className={cx("px-2.5 sm:px-3", teaching && "bg-violet-soft text-violet-strong hover:bg-violet-soft")}
              >
                Teach me
              </Button>
            )}
            {chrome.compactHeader && showBook && (
              <Button variant="ghost" onClick={() => setPagesFor(follow.chapter)} title="Show the pages full screen" icon={<Maximize2 size={20} aria-hidden />} className="px-2.5 sm:px-3">
                Full screen
              </Button>
            )}
            {chrome.compactHeader &&
              !v.ctx.drill &&
              menuReplies.map((text) => (
                <Button
                  key={text}
                  variant="ghost"
                  onClick={() => {
                    setMoreTools(false);
                    chipReply(text);
                  }}
                  className="px-2.5 text-left"
                >
                  {text}
                </Button>
              ))}
            <SearchPanel request={searchRequest} closeId={notebookClose} bookId={book.id} reading={v.ctx} onOpenPassage={v.showPassage} textbook={book.kind === "textbook"} />
            <div>
              <button
                type="button"
                onClick={addLessonNote}
                title="Write a note about this lesson"
                aria-label="Add a note"
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-btn px-2.5 text-sm font-semibold text-ink transition-colors hover:bg-soft active:translate-y-px sm:px-3"
              >
                <NotebookPen size={20} aria-hidden="true" />
                <span className="hidden sm:inline">Add note</span>
              </button>
            </div>
            <Notebook
              current={shownChapter}
              onAddNote={addLessonNote}
              onOpenNote={openNote}
              request={notebookRequest}
              closeId={notebookClose}
              book={book}
              furthestRead={v.ctx.furthestRead}
              language={insightLanguage}
              bookmarks={v.ctx.bookmarks ?? []}
              checks={v.ctx.checks ?? []}
              learner={v.ctx.learner ?? null}
              onListen={(title, text) => listenTo(`summary of ${title}`, text)}
              onOpenPassage={v.showPassage}
              onDeleteBookmark={v.deleteBookmark}
              onNotes={setNotesFor}
              onQuiz={(chapter) => void startQuiz(chapter)}
              onCards={(chapter) => void startCards(chapter)}
              onTest={(scope) => void startTest(scope)}
              onRevise={() => v.beginDrill("revise", 0)}
              doubts={v.ctx.doubts ?? []}
              tests={v.ctx.tests ?? []}
            />
            <SettingsMenu
              textSize={textSize}
              level={v.ctx.level}
              spoilerGuard={v.ctx.spoilerGuard}
              guided={v.ctx.guided}
              answerLength={v.ctx.answerLength ?? "brief"}
              pace={v.ctx.pace ?? "normal"}
              onAnswerLength={v.setAnswerLength}
              speed={speed}
              onSpeed={(value) => {
                setSpeed(value);
                saveSpeed(value);
              }}
              kids={v.ctx.kids ?? false}
              onKids={v.setKids}
              onPace={v.setPace}
              onGuided={v.setGuided}
              onTextSize={(value) => {
                setTextSize(value);
                saveTextSize(value);
              }}
              onLevel={v.setLevel}
              onSpoilerGuard={v.setSpoilerGuard}
              onReset={v.resetConversation}
              engine={engine}
              engines={engines}
              onEngine={onEngine}
              voiceFocus={voiceFocus}
              onVoiceFocus={(value) => {
                setFocus(value);
                saveVoiceFocus(value);
              }}
            />
            <span className="contents [&>div>button]:hidden">
              <ShortcutsHelp />
            </span>
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {wideLayout && sidebarShown && (
          <aside aria-label="Lessons" className="w-[19rem] shrink-0 border-r border-line/70 bg-surface">
            <BookSidebar
                book={book}
                furthestRead={v.ctx.furthestRead}
                current={shownChapter}
                bookmarks={v.ctx.bookmarks ?? []}
                onChapter={openLessonAt}
                onPassage={v.showPassage}
                onClose={() => setSidebar(false)}
                variant="panel"
            />
          </aside>
        )}
        {!wideLayout && (
          <Drawer open={sideDrawer} onClose={closeSideDrawer} label="Lessons">
            <BookSidebar
                book={book}
                furthestRead={v.ctx.furthestRead}
                current={shownChapter}
                bookmarks={v.ctx.bookmarks ?? []}
                onChapter={(chunk) => {
                  openLessonAt(chunk);
                  closeSideDrawer();
                }}
                onPassage={(chunk) => {
                  v.showPassage(chunk);
                  closeSideDrawer();
                }}
                onClose={closeSideDrawer}
                variant="drawer"
            />
          </Drawer>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          {ncertBook && !chrome.compactHeader && (
            <div className="flex min-w-0 items-center gap-1.5 px-2 py-2 sm:gap-3 sm:px-4 lg:px-5">
              <button
                type="button"
                onClick={toggleSidebar}
                aria-expanded={lessonsOpen}
                aria-label={`Lesson ${lessonNo} of ${lessonTotal}: ${lesson ? cleanLessonTitle(lesson.title) : ""}. Show all lessons`}
                className={cx("flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-[22px] border border-line/80 bg-surface py-1 pl-3 pr-2.5 text-left shadow-raise transition-colors hover:border-violet/50 sm:hidden", teachable && "max-[480px]:min-w-fit")}
              >
                <ListOrdered size={18} aria-hidden className={cx("shrink-0 text-violet-strong", teachable && "max-[480px]:hidden")} />
                <span lang={book.lang} className={cx("line-clamp-2 min-w-0 flex-1 text-[0.875rem] font-semibold leading-tight text-ink", teachable && "max-[480px]:hidden")}>
                  {lesson ? cleanLessonTitle(lesson.title) : "Lessons"}
                </span>
                {teachable && <span className="flex-1 whitespace-nowrap text-[0.875rem] font-semibold text-ink min-[481px]:hidden">Lesson {lessonNo}</span>}
                <ChevronDown size={18} aria-hidden className="shrink-0 text-muted" />
              </button>
              <LessonPicker book={book} chapter={shownChapter} onChapter={pickLesson} className="min-w-0 flex-1 max-sm:hidden max-lg:[&>button]:hidden" />
              <SegmentedTabs
                label="Show the book as"
                value={view}
                onChange={setView}
                className="ml-auto shrink-0 [&_[aria-checked=true]]:text-violet-strong [&_[aria-checked=true]]:ring-violet/35"
                options={[
                  { value: "book", label: "Book", title: "The original NCERT pages", icon: <BookOpen size={16} aria-hidden className="max-lg:hidden" /> },
                  { value: "text", label: "Text", title: "Plain text that highlights each word as it is read", icon: <AlignLeft size={16} aria-hidden className="max-lg:hidden" /> },
                ]}
              />
              {teachable && (
                <Button
                  variant="ghost"
                  onClick={() => setTeaching((t) => !t)}
                  aria-pressed={teaching}
                  title="A teacher's board that explains this lesson step by step"
                  icon={<GraduationCap size={18} aria-hidden />}
                  className={cx("shrink-0 whitespace-nowrap px-2.5 max-[400px]:w-11 max-[400px]:px-0 sm:px-3", teaching ? "bg-violet-soft text-violet-strong hover:bg-violet-soft" : "text-muted hover:text-ink")}
                >
                  <span className="max-[400px]:sr-only">Teach me</span>
                </Button>
              )}
              <Button
                variant="ghost"
                onClick={() => setPagesFor(follow.chapter)}
                title="Show the pages full screen"
                aria-label="Full screen"
                aria-hidden={!showBook || undefined}
                tabIndex={showBook ? undefined : -1}
                disabled={!showBook}
                icon={<Maximize2 size={18} aria-hidden />}
                className={cx("shrink-0 px-2.5 text-muted hover:text-ink max-sm:hidden max-lg:w-11 max-lg:px-0 lg:px-3", !showBook && "invisible")}
              >
                <span className="max-lg:sr-only">Full screen</span>
              </Button>
            </div>
          )}
          {resumeOffer !== null && (
            <p role="status" className="mx-2 mb-2 flex items-center gap-2 rounded-btn bg-soft py-1 pl-3 pr-1 text-sm text-ink sm:mx-4 lg:mx-5">
              <span className="min-w-0 flex-1 truncate">This is where you stopped.</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setResumeOffer(null);
                  v.askAboutPassage(resumeOffer, "read", 0);
                }}
                className="shrink-0"
              >
                Read aloud
              </Button>
              <button type="button" onClick={() => setResumeOffer(null)} aria-label="Dismiss" className="inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-surface/60">
                <X size={16} aria-hidden />
              </button>
            </p>
          )}
          {startNotice && (
            <p role="status" className="mx-2 mb-2 flex items-center gap-2 rounded-btn bg-soft py-1 pl-3 pr-1 text-sm text-ink sm:mx-4 lg:mx-5">
              <span className="min-w-0 flex-1">{startNotice}</span>
              <button type="button" onClick={() => setStartNotice(null)} aria-label="Dismiss" className="inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-surface/60">
                <X size={16} aria-hidden />
              </button>
            </p>
          )}
          <div ref={stageRef} style={{ minHeight: stageMinHeight(boardOpen, layout.direction) }} className={cx("flex min-w-0 flex-1", boardOpen && layout.direction === "column" && "flex-col")}>
          <div
            className={cx("relative flex min-h-0 min-w-0 flex-col overflow-hidden", boardOpen ? "flex-none" : "flex-1", teachOpen && "max-lg:hidden")}
            style={boardOpen ? { flexBasis: `${layout.pagePct}%` } : undefined}
          >
          {showBook && ncertBook ? (
            <ChapterPdf
              book={ncertBook}
              chapter={follow.chapter}
              className="min-h-0 flex-1"
              onPage={onPdfPage}
              fitColumn={boardOpen}
              hideBar={chrome.hidePageBar || chrome.compactHeader || Boolean(v.ctx.drill)}
              scrollTo={jumpTo && jumpTo.chapter === follow.chapter ? jumpTo : undefined}
            />
          ) : (
          <div className={cx("min-h-0 flex-1 px-3 sm:px-6 lg:px-20", chrome.compactHeader ? "pb-1" : "pb-3", !ncertBook && "pt-3")}>
            <BookPages
              book={book}
              cited={v.cited}
              focus={v.focus}
              position={v.ctx.position}
              next={nextStart(v.ctx)}
              readingCount={v.narrating ? v.ctx.lastBlockSize : 0}
              speaking={v.speaking}
              furthestRead={v.ctx.furthestRead}
              scale={scaleOf(textSize)}
              onMarkRead={v.markReadHere}
              onPageRead={v.markRead}
              onAsk={v.askAboutPassage}
              onChapter={setVisibleChapter}
              onExtra={onExtra}
              startChunk={textStart}
            />
          </div>
          )}
          </div>
          {boardOpen && (
            <div className={cx("flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-line/70", layout.direction === "column" ? "border-t" : "border-l", layout.compact ? "gap-1 p-1.5" : "gap-2 p-2 sm:p-3")}>
              <div className="flex items-center justify-between gap-1">
                <div className="flex min-w-0 items-center gap-2">
                  {!layout.compact && <p className="min-w-0 truncate text-sm font-semibold text-muted">On the board{v.board.board ? ` · ${v.board.board.title}` : ""}</p>}
                  {v.boardFrom && (
                    <button
                      type="button"
                      onClick={() => v.showPassage(v.boardFrom!.chunk)}
                      className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-violet-soft px-3 text-sm font-semibold text-violet-strong hover:brightness-95"
                    >
                      {v.boardFrom.page ? `From page ${v.boardFrom.page}` : `From passage ${v.boardFrom.chunk + 1}`}
                    </button>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  {layout.direction === "column" && (
                    <BoardAction compact={iconActions} label={boardBig ? "Bigger page" : "Bigger board"} pressed={boardBig} onClick={() => setBoardBig((x) => !x)} icon={boardBig ? <Minimize2 size={18} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />} />
                  )}
                  {v.board.board?.source === "doubt" && v.status === "idle" && v.board.shown < v.board.board.lines.length && (
                    <BoardAction compact={iconActions} label={v.boardPaused ? "Play" : "Pause"} pressed={v.boardPaused} onClick={() => v.setBoardPaused((p) => !p)} icon={v.boardPaused ? <Play size={18} aria-hidden="true" /> : <Pause size={18} aria-hidden="true" />} />
                  )}
                  {fullAnswer && (
                    <BoardAction compact={iconActions} label={showAnswer ? "Hide full answer" : "Read full answer"} pressed={showAnswer} onClick={() => setShowAnswer((x) => !x)} icon={<FileText size={18} aria-hidden="true" />} />
                  )}
                  <BoardAction compact={iconActions} label="Close board" onClick={v.boardClose} icon={<X size={18} aria-hidden="true" />} />
                </div>
              </div>
              {fullAnswer && showAnswer && (
                <p className="max-h-[35%] shrink-0 overflow-y-auto overflow-x-hidden whitespace-pre-line rounded-xl border border-line bg-surface px-4 py-3 text-base text-ink">{fullAnswer}</p>
              )}
              <div className="flex min-h-0 flex-1 flex-col">
                <Whiteboard embedded hideHeaderClose state={v.board} onNext={v.boardNext} onRepeat={v.boardRepeat} onWhy={v.boardWhy} onTry={v.boardTry} onClose={v.boardClose} />
              </div>
            </div>
          )}
          {teaching && teachable && book.ncert && (
            <aside aria-label="Teach me" className="flex min-h-0 w-full flex-col lg:w-[30rem] lg:shrink-0 lg:border-l lg:border-line/70">
              <TeachingBoard code={book.ncert.code} lesson={lessonNo} lang={teachLang} voice={teachVoice} initialUnit={initialTeach} onClose={() => setTeaching(false)} />
            </aside>
          )}
          </div>
          {reading && v.speaking && !chrome.compactDock && !teachOpen && !boardOpen && (
            <div className="mx-2 mb-2 flex items-center gap-2 rounded-btn bg-speak px-3 py-1.5 shadow-raise sm:mx-4 sm:px-4 lg:mx-5">
              <p lang={book.lang} className="line-clamp-2 min-w-0 flex-1 text-sm text-speak-ink sm:text-base">
                <span className="mr-1.5 font-semibold">Reading:</span>
                {v.speaking.word ? (
                  <>
                    {reading.slice(v.speaking.start, v.speaking.word.start)}
                    <mark className="rounded bg-violet px-0.5 text-on-accent">{reading.slice(v.speaking.word.start, v.speaking.word.end)}</mark>
                    {reading.slice(v.speaking.word.end, v.speaking.end)}
                  </>
                ) : (
                  reading.slice(v.speaking.start, v.speaking.end)
                )}
              </p>
              <Button variant="ghost" size="sm" onClick={() => setView("text")} className="shrink-0">
                Show in text
              </Button>
            </div>
          )}

          {!shortTeach && <AssistantDock
            status={v.status}
            engine={engine}
            muted={v.muted}
            latest={latest}
            captions={captions}
            onCaptions={applyCaptions}
            message={v.error ?? v.notice}
            reply={(boardOpen || teachOpen) && v.doubtReply?.onBoard && v.doubtReply.status !== "loading" && v.doubtReply.status !== "busy" ? null : v.doubtReply}
            onRetryReply={v.retryDoubt}
            onCloseReply={v.closeDoubtReply}
            isError={Boolean(v.error)}
            compact={chrome.compactDock || (boardOpen && layout.compact) || Boolean(v.ctx.drill)}
            replies={v.ctx.drill ? [] : v.choices.length > 0 ? v.choices : !chrome.chips || teachOpen || boardOpen || v.status === "speaking" ? [] : menuReplies}
            onDismissMessage={v.dismissMessage}
            language={v.ctx.language ?? ""}
            getLevel={v.getLevel}
            onStart={() => void v.start({ greet: true })}
            onToggleMute={v.toggleMute}
            onInterrupt={v.interrupt}
            onEnd={v.stop}
            sleep={v.sleep}
            showSleep={book.kind !== "textbook"}
            onSleep={v.setSleep}
            onReply={chipReply}
            onAsk={typedDoubt}
            onLanguage={(value) => {
              onLanguage(value);
              v.setLanguage(value || null);
            }}
            hasHistory={v.entries.length > 0}
            conversationOpen={drawer}
            onToggleConversation={() => setDrawer(!drawer)}
            onShowBoard={v.board.board && !boardOpen && !teachOpen && !v.ctx.drill ? v.boardShow : undefined}
          />}
        </div>

        {drawer && (
          <button
            type="button"
            aria-label="Close chat"
            onClick={() => setDrawer(false)}
            className="fixed inset-0 z-30 cursor-default bg-[rgb(var(--shade)/0.35)] lg:hidden"
          />
        )}
        <aside
          aria-label="Chat with the teacher"
          inert={!drawer}
          className={`fixed inset-x-0 bottom-0 z-40 h-[70dvh] overflow-hidden rounded-t-[22px] border-t border-line/70 bg-surface shadow-pop transition-transform duration-300 ease-out lg:static lg:z-auto lg:h-auto lg:shrink-0 lg:translate-y-0 lg:rounded-none lg:border-t-0 lg:shadow-none lg:transition-[width] ${
            drawer ? "translate-y-0 lg:w-[25rem] lg:border-l lg:border-line/70" : "pointer-events-none translate-y-full lg:w-0"
          }`}
        >
          <div className="flex h-full flex-col pb-[env(safe-area-inset-bottom)] lg:w-[25rem] lg:pb-0">
            <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-line lg:hidden" />
            <SheetHeader title="Chat with the teacher" hint="Everything you and the teacher said" onClose={() => setDrawer(false)} />
            <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-5">
              <Transcript
                entries={v.entries}
                onOpenPassage={(chunk) => {
                  v.focusOn(chunk, true);
                  if (!isWide()) setDrawer(false);
                }}
              />
            </div>
            <div className="border-t border-line px-4 py-3 sm:px-5 lg:hidden">
              <form onSubmit={submit} className="flex items-center gap-2">
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={2000}
                  placeholder="Type your doubt here"
                  aria-label="Ask a doubt"
                  className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-soft px-4 text-base text-ink transition-colors placeholder:text-muted focus:border-violet focus:bg-surface"
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || v.status === "connecting"}
                  aria-label="Send"
                  title="Send"
                  className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-violet text-on-accent transition hover:bg-violet-strong active:scale-95 disabled:opacity-40"
                >
                  <ArrowUp size={20} aria-hidden />
                </button>
              </form>
              <p className="mt-2 text-sm text-muted">The teacher answers out loud.</p>
            </div>
          </div>
        </aside>
      </div>
      {v.ctx.drill && (
        <DrillCard
          key={`${v.ctx.drill.kind}:${v.ctx.drill.run ?? 0}`}
          drill={v.ctx.drill}
          onPick={v.answerOption}
          onSelf={v.markSelf}
          onText={v.answerText}
          onClose={v.endDrill}
          onPause={v.pauseDrill}
          onDoubt={v.askTestDoubt}
          explanation={v.explaining ? "Working out an explanation…" : v.explained}
          onGoToLesson={goToLesson}
          currentLesson={lessonIndex}
          lessonTitle={(() => {
            const c = book.chapters[v.ctx.drill?.items[0]?.chapter ?? -1];
            return c ? cleanLessonTitle(c.title) : undefined;
          })()}
          voice={v.status === "idle" ? "off" : v.status === "connecting" ? "thinking" : v.status}
          spoken={[...v.entries].reverse().find((e) => e.role === "assistant")?.text ?? ""}
          onAgain={() => {
            const d = v.ctx.drill!;
            v.beginDrill(d.kind, d.items[0]?.chapter ?? 0, d.kind === "quiz" || d.kind === "cards" ? d.items : undefined);
          }}
        />
      )}
      {quizNote && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[70] flex justify-center px-3">
          <div role="status" className="pointer-events-auto rounded-btn bg-ink px-4 py-3 text-[0.95rem] font-medium text-bg shadow-pop">
            {quizNote}
          </div>
        </div>
      )}
      {composer && (
        <NoteComposer
          key={composer.quote ?? composer.page ?? "new"}
          draft={composer}
          where={whereLabel(composer)}
          onClose={() => setComposer(null)}
          onDeleted={setUndo}
        />
      )}
      {undo && <UndoToast message="Note deleted." onUndo={() => saveNote(undo)} onDone={() => setUndo(null)} />}
      {pagesFor !== null && book.ncert && (
        <OriginalPages book={{ ...book, ncert: book.ncert }} chapter={pagesFor} onChapter={setPagesFor} onClose={() => setPagesFor(null)} />
      )}
      {notesFor !== null && (
        <StudyNotes
          key={notesFor}
          book={book}
          chapter={notesFor}
          onChapter={setNotesFor}
          onClose={() => setNotesFor(null)}
          onListen={(title, text) => listenTo(title, text)}
          language={v.ctx.language}
          onQuiz={(chapter, notes) => {
            setNotesFor(null);
            v.beginDrill(
              "quiz",
              chapter,
              notes.quiz.map((x) => ({ idea: x.q, chapter, q: x.q, a: x.a, ...(x.options ? { options: x.options, correct: x.correct } : {}) })),
            );
          }}
        />
      )}
      {translating !== null && (
        <TranslationPanel
          book={book}
          chunk={translating}
          language={otherLanguage}
          onListen={(text) => {
            listenTo(`passage ${translating + 1} in ${otherLanguage}`, text);
            setTranslating(null);
          }}
          onClose={() => setTranslating(null)}
        />
      )}
    </div>
  );
}

function BookSkeleton({ onExit }: { onExit: () => void }) {
  return (
    <div className="flex h-dvh flex-col" aria-busy="true" aria-label="Opening the book">
      <header className="flex items-center gap-3 border-b border-line/70 bg-surface px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4 lg:px-5">
        <Button variant="ghost" onClick={onExit} title="Back to books" icon={<ArrowLeft size={20} aria-hidden />} className="px-2.5 text-muted hover:text-ink sm:px-3">
          Back
        </Button>
        <div className="flex flex-col gap-2">
          <div className="skeleton h-4 w-48 rounded-full" />
          <div className="skeleton h-3 w-64 max-w-[55vw] rounded-full" />
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col px-6 pb-6 pt-3 sm:px-16">
        <p className="mx-auto mb-3 w-full max-w-5xl text-base text-muted">Opening the book…</p>
        <div className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 overflow-hidden rounded-lg border border-paper-line bg-paper shadow-spread">
          {[0, 1].map((side) => (
            <div key={side} className={`flex-1 px-5 pt-14 lg:px-11 ${side ? "border-l border-paper-line max-lg:hidden" : ""}`}>
              {Array.from({ length: 9 }, (_, i) => (
                <div
                  key={i}
                  className="skeleton mb-5 h-4 rounded-full"
                  style={{ width: `${i % 4 === 3 ? 62 : 92 - ((i * 7) % 12)}%`, animationDelay: `${i * 60}ms` }}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function BoardAction({ label, icon, onClick, pressed, compact }: { label: string; icon: React.ReactNode; onClick: () => void; pressed?: boolean; compact: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={compact ? label : undefined}
      title={label}
      className={cx("inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-ink hover:bg-soft", !compact && "px-3")}
    >
      {icon}
      {!compact && <span>{label}</span>}
    </button>
  );
}
