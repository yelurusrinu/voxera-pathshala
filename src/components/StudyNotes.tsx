"use client";

import { ChevronLeft, ChevronRight, Languages, Mic, Play, X } from "lucide-react";
import { useEffect, useState } from "react";
import { MindMap, MindOutline } from "@/components/MindMap";
import type { LessonNotes } from "@/lib/book/notes";
import type { Book } from "@/lib/book/types";
import { LANGUAGES } from "@/lib/languages";

type View = "points" | "words" | "map" | "practice";
type Load = { status: "loading" } | { status: "error"; message: string } | { status: "done"; notes: LessonNotes };

const VIEWS: { value: View; label: string }[] = [
  { value: "points", label: "Key points" },
  { value: "words", label: "Key words" },
  { value: "map", label: "Mind map" },
  { value: "practice", label: "Practice" },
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

async function fetchNotes(book: Book, chapter: number): Promise<LessonNotes> {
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

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Study notes: ${lesson?.title ?? ""}`}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl border border-line bg-bg shadow-pop sm:rounded-3xl"
      >
        <header className="flex items-center gap-2 border-b border-line px-4 py-3">
          <button
            type="button"
            aria-label="Previous lesson"
            disabled={chapter === 0}
            onClick={() => onChapter(chapter - 1)}
            className="rounded-full p-1.5 text-ink hover:bg-soft disabled:opacity-30"
          >
            <ChevronLeft size={18} />
          </button>
          <div className="min-w-0 flex-1 text-center">
            <div className="text-[11px] uppercase tracking-wide text-muted">
              Study notes · {chapter + 1} of {book.chapters.length}
            </div>
            <h2 className="truncate text-sm font-semibold text-ink">{lesson?.title}</h2>
          </div>
          <button
            type="button"
            aria-label="Next lesson"
            disabled={chapter >= book.chapters.length - 1}
            onClick={() => onChapter(chapter + 1)}
            className="rounded-full p-1.5 text-ink hover:bg-soft disabled:opacity-30"
          >
            <ChevronRight size={18} />
          </button>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-full p-1.5 text-muted hover:bg-soft hover:text-ink">
            <X size={18} />
          </button>
        </header>

        <div className="px-4 pt-3">
          <label className="mb-2 flex items-center justify-end gap-2 text-xs text-muted">
            <Languages size={13} /> Notes in
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="rounded-lg border border-line bg-surface px-2 py-1 text-xs text-ink focus:border-violet focus:outline-none"
            >
              <option value={book.language}>{book.language} (original)</option>
              {LANGUAGES.filter((l) => l.value !== book.language).map((l) => (
                <option key={l.value} value={l.value}>
                  {l.native}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-4 gap-1 rounded-xl bg-soft p-1" role="tablist">
            {VIEWS.map((v) => (
              <button
                key={v.value}
                type="button"
                role="tab"
                aria-selected={view === v.value}
                onClick={() => setView(v.value)}
                className={`rounded-lg px-1 py-1.5 text-xs transition ${view === v.value ? "bg-surface text-violet shadow-raise" : "text-ink/70 hover:text-ink"}`}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
          {load.status === "loading" && <p className="text-sm text-muted">Preparing notes for this lesson on your computer…</p>}
          {original && shownLoad?.status === "loading" && (
            <p className="text-sm text-muted">Translating these notes into {language} on your computer. This takes about half a minute the first time…</p>
          )}
          {original && shownLoad?.status === "error" && (
            <div>
              <p className="text-sm text-danger">{shownLoad.message}</p>
              <button
                type="button"
                onClick={() =>
                  setTranslated((t) => {
                    const rest = { ...t };
                    delete rest[language];
                    return rest;
                  })
                }
                className="mt-2 text-sm text-violet underline"
              >
                Try again
              </button>
            </div>
          )}
          {notes && language !== book.language && <p className="mb-2 text-[11px] text-muted">Translated on this computer by a small model; check with your teacher if something looks wrong.</p>}
          {load.status === "error" && (
            <div>
              <p className="text-sm text-danger">{load.message}</p>
              <button type="button" onClick={() => {
                  setLoad({ status: "loading" });
                  setAttempt((a) => a + 1);
                }} className="mt-2 text-sm text-violet underline">
                Try again
              </button>
            </div>
          )}

          {notes && view === "points" && (
            <div className="flex flex-col gap-3">
              <ol className="flex flex-col gap-2">
                {notes.points.map((p, i) => (
                  <li key={i} className="flex gap-3 rounded-xl bg-surface px-3 py-2.5 text-[14px] leading-relaxed text-ink">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-violet/15 text-[11px] font-semibold text-violet">
                      {i + 1}
                    </span>
                    <span>{p}</span>
                  </li>
                ))}
              </ol>
              <button
                type="button"
                onClick={() => onListen(`key points of ${lesson?.title}`, notes.points.join("\n"))}
                className="flex items-center gap-1.5 self-start rounded-full bg-violet px-4 py-2 text-sm text-on-accent hover:bg-violet-strong"
              >
                <Play size={13} fill="currentColor" /> Listen to the key points
              </button>
            </div>
          )}

          {notes && view === "words" && (
            <dl className="grid gap-2 sm:grid-cols-2">
              {notes.words.map((w) => (
                <div key={w.term} className="rounded-xl border border-line bg-surface px-3 py-2.5">
                  <dt className="text-sm font-semibold text-violet">{w.term}</dt>
                  <dd className="mt-0.5 text-[13px] leading-snug text-ink/85">{w.meaning}</dd>
                </div>
              ))}
            </dl>
          )}

          {notes && view === "map" && (
            <>
              <div className="hidden sm:block">
                <MindMap map={notes.map} />
              </div>
              <div className="sm:hidden">
                <MindOutline map={notes.map} />
              </div>
            </>
          )}

          {notes && view === "practice" && (
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => onQuiz(chapter, notes)}
                className="flex items-center gap-2 self-start rounded-full bg-violet px-4 py-2 text-sm text-on-accent hover:bg-violet-strong"
              >
                <Mic size={14} /> Start this quiz
              </button>
              <p className="text-xs text-muted">Voxera asks each question aloud and shows it on screen. Tap an option or say your answer; you get the right answer with the reason, and it is marked in Progress.</p>
              <ol className="flex flex-col gap-2">
                {notes.quiz.map((x, i) => (
                  <li key={i} className="rounded-xl border border-line bg-surface px-3 py-2.5">
                    <p className="text-[14px] text-ink">
                      {i + 1}. {x.q}
                    </p>
                    {x.options && (
                      <ul className="mt-1.5 grid gap-1 sm:grid-cols-2">
                        {x.options.map((o, j) => (
                          <li
                            key={j}
                            className={`rounded-lg border px-2 py-1 text-[13px] ${shown.has(i) && j === x.correct ? "border-violet bg-violet/10 text-violet" : "border-line text-ink/85"}`}
                          >
                            <span className="mr-1.5 font-semibold">{LETTERS[j]}</span>
                            {o}
                          </li>
                        ))}
                      </ul>
                    )}
                    {shown.has(i) ? (
                      <p className="mt-1.5 rounded-lg bg-soft px-2.5 py-1.5 text-[13px] text-ink/85">
                        {x.options && x.correct !== undefined && <span className="font-semibold">Answer: {x.options[x.correct]}. </span>}
                        Why: {x.a}
                      </p>
                    ) : (
                      <button type="button" onClick={() => setShown((s) => new Set(s).add(i))} className="mt-1 text-xs text-violet underline">
                        Show answer and reason
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
