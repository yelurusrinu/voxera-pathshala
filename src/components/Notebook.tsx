"use client";

import type { TestScope } from "@/lib/study";

import {
  Bookmark as BookmarkIcon,
  BookOpenCheck,
  Check as CheckIcon,
  ChevronRight,
  ClipboardCheck,
  Layers,
  ListChecks,
  MessageCircleQuestion,
  NotebookText,
  PencilLine,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { Button, Card, Chip, cx, IconButton, SheetHeader, Spinner, type ChipTone } from "@/components/ui";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cleanLessonTitle, lessonNumber, ncertLessons } from "@/components/OriginalPages";
import type { Book } from "@/lib/book/types";
import type { NotebookTab } from "@/lib/realtime/appAction";
import { type Bookmark, type Check, type CheckResult, type Doubt, type TestResult } from "@/lib/context/manager";
import { ClassNotes } from "@/components/teacher/ClassNotes";
import { MyNotes } from "@/components/notes/MyNotes";
import { useNotes, type MyNote } from "@/lib/notes/store";
import { sharePassage } from "@/lib/share";
import { dueLabel, isDue } from "@/lib/dashboard";
import { chapterIndex, liveAttempts } from "@/lib/learn/attempt";
import type { TestAttemptSummary } from "@/lib/learn/client";
import { bookTests } from "@/lib/learn/records";
import { Formulas } from "@/components/home/Formulas";
import { stamp } from "@/lib/home/date";
import { tidyQuote } from "@/lib/home/text";

type Tab = "mine" | "summaries" | "characters" | "progress" | "doubts" | "tests" | "bookmarks";
type Load<T> = { status: "idle" } | { status: "loading" } | { status: "error"; message: string } | { status: "done"; value: T };

const STORY_TABS: { value: Tab; label: string }[] = [
  { value: "summaries", label: "Chapters" },
  { value: "characters", label: "Characters" },
  { value: "bookmarks", label: "Saved" },
];

const STUDY_TABS: { value: Tab; label: string }[] = [
  { value: "mine", label: "My notes" },
  { value: "summaries", label: "Study" },
  { value: "doubts", label: "Doubts" },
  { value: "progress", label: "Progress" },
  { value: "tests", label: "Tests" },
  { value: "bookmarks", label: "Saved" },
];

const REQUEST_TAB: Record<NotebookTab, Tab> = { notes: "mine", study: "summaries", doubts: "doubts", progress: "progress", tests: "tests", saved: "bookmarks" };

const shortDate = stamp;
const testName = (t: TestAttemptSummary, title?: string) => (t.kind === "test" ? "Test" : `Quiz · ${title || `Lesson ${t.chapter ?? ""}`}`);

const RESULT_LABEL: Record<CheckResult, { text: string; tone: ChipTone }> = {
  understood: { text: "Understood", tone: "success" },
  partly: { text: "Partly", tone: "warn" },
  revise: { text: "Revise again", tone: "danger" },
};

const summaryKey = (bookId: string, chapter: number, language: string) => `voxera:summary:${bookId}:${chapter}:${language}`;

async function insight<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch("/api/insights", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || "Could not prepare this.");
  return data;
}

