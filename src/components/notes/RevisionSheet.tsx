"use client";

import { dateOnly } from "@/lib/home/date";
import { Printer, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { cleanLessonTitle, lessonNumber } from "@/components/OriginalPages";
import { Button, ToggleChip } from "@/components/ui";
import type { Book } from "@/lib/book/types";
import { NOTE_LABEL, type MyNote, type NoteType } from "@/lib/notes/store";

const KEEN: NoteType[] = ["important", "formula", "exam"];

const PRINT_CSS = `
@media print {
  body > :not(.revision-root) { display: none !important; }
  .revision-root { position: static !important; display: block !important; overflow: visible !important; background: #fff !important; }
  .revision-root * { color: #000 !important; background: transparent !important; box-shadow: none !important; }
  .revision-root .no-print { display: none !important; }
  .revision-root .rev-page { max-width: none !important; margin: 0 !important; padding: 0 !important; border: 0 !important; }
  .revision-root .rev-lesson { break-inside: avoid-page; }
  .revision-root .rev-note { break-inside: avoid; }
  @page { margin: 16mm; }
}
`;

export function loadedPoints(book: Book, position: number): string[] {
  const given = book.notes?.[position]?.points;
  if (given?.length) return given;
  try {
    const saved = localStorage.getItem(`voxera:notes:${book.id}:${position}`);
    const points = saved ? (JSON.parse(saved) as { points?: unknown }).points : null;
    return Array.isArray(points) ? points.filter((p): p is string => typeof p === "string") : [];
  } catch {
    return [];
  }
}

export function RevisionSheet({ book, notes, onClose }: { book: Book; notes: MyNote[]; onClose: () => void }) {
  const [keenOnly, setKeenOnly] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const sections = useMemo(() => {
    const shown = keenOnly ? notes.filter((n) => KEEN.includes(n.type)) : notes;
    return book.chapters
      .map((chapter, position) => ({
        chapter,
        position,
        points: loadedPoints(book, position),
        notes: shown.filter((n) => n.lesson === chapter.index).sort((a, b) => a.createdAt - b.createdAt),
      }))
      .filter((s) => s.points.length > 0 || s.notes.length > 0);
  }, [book, notes, keenOnly]);

  const date = dateOnly(new Date().toISOString());

  return createPortal(
    <div className="revision-root fixed inset-0 z-[65] overflow-y-auto overflow-x-hidden bg-bg pb-[env(safe-area-inset-bottom)]">
      <style>{PRINT_CSS}</style>
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-line/80 bg-surface px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-5">
        <Button variant="ghost" onClick={onClose} icon={<X size={18} aria-hidden />} className="-ml-1 text-muted hover:text-ink">
          Close
        </Button>
        <ToggleChip pressed={keenOnly} onPressedChange={setKeenOnly}>
          Only important, formula and exam
        </ToggleChip>
        <span className="flex-1" />
        <Button onClick={() => window.print()} icon={<Printer size={18} aria-hidden />}>
          Print or save as PDF
        </Button>
      </div>

      <article className="rev-page mx-auto w-full max-w-3xl px-4 pb-16 pt-6 text-ink sm:px-8">
        <header className="border-b-2 border-ink pb-3">
          <p className="text-sm font-semibold text-violet-strong">Revision sheet</p>
          <h1 lang={book.lang} className="font-display text-[1.75rem] font-semibold leading-tight">
            {book.title}
          </h1>
          <p className="mt-1 text-sm text-muted">Made on {date}</p>
        </header>

        {sections.length === 0 ? (
          <p className="mt-8 text-base text-muted">
            Nothing to revise yet. Add a note while you read, or open a lesson&rsquo;s key points, and they will appear here.
          </p>
        ) : (
          sections.map(({ chapter, position, points, notes: mine }) => (
            <section key={chapter.index} className="rev-lesson mt-7">
              <h2 lang={book.lang} className="font-display text-xl font-semibold leading-snug">
                Lesson {lessonNumber(book, position)}: {cleanLessonTitle(chapter.title)}
              </h2>
              {points.length > 0 && (
                <>
                  <h3 className="mt-3 text-sm font-semibold uppercase tracking-wide text-muted">Key points</h3>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-base leading-relaxed">
                    {points.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                </>
              )}
              {mine.length > 0 && (
                <>
                  <h3 className="mt-4 text-sm font-semibold uppercase tracking-wide text-muted">My notes</h3>
                  <ul className="mt-1 space-y-3">
                    {mine.map((n) => (
                      <li key={n.id} className="rev-note border-l-[3px] border-violet/60 pl-3">
                        <p className="text-sm font-semibold text-violet-strong">
                          {NOTE_LABEL[n.type]}
                          {n.page ? ` · page ${n.page}` : ""}
                        </p>
                        {n.quote && <p lang={book.lang} className="font-serif text-base italic leading-snug text-muted">&ldquo;{n.quote}&rdquo;</p>}
                        {n.text && <p className="whitespace-pre-wrap text-base leading-relaxed">{n.text}</p>}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          ))
        )}
      </article>
    </div>,
    document.body,
  );
}
