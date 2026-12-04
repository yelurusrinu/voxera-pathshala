"use client";

import { Check, ChevronLeft, ChevronRight, CircleAlert, Eye, Languages, ListChecks, Network, PencilLine, Play, Sparkles, SpellCheck, X } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { MindMap, MindOutline } from "@/components/MindMap";
import { Formulas } from "@/components/home/Formulas";
import { whyAddsSomething } from "@/lib/teach/why";
import { cleanLessonTitle } from "@/components/OriginalPages";
import { Button, Card, cx, IconButton, Spinner } from "@/components/ui";
import type { LessonNotes } from "@/lib/book/notes";
import type { Book } from "@/lib/book/types";
import { LANGUAGES } from "@/lib/languages";

type View = "points" | "words" | "map" | "practice";
type Load = { status: "loading" } | { status: "error"; message: string } | { status: "done"; notes: LessonNotes };

const VIEWS: { value: View; label: string; icon: ReactNode }[] = [
  { value: "points", label: "Key points", icon: <Sparkles size={16} aria-hidden="true" /> },
  { value: "words", label: "Key words", icon: <SpellCheck size={16} aria-hidden="true" /> },
  { value: "map", label: "Mind map", icon: <Network size={16} aria-hidden="true" /> },
  { value: "practice", label: "Practice", icon: <ListChecks size={16} aria-hidden="true" /> },
];

const notesKey = (bookId: string, chapter: number) => `voxera:notes:${bookId}:${chapter}`;
const LETTERS = ["A", "B", "C", "D", "E"];

async function translateNotes(book: Book, chapter: number, notes: LessonNotes, language: string): Promise<LessonNotes> {
  const key = `${notesKey(book.id, chapter)}:${language}`;
  try {
    const saved = localStorage.getItem(key);
    if (saved) return JSON.parse(saved) as LessonNotes;
  } catch {}
  const res = await fetch("/api/insights", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: "notes-translate", bookId: book.id, chapter, language, notes }),
  });
  const data = (await res.json().catch(() => ({}))) as { notes?: LessonNotes; error?: string };
  if (!res.ok || !data.notes) throw new Error(data.error || "Could not translate the notes.");
  try {
    localStorage.setItem(key, JSON.stringify(data.notes));
  } catch {}
  return data.notes;
}

export async function fetchNotes(book: Book, chapter: number): Promise<LessonNotes> {
  const given = book.notes?.[chapter];
  if (given) return given;
  try {
    const saved = localStorage.getItem(notesKey(book.id, chapter));
    if (saved) return JSON.parse(saved) as LessonNotes;
  } catch {}
  const res = await fetch("/api/insights", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: "notes", bookId: book.id, chapter, language: book.language }),
  });
  const data = (await res.json().catch(() => ({}))) as { notes?: LessonNotes; error?: string };
  if (!res.ok || !data.notes) throw new Error(data.error || "Could not prepare notes.");
  try {
    localStorage.setItem(notesKey(book.id, chapter), JSON.stringify(data.notes));
  } catch {}
  return data.notes;
}