export function Notebook({
  book,
  furthestRead,
  current,
  language,
  bookmarks,
  checks,
  learner,
  onListen,
  onOpenPassage,
  onDeleteBookmark,
  onNotes,
  onQuiz,
  onCards,
  onTest,
  onRevise,
  doubts,
  tests,
  onAddNote,
  onOpenNote,
  request,
  closeId,
}: {
  book: Book;
  furthestRead: number;
  current?: number;
  language: string;
  bookmarks: Bookmark[];
  checks: Check[];
  learner: string | null;
  onListen: (title: string, text: string) => void;
  onOpenPassage: (chunk: number) => void;
  onDeleteBookmark: (id: string) => void;
  onNotes: (chapter: number) => void;
  onQuiz: (chapter: number) => void;
  onCards: (chapter: number) => void;
  onTest: (scope: TestScope) => void;
  onRevise: () => void;
  doubts: Doubt[];
  tests: TestResult[];
  onAddNote: () => void;
  onOpenNote: (note: MyNote) => void;
  request?: { tab: NotebookTab; id: number } | null;
  closeId?: number;
}) {
  const [now] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>(book.kind === "textbook" ? "mine" : "summaries");
  const myNotes = useNotes(book.id);
  const tabsRef = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState(false);
  const [serverTests, setServerTests] = useState<TestAttemptSummary[] | null | undefined>(undefined);
  useEffect(() => {
    if (!open || tab !== "tests") return;
    let stop = false;
    void bookTests(book.id).then((list) => !stop && setServerTests(list));
    return () => {
      stop = true;
    };
  }, [open, tab, book.id]);
  useEffect(() => {
    const el = tabsRef.current;
    if (!open || !el) return;
    const check = () => setFade(el.scrollWidth > el.clientWidth + 1 && el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    check();
    el.addEventListener("scroll", check, { passive: true });
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", check);
      ro.disconnect();
    };
  }, [open, book.kind]);
  useEffect(() => {
    if (open) tabsRef.current?.querySelector<HTMLElement>("[aria-selected='true']")?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [tab, open]);
  const [summaries, setSummaries] = useState<Record<number, Load<string>>>({});
  const [characters, setCharacters] = useState<Load<{ name: string; who: string }[]>>({ status: "idle" });
  const [charactersFor, setCharactersFor] = useState("");
  const [expanded, setExpanded] = useState<number | null>(null);
  const close = useCallback(() => setOpen(false), []);
  const [seenRequest, setSeenRequest] = useState(0);
  const [seenClose, setSeenClose] = useState(closeId ?? 0);
  if (request && request.id !== seenRequest) {
    setSeenRequest(request.id);
    setTab(REQUEST_TAB[request.tab]);
    setOpen(true);
  }
  if ((closeId ?? 0) !== seenClose) {
    setSeenClose(closeId ?? 0);
    setOpen(false);
  }

  const tabs = book.kind === "textbook" ? STUDY_TABS : STORY_TABS;
  const reached = book.chapters.filter((c) => c.firstChunk <= furthestRead);
  const charactersKey = `${furthestRead}:${language}`;

  const loadSummary = async (index: number) => {
    const key = summaryKey(book.id, index, language);
    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        setSummaries((s) => ({
          ...s,
          [index]: { status: "done", value: saved },
        }));
        return;
      }
    } catch {}
    setSummaries((s) => ({ ...s, [index]: { status: "loading" } }));
    try {
      const { text } = await insight<{ text: string }>({
        kind: "summary",
        bookId: book.id,
        chapter: index,
        language,
      });
      try {
        localStorage.setItem(key, text);
      } catch {}
      setSummaries((s) => ({ ...s, [index]: { status: "done", value: text } }));
    } catch (err) {
      setSummaries((s) => ({
        ...s,
        [index]: { status: "error", message: (err as Error).message },
      }));
    }
  };

  const loadCharacters = async () => {
    setCharactersFor(charactersKey);
    setCharacters({ status: "loading" });
    try {
      const { characters: list } = await insight<{
        characters: { name: string; who: string }[];
      }>({
        kind: "characters",
        bookId: book.id,
        upto: furthestRead,
        language,
      });
      setCharacters({ status: "done", value: list });
    } catch (err) {
      setCharacters({ status: "error", message: (err as Error).message });
    }
  };

  const showTab = (value: Tab) => {
    setTab(value);
    if (value === "characters" && charactersFor !== charactersKey && furthestRead >= 0) void loadCharacters();
  };

  const pick = (fn: () => void) => () => {
    fn();
    setOpen(false);
  };
  const needsRevision = checks.some((c) => isDue(c, now));
  const isTextbook = book.kind === "textbook";

  const fallbackHere = book.chapters.findIndex((c) => furthestRead >= c.firstChunk && furthestRead < c.lastChunk);
  const notHere = ncertLessons(book).missing.length;
  const hereIndex = current !== undefined ? book.chapters.findIndex((c) => c.index === current) : fallbackHere;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Notes"
        title={isTextbook ? "Notebook: notes, doubts, progress and tests" : "Notebook: summaries, characters, saved lines"}
        className={cx(
          "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-btn px-2.5 text-sm font-semibold transition-colors active:translate-y-px sm:px-3",
          open ? "bg-violet-soft text-violet-strong" : "text-ink hover:bg-soft",
        )}
      >
        <NotebookText size={20} aria-hidden="true" />
        <span className="hidden sm:inline">Notes</span>
      </button>

      <SidePanel open={open} onClose={close} label="Notebook" width="30rem">
        <SheetHeader
          title="My notebook"
          hint={isTextbook ? "Notes, quizzes and progress" : "Summaries and saved lines"}
          icon={<NotebookText size={20} aria-hidden="true" />}
          onClose={close}
        />

        <div className="shrink-0 px-4 pt-3 sm:px-5">
          <div ref={tabsRef} className={cx("flex snap-x snap-proximity gap-1 overflow-x-auto rounded-[14px] bg-soft p-1 [scrollbar-width:none]", fade && "[mask-image:linear-gradient(to_left,transparent,#000_36px)]")} role="tablist" aria-label="Notebook sections">
            {tabs.map((t) => {
              const count = t.value === "bookmarks" ? bookmarks.length : t.value === "doubts" ? doubts.length : t.value === "mine" ? myNotes.length : 0;
              const on = tab === t.value;
              return (
                <button
                  key={t.value}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => showTab(t.value)}
                  className={cx(
                    "inline-flex min-h-11 shrink-0 flex-auto snap-start items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] px-2 text-[0.95rem] font-semibold transition-[background-color,color,box-shadow] duration-150",
                    on ? "bg-raised text-ink shadow-raise ring-1 ring-line/80" : "text-muted hover:bg-surface/60 hover:text-ink",
                  )}
                >
                  {t.label}
                  {count > 0 && (
                    <span
                      className={cx("min-w-5 rounded-full px-1.5 text-xs leading-5 tabular-nums", on ? "bg-violet-soft text-violet-strong" : "bg-surface text-ink")}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {isTextbook && tab === "tests" && <p className="px-1 pt-3 text-[0.8125rem]! leading-5 text-muted">Quiz: quick questions on one lesson · Test: the whole book</p>}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 pb-6 pt-2 sm:px-5" aria-live="polite">
          {isTextbook && (tab === "mine" || tab === "summaries") && hereIndex >= 0 && (
            <ClassNotes bookId={book.id} lesson={lessonNumber(book, hereIndex)} className="mb-3" />
          )}

          {tab === "mine" && isTextbook && (
            <MyNotes book={book} onAdd={pick(onAddNote)} onOpen={(n) => pick(() => onOpenNote(n))()} />
          )}

          {tab === "summaries" && isTextbook && (
            <ul className="divide-y divide-line/70">
              {book.chapters.map((chapter, index) => {
                const here = index === hereIndex;
                const done = chapter.lastChunk <= furthestRead;
                const showActions = here || index === expanded;
                const marks = checks.filter((c) => c.chunk >= chapter.firstChunk && c.chunk <= chapter.lastChunk);
                const good = marks.filter((c) => c.result === "understood").length;
                const title = cleanLessonTitle(chapter.title);
                const badge = (
                  <span
                    aria-hidden="true"
                    className={cx(
                      "font-display flex size-9 shrink-0 items-center justify-center rounded-full text-base font-semibold",
                      here ? "bg-violet text-on-accent" : done ? "bg-success-soft text-success" : "bg-soft text-muted",
                    )}
                  >
                    {done && !here ? <CheckIcon size={18} strokeWidth={3} /> : lessonNumber(book, index)}
                  </span>
                );
                const status = here ? "Reading now" : done ? "Finished" : null;
                const text = (
                  <span className="min-w-0 flex-1">
                    <span lang={book.lang} className="block text-[1.0625rem] font-semibold leading-snug text-ink">
                      <span className="sr-only">Lesson {lessonNumber(book, index)}: </span>
                      {title}
                    </span>
                    {(status || marks.length > 0) && (
                      <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                        {status && (
                          <Chip tone={here ? "accent" : "success"} className="text-[0.875rem]!">
                            {status}
                          </Chip>
                        )}
                        {marks.length > 0 && (
                          <span className="text-sm text-muted">
                            {good} of {marks.length} ideas understood
                          </span>
                        )}
                      </span>
                    )}
                  </span>
                );
                return (
                  <li key={index} className={cx("-mx-2 rounded-btn px-2", here && "bg-violet-soft/40")}>
                    {showActions ? (
                      <div className="py-3.5">
                        <div className="flex items-start gap-3">
                          {badge}
                          {text}
                        </div>
                        <div className="mt-3 grid grid-cols-3 gap-2 sm:pl-12">
                          <Button
                            variant="soft"
                            size="md"
                            className="gap-1.5! px-2!"
                            icon={<BookOpenCheck size={18} aria-hidden="true" className="shrink-0" />}
                            onClick={pick(() => onNotes(index))}
                          >
                            Notes
                          </Button>
                          <Button
                            variant="secondary"
                            className="gap-1.5! px-2!"
                            icon={<PencilLine size={18} aria-hidden="true" className="shrink-0" />}
                            onClick={pick(() => onQuiz(index))}
                          >
                            Quiz
                          </Button>
                          <Button
                            variant="secondary"
                            className="gap-1.5! px-2!"
                            icon={<Layers size={18} aria-hidden="true" className="shrink-0" />}
                            onClick={pick(() => onCards(index))}
                          >
                            Flashcards
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-expanded={false}
                        onClick={() => setExpanded(index)}
                        className="flex min-h-16 w-full items-center gap-3 py-3 text-left"
                      >
                        {badge}
                        {text}
                        <ChevronRight size={20} aria-hidden="true" className="shrink-0 text-muted" />
                      </button>
                    )}
                  </li>
                );
              })}
              {notHere > 0 && (
                <li className="flex items-center gap-3 py-3.5 text-[0.95rem] text-muted">
                  <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full border border-dashed border-line font-display text-sm">
                    +{notHere}
                  </span>
                  {notHere} more {notHere === 1 ? "lesson is" : "lessons are"} not on this device yet
                </li>
              )}
            </ul>
          )}

            {tab === "summaries" &&
              !isTextbook &&
              (reached.length === 0 ? (
                <Hint icon={<BookOpenCheck size={22} aria-hidden="true" />} title="No summaries yet">
                  Chapter summaries appear here once you start listening.
                </Hint>
              ) : (
                <ul className="divide-y divide-line/70">
                  {reached.map((chapter) => {
                    const index = book.chapters.indexOf(chapter);
                    const s = summaries[index] ?? { status: "idle" };
                    const done = furthestRead >= chapter.lastChunk;
                    return (
                      <li key={index} className="px-1 py-4">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div lang={book.lang} className="text-[1.0625rem] font-semibold leading-snug text-ink">
                              {cleanLessonTitle(chapter.title)}
                            </div>
                            <div className="text-sm text-muted">{done ? "Finished" : "Still reading"}</div>
                          </div>
                          {s.status === "idle" || s.status === "error" ? (
                            <Button variant="secondary" onClick={() => void loadSummary(index)}>
                              {s.status === "error" ? "Try again" : "Summary"}
                            </Button>
                          ) : s.status === "done" ? (
                            <Button
                              variant="soft"
                              icon={<Play size={16} fill="currentColor" aria-hidden="true" />}
                              onClick={() => onListen(chapter.title, s.value)}
                            >
                              Listen
                            </Button>
                          ) : null}
                        </div>
                        {s.status === "loading" && (
                          <p className="mt-2 flex items-center gap-2 text-sm text-muted">
                            <Spinner size={16} /> Preparing the summary…
                          </p>
                        )}
                        {s.status === "error" && <p className="mt-2 text-sm text-danger">{s.message}</p>}
                        {s.status === "done" && <p className="mt-2 whitespace-pre-line text-base leading-relaxed text-ink">{s.value}</p>}
                      </li>
                    );
                  })}
                </ul>
              ))}

            {tab === "characters" &&
              (furthestRead < 0 ? (
                <Hint icon={<Users size={22} aria-hidden="true" />} title="No characters yet">
                  Characters appear here once you start listening. Only people you have already met are shown.
                </Hint>
              ) : characters.status === "loading" ? (
                <p className="flex items-center gap-2 px-1 py-4 text-base text-muted">
                  <Spinner size={18} /> Finding who you have met so far…
                </p>
              ) : characters.status === "error" ? (
                <div className="px-1 py-4">
                  <p className="text-base text-danger">{characters.message}</p>
                  <Button variant="secondary" className="mt-2" onClick={() => void loadCharacters()}>
                    Try again
                  </Button>
                </div>
              ) : characters.status === "done" ? (
                characters.value.length === 0 ? (
                  <Hint icon={<Users size={22} aria-hidden="true" />} title="No characters yet" />
                ) : (
                  <ul className="divide-y divide-line/70">
                    {characters.value.map((c) => (
                      <li key={c.name} className="flex gap-3 px-1 py-3.5">
                        <span
                          aria-hidden="true"
                          className="font-display flex size-10 shrink-0 items-center justify-center rounded-full bg-violet-soft text-lg font-semibold text-violet-strong"
                        >
                          {c.name.charAt(0)}
                        </span>
                        <div className="min-w-0">
                          <div className="font-display text-lg font-semibold leading-snug text-ink">{c.name}</div>
                          <div className="text-[0.95rem] leading-snug text-muted">{c.who}</div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )
              ) : null)}

            {tab === "progress" && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-3 rounded-card bg-soft px-4 py-3.5">
                  <Sparkles size={20} aria-hidden="true" className="shrink-0 text-violet-strong" />
                  <p className="text-[0.95rem] text-ink">
                    {learner ? (
                      <>
                        Explaining at your level: <span className="font-semibold">{learner}</span>.
                      </>
                    ) : (
                      "Voxera asks your class when you start a lesson."
                    )}
                  </p>
                </div>
                {needsRevision && (
                  <Button fullWidth icon={<RotateCcw size={18} aria-hidden="true" />} onClick={pick(onRevise)}>
                    Revise my weak topics
                  </Button>
                )}
                {checks.length === 0 ? (
                  <Hint icon={<ListChecks size={22} aria-hidden="true" />} title="Nothing checked yet">
                    After each lesson Voxera asks you to explain the idea in your own words. You can also say &ldquo;quiz me&rdquo; any time. Your results show
                    here.
                  </Hint>
                ) : (
                  <ul className="divide-y divide-line/70">
                    {[...checks].reverse().map((c) => {
                      const due = dueLabel(c, now);
                      return (
                        <li key={c.idea}>
                          <button
                            type="button"
                            onClick={pick(() => onOpenPassage(c.chunk))}
                            className="flex min-h-14 w-full items-center justify-between gap-3 rounded-btn px-2 py-3 text-left transition-colors hover:bg-soft"
                          >
                            <span className="min-w-0">
                              <span className="block text-base font-medium leading-snug text-ink">{c.idea}</span>
                              <span lang={book.lang} className="mt-0.5 block truncate text-sm text-muted">
                                {cleanLessonTitle(book.chunks[c.chunk]?.chapterTitle ?? "")}
                              </span>
                            </span>
                            <span className="flex shrink-0 flex-col items-end gap-1">
                              <Chip tone={RESULT_LABEL[c.result].tone} className="text-xs">
                                {RESULT_LABEL[c.result].text}
                              </Chip>
                              {due && <span className="text-xs text-muted">{due}</span>}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            {tab === "tests" && (
              <div className="flex flex-col gap-4">
                <Card tone="accent" padded={false} className="flex flex-col gap-3 p-4 sm:p-5">
                  <div className="flex items-start gap-3">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface text-violet-strong shadow-raise">
                      <ClipboardCheck size={22} aria-hidden="true" />
                    </span>
                    <div>
                      <p className="font-display text-xl font-semibold leading-tight text-ink">Take a test</p>
                      <p className="mt-1 text-[0.95rem] text-muted">10 random questions, new ones each time.</p>
                    </div>
                  </div>
                  <Button fullWidth icon={<ClipboardCheck size={18} aria-hidden="true" />} onClick={pick(() => onTest("lesson"))}>
                    This lesson
                  </Button>
                  <Button fullWidth variant="secondary" onClick={pick(() => onTest("learned"))}>
                    What I have learned so far
                  </Button>
                  <Button fullWidth variant="secondary" onClick={pick(() => onTest("book"))}>
                    Whole book
                  </Button>
                </Card>
                {serverTests === undefined ? (
                  <p role="status" className="flex items-center gap-2 px-1 text-[0.95rem] text-muted">
                    <Spinner size={16} /> Getting your scores…
                  </p>
                ) : (
                  <TestsList server={serverTests} local={tests} book={book} />
                )}
              </div>
            )}

            {tab === "doubts" &&
              (doubts.length === 0 ? (
                <Hint icon={<MessageCircleQuestion size={22} aria-hidden="true" />} title="No doubts yet">
                  Questions you ask Voxera are saved here under their lesson, so you, a parent or a teacher can see what was confusing.
                </Hint>
              ) : (
                <ul className="divide-y divide-line/70">
                  {[...doubts].reverse().map((d) => (
                    <li key={`${d.at}:${d.text}`} className="px-1 py-3.5">
                      <div lang={book.lang} className="text-sm font-semibold text-violet-strong">
                        {cleanLessonTitle(book.chapters[d.chapter]?.title ?? "")}
                      </div>
                      <p className="mt-1 text-[1.0625rem] leading-snug text-ink">&ldquo;<Formulas text={tidyQuote(d.text)} />&rdquo;</p>
                      <div className="mt-1 text-xs text-muted">
                        {stamp(d.at)}
                      </div>
                    </li>
                  ))}
                </ul>
              ))}

            {tab === "bookmarks" &&
              (bookmarks.length === 0 ? (
                <Hint icon={<BookmarkIcon size={22} aria-hidden="true" />} title="No saved lines yet">
                  Say &ldquo;remember this line&rdquo; while listening, or tap a paragraph and choose Save line.
                </Hint>
              ) : (
                <ul className="divide-y divide-line/70">
                  {[...bookmarks].reverse().map((b) => (
                    <li key={b.id} className="flex items-start gap-1 py-3">
                      <button
                        type="button"
                        onClick={pick(() => onOpenPassage(b.chunk))}
                        className="min-w-0 flex-1 rounded-btn px-2 py-1.5 text-left transition-colors hover:bg-soft"
                      >
                        <div lang={book.lang} className="text-sm font-semibold text-violet-strong">
                          {cleanLessonTitle(book.chunks[b.chunk]?.chapterTitle ?? "")}
                        </div>
                        <p lang={book.lang} className="mt-1.5 line-clamp-3 border-l-[3px] border-violet/60 pl-3 font-serif text-base leading-snug text-ink">
                          {b.text}
                        </p>
                        {b.note && <p className="mt-1.5 text-sm text-muted">{b.note}</p>}
                      </button>
                      <IconButton label="Share this line" icon={<Share2 size={18} />} onClick={() => void sharePassage(book, b.text)} />
                      <IconButton
                        label="Delete this saved line"
                        icon={<Trash2 size={18} />}
                        onClick={() => onDeleteBookmark(b.id)}
                        className="hover:bg-danger-soft hover:text-danger"
                      />
                    </li>
                  ))}
                </ul>
              ))}
        </div>
      </SidePanel>
    </div>
  );
}

export function SidePanel({
  open,
  onClose,
  label,
  width,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  width: string;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if ((e.target as HTMLElement | null)?.closest("[role='dialog'] [role='dialog']")) return;
      e.stopPropagation();
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 cursor-default animate-[fade-in_160ms_ease-out] bg-[rgb(var(--shade)/0.42)] backdrop-blur-[2px]"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        style={{ width: `min(${width}, 100vw)` }}
        className="absolute inset-y-0 right-0 flex animate-[drawer-in-right_240ms_cubic-bezier(0.2,0.7,0.2,1)] flex-col overflow-hidden bg-surface pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-pop sm:rounded-l-[22px]"
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

function Hint({ icon, title, children }: { icon: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-violet-soft text-violet-strong">{icon}</span>
      <p className="font-display text-lg font-semibold text-ink">{title}</p>
      {children && <p className="max-w-xs text-[0.95rem] leading-relaxed text-muted">{children}</p>}
    </div>
  );
}

function TestsList({ server, local, book }: { server: TestAttemptSummary[] | null; local: TestResult[]; book: Book }) {
  const nameOf = (t: TestAttemptSummary) => testName(t, t.chapter ? cleanLessonTitle(book.chapters[chapterIndex(book, t.chapter)]?.title ?? "") : undefined);
  const done = (server ?? []).filter((t) => t.status === "done").sort((a, b) => (b.finishedAt ?? b.startedAt).localeCompare(a.finishedAt ?? a.startedAt));
  const open = liveAttempts(
    (server ?? []).filter((t) => t.status === "in_progress"),
    done,
  );
  const rows = server
    ? done.map((t) => ({ key: t.id, name: nameOf(t), when: shortDate(t.finishedAt ?? t.startedAt), score: t.score ?? 0, total: t.total ?? 0 }))
    : [...local].reverse().map((t) => ({ key: String(t.at), name: "Test", when: stamp(t.at), score: t.score, total: t.total }));
  if (rows.length === 0 && open.length === 0) return <p className="px-1 text-[0.95rem] text-muted">Your test and quiz scores will show here.</p>;
  return (
    <div className="flex flex-col gap-4">
      {open.length > 0 && (
        <div>
          <h3 className="font-display px-1 pb-1 text-lg font-semibold text-ink">In progress</h3>
          <ul className="divide-y divide-line/70">
            {open.map((t) => (
              <li key={t.id} className="flex min-h-12 items-center justify-between gap-3 px-1 text-base text-ink">
                <span className="min-w-0 truncate">{nameOf(t)}</span>
                <span className="shrink-0 text-sm text-muted">Started {shortDate(t.startedAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {rows.length > 0 && (
        <div>
          <h3 className="font-display px-1 pb-1 text-lg font-semibold text-ink">Past scores</h3>
          <ul className="divide-y divide-line/70">
            {rows.map((t) => (
              <li key={t.key} className="flex min-h-12 items-center justify-between gap-3 px-1 text-base text-ink">
                <span className="min-w-0">
                  <span className="block truncate">{t.name}</span>
                  <span className="block text-sm text-muted">{t.when}</span>
                </span>
                <span className="font-display shrink-0 text-lg font-semibold tabular-nums">
                  {t.score}
                  <span className="text-base font-normal text-muted"> / {t.total}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
