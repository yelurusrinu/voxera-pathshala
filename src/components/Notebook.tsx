"use client";

import { BookOpenCheck, ClipboardCheck, Layers, Mic, NotebookText, Play, RotateCcw, Share2, Trash2 } from "lucide-react";
import { useCallback, useState } from "react";
import { useDismiss } from "@/hooks/useDismiss";
import type { Book } from "@/lib/book/types";
import { REVIEW_DAYS, type Bookmark, type Check, type CheckResult, type Doubt, type TestResult } from "@/lib/context/manager";
import { sharePassage } from "@/lib/share";

type Tab = "summaries" | "characters" | "progress" | "doubts" | "bookmarks";
type Load<T> = { status: "idle" } | { status: "loading" } | { status: "error"; message: string } | { status: "done"; value: T };

const STORY_TABS: { value: Tab; label: string }[] = [
  { value: "summaries", label: "Chapters" },
  { value: "characters", label: "Characters" },
  { value: "bookmarks", label: "Saved" },
];

const STUDY_TABS: { value: Tab; label: string }[] = [
  { value: "summaries", label: "Lessons" },
  { value: "progress", label: "Progress" },
  { value: "doubts", label: "Doubts" },
  { value: "bookmarks", label: "Saved" },
];

const DAY = 24 * 60 * 60 * 1000;

function dueLabel(c: Check, now: number): string | null {
  if (c.due === undefined) return c.box !== undefined && c.box >= REVIEW_DAYS.length ? "Mastered" : null;
  if (c.due <= now) return "Revise today";
  const days = Math.ceil((c.due - now) / DAY);
  return days === 1 ? "Revise tomorrow" : `Revise in ${days} days`;
}