export function StudyNotes({
  book,
  chapter,
  onChapter,
  onClose,
  onListen,
  onQuiz,
  language: preferred,
}: {
  book: Book;
  chapter: number;
  onChapter: (index: number) => void;
  onClose: () => void;
  onListen: (title: string, text: string) => void;
  onQuiz: (chapter: number, notes: LessonNotes) => void;
  language?: string | null;
}) {
  const [language, setLanguage] = useState(preferred && preferred !== book.language ? preferred : book.language);
  const [translated, setTranslated] = useState<Record<string, Load>>({});
  const [view, setView] = useState<View>("points");
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [shown, setShown] = useState<Set<number>>(new Set());
  const [attempt, setAttempt] = useState(0);
  const lesson = book.chapters[chapter];

  useEffect(() => {
    let live = true;
    fetchNotes(book, chapter)
      .then((notes) => live && setLoad({ status: "done", notes }))
      .catch((err: Error) => live && setLoad({ status: "error", message: err.message }));
    return () => {
      live = false;
    };
  }, [book, chapter, attempt]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const original = load.status === "done" ? load.notes : null;
  const shownLoad: Load | null = language === book.language ? null : (translated[language] ?? { status: "loading" });
  const notes = shownLoad ? (shownLoad.status === "done" ? shownLoad.notes : null) : original;

  useEffect(() => {
    if (!original || language === book.language || translated[language]) return;
    let live = true;
    translateNotes(book, chapter, original, language)
      .then((n) => live && setTranslated((t) => ({ ...t, [language]: { status: "done", notes: n } })))
      .catch((err: Error) => live && setTranslated((t) => ({ ...t, [language]: { status: "error", message: err.message } })));
    return () => {
      live = false;
    };
  }, [book, chapter, original, language, translated]);

  const retryTranslation = () =>
    setTranslated((t) => {
      const rest = { ...t };
      delete rest[language];
      return rest;
    });

  return (
    <div
      className="fixed inset-0 z-[60] flex animate-fade-in items-end justify-center bg-[rgb(20_14_6/0.5)] backdrop-blur-[2px] sm:items-center sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Study notes: ${cleanLessonTitle(lesson?.title ?? "")}`}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[94dvh] w-full max-w-4xl pb-[env(safe-area-inset-bottom)] sm:pb-0 sm:h-[min(52rem,92dvh)] animate-[sheet-in_240ms_var(--ease-soft)] flex-col overflow-hidden rounded-t-[22px] bg-bg shadow-pop sm:rounded-[22px] sm:border sm:border-line/70"
      >
        <header className="flex shrink-0 items-center gap-1 bg-surface px-2 pb-2 pt-3 sm:gap-2 sm:px-4">
          <IconButton label="Previous lesson" icon={<ChevronLeft size={22} />} disabled={chapter === 0} onClick={() => onChapter(chapter - 1)} />
          <div className="min-w-0 flex-1 text-center">
            <p className="text-sm font-semibold text-violet-strong">
              Lesson {chapter + 1} of {book.chapters.length}
            </p>
            <h2 lang={book.lang} className="font-display line-clamp-2 break-words text-lg font-semibold leading-tight text-ink sm:text-2xl">
              {cleanLessonTitle(lesson?.title ?? "")}
            </h2>
          </div>
          <IconButton
            label="Next lesson"
            icon={<ChevronRight size={22} />}
            disabled={chapter >= book.chapters.length - 1}
            onClick={() => onChapter(chapter + 1)}
          />
          <Button variant="ghost" onClick={onClose} icon={<X size={18} aria-hidden="true" />} className="px-3 text-muted hover:text-ink">
            <span className="max-sm:sr-only">Close</span>
          </Button>
        </header>

        <div className="flex shrink-0 flex-col gap-2 border-b border-line/70 bg-surface px-3 pb-3 pt-1 sm:flex-row sm:items-center sm:px-4">
          <div className="grid flex-1 grid-cols-2 gap-1 rounded-[14px] bg-soft p-1 sm:grid-cols-4" role="tablist" aria-label="Notes sections">
            {VIEWS.map((v) => {
              const on = view === v.value;
              return (
                <button
                  key={v.value}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setView(v.value)}
                  className={cx(
                    "inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] px-2 text-sm font-semibold transition-[background-color,color,box-shadow] duration-150",
                    on ? "bg-raised text-ink shadow-raise ring-1 ring-line/80 [&>svg]:text-violet-strong" : "text-muted hover:bg-surface/60 hover:text-ink",
                  )}
                >
                  {v.icon}
                  {v.label}
                </button>
              );
            })}
          </div>
          <label className="flex min-w-0 items-center justify-end gap-2 text-sm font-medium text-muted">
            <Languages size={16} aria-hidden="true" />
            <span className="sm:sr-only">Notes language</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              aria-label="Notes language"
              className="min-h-11 min-w-0 max-w-full flex-1 rounded-btn border border-line bg-surface px-3 text-base sm:flex-none text-ink transition-colors hover:border-violet/60 focus:border-violet"
            >
              <option value={book.language}>{book.language} (original)</option>
              {LANGUAGES.filter((l) => l.value !== book.language).map((l) => (
                <option key={l.value} value={l.value}>
                  {l.native}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-5 sm:px-6" aria-live="polite">
          <div className="mx-auto max-w-3xl">
            {load.status === "loading" && <Waiting>Preparing notes for this lesson…</Waiting>}
            {original && shownLoad?.status === "loading" && (
              <Waiting>Translating these notes into {language}. The first time takes about half a minute…</Waiting>
            )}
            {original && shownLoad?.status === "error" && <Problem message={shownLoad.message} onRetry={retryTranslation} />}
            {load.status === "error" && (
              <Problem
                message={load.message}
                onRetry={() => {
                  setLoad({ status: "loading" });
                  setAttempt((a) => a + 1);
                }}
              />
            )}
            {notes && language !== book.language && (
              <p className="mb-4 flex items-start gap-2 rounded-btn bg-warn-soft px-3 py-2.5 text-sm text-warn">
                <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
                Translated on this computer by a small model. Check with your teacher if something looks wrong.
              </p>
            )}

            {notes && view === "points" && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-display text-xl font-semibold text-ink">What to remember</h3>
                  <Button
                    variant="soft"
                    icon={<Play size={16} fill="currentColor" aria-hidden="true" />}
                    onClick={() => onListen(`key points of ${cleanLessonTitle(lesson?.title ?? "")}`, notes.points.join("\n"))}
                  >
                    Listen to key points
                  </Button>
                </div>
                <Card padded={false} className="px-4 sm:px-6">
                  <ol className="divide-y divide-line/70">
                    {notes.points.map((p, i) => (
                      <li key={i} className="flex gap-4 py-4 text-[1.0625rem] leading-relaxed text-ink">
                        <span aria-hidden="true" className="font-display w-6 shrink-0 pt-px text-right text-xl font-semibold leading-snug text-violet">
                          {i + 1}
                        </span>
                        <span>{p}</span>
                      </li>
                    ))}
                  </ol>
                </Card>
              </div>
            )}

            {notes && view === "words" && (
              <div className="flex flex-col gap-4">
                <h3 className="font-display text-xl font-semibold text-ink">Words to know</h3>
                <dl className="grid gap-3 sm:grid-cols-2">
                  {notes.words.map((w) => (
                    <Card key={w.term} padded={false} className="p-4">
                      <dt className="font-display text-lg font-semibold text-violet-strong">{w.term}</dt>
                      <dd className="mt-1 text-base leading-snug text-ink">{w.meaning}</dd>
                    </Card>
                  ))}
                </dl>
              </div>
            )}

            {notes && view === "map" && (
              <div className="flex flex-col gap-4">
                <h3 className="font-display text-xl font-semibold text-ink">The lesson at a glance</h3>
                <Card padded={false} className="hidden p-4 md:block">
                  <MindMap map={notes.map} />
                </Card>
                <div className="md:hidden">
                  <MindOutline map={notes.map} />
                </div>
              </div>
            )}

            {notes && view === "practice" && (
              <div className="flex flex-col gap-4">
                <Card tone="accent" padded={false} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-xl font-semibold text-ink">Ready for a quick quiz?</p>
                    <p className="mt-1 text-[0.95rem] text-ink/80">
                      Voxera reads each question aloud. Tap an answer or say it. You see the right answer with the reason, and your score is saved in Progress.
                    </p>
                  </div>
                  <Button size="lg" className="shrink-0" icon={<PencilLine size={20} aria-hidden="true" />} onClick={() => onQuiz(chapter, notes)}>
                    Start quiz
                  </Button>
                </Card>
                <h3 className="font-display mt-2 text-xl font-semibold text-ink">Practise on your own</h3>
                <ol className="flex flex-col gap-3">
                  {notes.quiz.map((x, i) => (
                    <li key={i} className="rounded-card border border-line/70 bg-surface p-4 shadow-card sm:p-5">
                      <p className="flex gap-3 text-[1.0625rem] font-semibold leading-snug text-ink">
                        <span aria-hidden="true" className="font-display shrink-0 text-violet-strong">
                          Q{i + 1}
                        </span>
                        <span>
                          <span className="sr-only">Question {i + 1}: </span>
                          <Formulas text={x.q} />
                        </span>
                      </p>
                      {x.options && (
                        <ul className="mt-2 grid gap-x-3 gap-y-1 sm:grid-cols-2">
                          {x.options.map((o, j) => {
                            const right = shown.has(i) && j === x.correct;
                            return (
                              <li
                                key={j}
                                className={cx(
                                  "flex items-start gap-2.5 rounded-btn px-2 py-2 text-base",
                                  right ? "bg-success-soft font-semibold text-success ring-1 ring-success-line" : "text-ink",
                                )}
                              >
                                <span
                                  className={cx(
                                    "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                                    right ? "bg-success text-surface" : "bg-soft text-muted",
                                  )}
                                >
                                  {right ? <Check size={14} strokeWidth={3} aria-label="Right answer" /> : LETTERS[j]}
                                </span>
                                <span>
                                  <Formulas text={o} />
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                      {shown.has(i) ? (
                        <p className="mt-3 border-l-[3px] border-success pl-3 text-base leading-relaxed text-ink">
                          {x.options && x.correct !== undefined && <span className="font-semibold">Answer: <Formulas text={x.options[x.correct]} />. </span>}
                          {x.options && x.correct !== undefined ? (whyAddsSomething(x.options[x.correct], x.a) ? <>Why: <Formulas text={x.a} /></> : null) : <Formulas text={x.a} />}
                        </p>
                      ) : (
                        <Button
                          variant="secondary"
                          className="mt-3"
                          icon={<Eye size={18} aria-hidden="true" />}
                          onClick={() => setShown((s) => new Set(s).add(i))}
                        >
                          Show answer
                        </Button>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Waiting({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-center justify-center gap-2 py-10 text-base text-muted">
      <Spinner size={18} className="text-violet" /> {children}
    </p>
  );
}

function Problem({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="mb-4 rounded-card bg-danger-soft p-4">
      <p className="text-base text-danger">{message}</p>
      <Button variant="secondary" className="mt-3" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