const RESULT_LABEL: Record<CheckResult, { text: string; tone: string }> = {
  understood: { text: "Understood", tone: "bg-violet/10 text-violet" },
  partly: { text: "Partly", tone: "bg-warn-soft text-warn" },
  revise: { text: "To revise", tone: "bg-danger-soft text-danger" },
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
}: {
  book: Book;
  furthestRead: number;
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
  onTest: () => void;
  onRevise: () => void;
  doubts: Doubt[];
  tests: TestResult[];
}) {
  const [now] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("summaries");
  const [summaries, setSummaries] = useState<Record<number, Load<string>>>({});
  const [characters, setCharacters] = useState<Load<{ name: string; who: string }[]>>({ status: "idle" });
  const [charactersFor, setCharactersFor] = useState("");
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss<HTMLDivElement>(open, close);

  const tabs = book.kind === "textbook" ? STUDY_TABS : STORY_TABS;
  const reached = book.chapters.filter((c) => c.firstChunk <= furthestRead);
  const charactersKey = `${furthestRead}:${language}`;

  const loadSummary = async (index: number) => {
    const key = summaryKey(book.id, index, language);
    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        setSummaries((s) => ({ ...s, [index]: { status: "done", value: saved } }));
        return;
      }
    } catch {}
    setSummaries((s) => ({ ...s, [index]: { status: "loading" } }));
    try {
      const { text } = await insight<{ text: string }>({ kind: "summary", bookId: book.id, chapter: index, language });
      try {
        localStorage.setItem(key, text);
      } catch {}
      setSummaries((s) => ({ ...s, [index]: { status: "done", value: text } }));
    } catch (err) {
      setSummaries((s) => ({ ...s, [index]: { status: "error", message: (err as Error).message } }));
    }
  };

  const loadCharacters = async () => {
    setCharactersFor(charactersKey);
    setCharacters({ status: "loading" });
    try {
      const { characters: list } = await insight<{ characters: { name: string; who: string }[] }>({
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


  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Notebook"
        title={book.kind === "textbook" ? "Notebook: notes, mind maps, progress" : "Notebook: summaries, characters, saved lines"}
        className={`rounded-full p-2 transition hover:bg-soft active:scale-95 ${open ? "bg-soft text-violet" : "text-ink"}`}
      >
        <NotebookText size={18} />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notebook"
          className="absolute animate-[shelf-panel-in_160ms_ease-out] right-0 top-full z-50 mt-2 w-[26rem] max-w-[calc(100vw-2rem)] max-sm:fixed max-sm:inset-x-3 max-sm:top-14 max-sm:w-auto max-sm:max-w-none rounded-2xl border border-line bg-surface p-3 shadow-pop"
        >
          <div className={`grid ${tabs.length === 4 ? "grid-cols-4" : "grid-cols-3"} gap-1 rounded-xl bg-soft p-1`} role="tablist">
            {tabs.map((t) => (
              <button
                key={t.value}
                type="button"
                role="tab"
                aria-selected={tab === t.value}
                onClick={() => showTab(t.value)}
                className={`rounded-lg py-1.5 text-xs transition ${tab === t.value ? "bg-surface text-violet shadow-raise" : "text-ink/70 hover:text-ink"}`}
              >
                {t.label}
                {t.value === "bookmarks" && bookmarks.length > 0 ? ` · ${bookmarks.length}` : ""}
              </button>
            ))}
          </div>

          <div className="mt-2 max-h-[56vh] overflow-y-auto" aria-live="polite">
            {tab === "summaries" && book.kind === "textbook" && (
              <>
              <button
                type="button"
                onClick={() => {
                  onTest();
                  setOpen(false);
                }}
                className="mx-3 mb-1 mt-1 flex w-[calc(100%-1.5rem)] items-center justify-center gap-1.5 rounded-full bg-violet px-3 py-2 text-xs font-medium text-on-accent hover:bg-violet-strong"
              >
                <ClipboardCheck size={13} /> Whole-book test · up to 10 questions from every lesson
              </button>
              <ul className="flex flex-col gap-1">
                {book.chapters.map((chapter, index) => {
                  const done = furthestRead >= chapter.lastChunk;
                  const started = furthestRead >= chapter.firstChunk;
                  const marks = checks.filter((c) => c.chunk >= chapter.firstChunk && c.chunk <= chapter.lastChunk);
                  const good = marks.filter((c) => c.result === "understood").length;
                  return (
                    <li key={index} className="rounded-xl px-3 py-2 hover:bg-soft/60">
                      <div className="truncate text-sm text-ink">{chapter.title}</div>
                      <div className="text-[11px] text-muted">
                        {done ? "Finished" : started ? "In progress" : "Not started"}
                        {marks.length > 0 ? ` · ${good} of ${marks.length} understood` : ""}
                      </div>
                      <div className="mt-1.5 flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onNotes(index);
                            setOpen(false);
                          }}
                          className="flex items-center gap-1 rounded-full bg-violet px-3 py-1 text-xs text-on-accent transition hover:bg-violet-strong"
                        >
                          <BookOpenCheck size={12} /> Notes &amp; mind map
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onQuiz(index);
                            setOpen(false);
                          }}
                          className="flex items-center gap-1 rounded-full border border-violet/30 px-3 py-1 text-xs text-violet hover:bg-violet hover:text-on-accent"
                        >
                          <Mic size={12} /> Quiz
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onCards(index);
                            setOpen(false);
                          }}
                          className="flex items-center gap-1 rounded-full border border-violet/30 px-3 py-1 text-xs text-violet hover:bg-violet hover:text-on-accent"
                        >
                          <Layers size={12} /> Flashcards
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              </>
            )}

            {tab === "summaries" && book.kind !== "textbook" &&
              (reached.length === 0 ? (
                <Hint>Chapter summaries appear here once you start listening.</Hint>
              ) : (
                <ul className="flex flex-col gap-1">
                  {reached.map((chapter) => {
                    const index = book.chapters.indexOf(chapter);
                    const s = summaries[index] ?? { status: "idle" };
                    const done = furthestRead >= chapter.lastChunk;
                    return (
                      <li key={index} className="rounded-xl px-3 py-2 hover:bg-soft/60">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-sm text-ink">{chapter.title}</div>
                            <div className="text-[11px] text-muted">{done ? "Finished" : "In progress · summary up to the whole chapter"}</div>
                          </div>
                          {s.status === "idle" || s.status === "error" ? (
                            <button type="button" onClick={() => void loadSummary(index)} className="shrink-0 rounded-full border border-violet/30 px-3 py-1 text-xs text-violet hover:bg-violet hover:text-on-accent">
                              Summary
                            </button>
                          ) : s.status === "done" ? (
                            <button
                              type="button"
                              onClick={() => onListen(chapter.title, s.value)}
                              className="flex shrink-0 items-center gap-1 rounded-full bg-violet px-3 py-1 text-xs text-on-accent transition hover:bg-violet-strong"
                            >
                              <Play size={11} fill="currentColor" /> Listen
                            </button>
                          ) : null}
                        </div>
                        {s.status === "loading" && <p className="mt-1.5 text-xs text-muted">Preparing the summary…</p>}
                        {s.status === "error" && <p className="mt-1.5 text-xs text-danger">{s.message}</p>}
                        {s.status === "done" && <p className="mt-1.5 whitespace-pre-line text-[13px] leading-relaxed text-ink/85">{s.value}</p>}
                      </li>
                    );
                  })}
                </ul>
              ))}

            {tab === "characters" &&
              (furthestRead < 0 ? (
                <Hint>Characters appear here once you start listening. Only people you have already met are shown.</Hint>
              ) : characters.status === "loading" ? (
                <Hint>Finding who you have met so far…</Hint>
              ) : characters.status === "error" ? (
                <div className="px-3 py-2">
                  <p className="text-xs text-danger">{characters.message}</p>
                  <button type="button" onClick={() => void loadCharacters()} className="mt-2 text-xs text-violet underline">
                    Try again
                  </button>
                </div>
              ) : characters.status === "done" ? (
                characters.value.length === 0 ? (
                  <Hint>No characters yet.</Hint>
                ) : (
                  <ul className="flex flex-col gap-1">
                    {characters.value.map((c) => (
                      <li key={c.name} className="rounded-xl px-3 py-2">
                        <div className="text-sm font-medium text-ink">{c.name}</div>
                        <div className="text-[13px] leading-snug text-ink/75">{c.who}</div>
                      </li>
                    ))}
                  </ul>
                )
              ) : null)}

            {tab === "progress" && (
              <div className="flex flex-col gap-1">
                <p className="px-3 pt-1 text-xs text-muted">
                  {learner ? `Explaining at your level: ${learner}.` : "Voxera asks your class or exam when you start."}
                </p>
                {tests.length > 0 && (
                  <div className="mx-3 my-1 rounded-xl border border-line px-3 py-2">
                    <div className="text-[11px] uppercase tracking-wide text-muted">Whole-book tests</div>
                    <ul className="mt-1 flex flex-col gap-0.5">
                      {[...tests].reverse().slice(0, 3).map((t) => (
                        <li key={t.at} className="flex justify-between text-xs text-ink">
                          <span>{new Date(t.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                          <span className="tabular-nums font-medium">
                            {t.score} / {t.total}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {checks.some((c) => c.result !== "understood" || (c.due !== undefined && c.due <= now)) && (
                  <button
                    type="button"
                    onClick={() => {
                      onRevise();
                      setOpen(false);
                    }}
                    className="mx-3 my-1 flex items-center justify-center gap-1.5 rounded-full bg-violet px-3 py-1.5 text-xs text-on-accent hover:bg-violet-strong"
                  >
                    <RotateCcw size={12} /> Revise my weak topics with Voxera
                  </button>
                )}
                {checks.length === 0 ? (
                  <Hint>After each lesson Voxera asks you to explain the idea in your own words, and you can say &ldquo;quiz me&rdquo; any time. Results show here.</Hint>
                ) : (
                  <ul className="flex flex-col gap-1">
                    {[...checks].reverse().map((c) => (
                      <li key={c.idea}>
                        <button
                          type="button"
                          onClick={() => {
                            onOpenPassage(c.chunk);
                            setOpen(false);
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left hover:bg-soft/60"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm text-ink">{c.idea}</span>
                            <span className="block text-[11px] text-muted">{book.chunks[c.chunk]?.chapterTitle}</span>
                          </span>
                          <span className="flex shrink-0 flex-col items-end gap-0.5">
                            <span className={`rounded-full px-2 py-0.5 text-[11px] ${RESULT_LABEL[c.result].tone}`}>{RESULT_LABEL[c.result].text}</span>
                            {dueLabel(c, now) && <span className="text-[10px] text-muted">{dueLabel(c, now)}</span>}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {tab === "doubts" &&
              (doubts.length === 0 ? (
                <Hint>Questions you ask Voxera are saved here under their lesson, so you, a parent or a teacher can see what was confusing.</Hint>
              ) : (
                <ul className="flex flex-col gap-1">
                  {[...doubts].reverse().map((d) => (
                    <li key={`${d.at}:${d.text}`} className="rounded-xl px-3 py-2 hover:bg-soft/60">
                      <div className="text-[11px] text-cite-ink">{book.chapters[d.chapter]?.title}</div>
                      <p className="mt-0.5 text-[13px] leading-snug text-ink">&ldquo;{d.text}&rdquo;</p>
                      <div className="text-[10px] text-muted">{new Date(d.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
                    </li>
                  ))}
                </ul>
              ))}

            {tab === "bookmarks" &&
              (bookmarks.length === 0 ? (
                <Hint>Say &ldquo;remember this line&rdquo; while listening, or tap a paragraph and choose Save.</Hint>
              ) : (
                <ul className="flex flex-col gap-1">
                  {[...bookmarks].reverse().map((b) => (
                    <li key={b.id} className="group flex items-start gap-2 rounded-xl px-3 py-2 hover:bg-soft/60">
                      <button
                        type="button"
                        onClick={() => {
                          onOpenPassage(b.chunk);
                          setOpen(false);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="text-[11px] text-cite-ink">{book.chunks[b.chunk]?.chapterTitle}</div>
                        <p className="mt-0.5 line-clamp-3 font-serif text-[13px] leading-snug text-ink/85">&ldquo;{b.text}&rdquo;</p>
                        {b.note && <p className="mt-0.5 text-xs text-muted">{b.note}</p>}
                      </button>
                      <button
                        type="button"
                        aria-label="Share this line"
                        onClick={() => void sharePassage(book, b.text)}
                        className="rounded-full p-1.5 text-muted hover:bg-surface hover:text-violet"
                      >
                        <Share2 size={14} />
                      </button>
                      <button
                        type="button"
                        aria-label="Delete this saved line"
                        onClick={() => onDeleteBookmark(b.id)}
                        className="rounded-full p-1.5 text-muted hover:bg-surface hover:text-danger"
                      >
                        <Trash2 size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              ))}

          </div>
        </div>
      )}
    </div>
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return <p className="px-3 py-2 text-xs leading-relaxed text-muted">{children}</p>;
}
