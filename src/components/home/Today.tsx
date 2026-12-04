"use client";

import { CalendarClock, ChevronRight, GraduationCap, NotebookPen, Play, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { CatalogItem } from "@/lib/book/types";
import type { ContextState } from "@/lib/context/manager";
import { buildDashboard } from "@/lib/dashboard";
import { resumeLabel, type AttemptRow } from "@/lib/learn/attempt";
import { inProgressAttempts } from "@/lib/learn/records";
import { loadLearner } from "@/lib/learner";
import { useAllNotes } from "@/lib/notes/store";
import { scoped } from "@/lib/profile";

function readContext(id: string): Partial<ContextState> | null {
  try {
    const raw = localStorage.getItem(scoped(`voxera:context:${id}`));
    return raw ? (JSON.parse(raw) as Partial<ContextState>) : null;
  } catch {
    return null;
  }
}

export function Today({
  books,
  teacher,
  onOpenBook,
  onResumeTest,
  onProgress,
}: {
  books: CatalogItem[];
  teacher: boolean;
  onOpenBook: (id: string, chunk?: number) => void;
  onResumeTest: (row: AttemptRow) => void;
  onProgress: () => void;
}) {
  const [now] = useState(() => Date.now());
  const [paused, setPaused] = useState<AttemptRow | null>(null);
  useEffect(() => {
    if (teacher) return;
    let stop = false;
    void inProgressAttempts().then((list) => !stop && setPaused(list?.[0] ?? null));
    return () => {
      stop = true;
    };
  }, [teacher]);
  const due = useMemo(() => buildDashboard(books, readContext, now, loadLearner()).due, [books, now]);
  const allList = useAllNotes();
  const notes = useMemo(() => {
    const list = allList;
    const latest = list.reduce<(typeof list)[number] | null>((a, n) => (!a || n.updatedAt > a.updatedAt ? n : a), null);
    return { count: list.length, bookId: latest?.bookId };
  }, [allList]);

  if (teacher) {
    return (
      <Link
        href="/teacher"
        className="mt-5 flex min-h-12 items-center gap-3 rounded-card border border-violet/25 bg-violet-soft px-4 py-3 text-base text-ink transition-colors hover:border-violet/50 sm:mt-8"
      >
        <GraduationCap size={22} aria-hidden className="shrink-0 text-violet-strong" />
        <span className="min-w-0 flex-1">
          <span className="font-semibold">Teacher view.</span> Make classes and give homework.
        </span>
        <span className="flex shrink-0 items-center gap-0.5 font-semibold text-violet-strong">
          Open <ChevronRight size={18} aria-hidden />
        </span>
      </Link>
    );
  }

  const title = paused ? (books.find((b) => b.id === paused.bookId)?.title ?? "") : "";

  return (
    <section aria-labelledby="today-title" className="mt-6 sm:mt-10">
      <h2 id="today-title" className="font-display text-xl font-semibold leading-tight text-ink sm:text-2xl">
        Today
      </h2>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] items-start gap-3 sm:gap-4 lg:grid-cols-2">
        {paused && (
          <div className="flex min-w-0 items-center gap-3 rounded-card border border-violet/25 bg-violet-soft p-4">
            <div className="min-w-0 flex-1">
              <p className="font-display text-lg font-semibold text-ink">Resume your test</p>
              <p className="truncate text-sm text-muted">{title ? `${title} · ` : ""}{resumeLabel(paused)}</p>
            </div>
            <button
              type="button"
              onClick={() => onResumeTest(paused)}
              className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-btn bg-violet px-4 font-semibold text-on-accent transition-colors hover:bg-violet-strong"
            >
              <Play size={16} aria-hidden /> Resume
            </button>
          </div>
        )}
        {due.length > 0 && (
          <div className="min-w-0 rounded-card bg-surface p-4 shadow-card ring-1 ring-line/70">
            <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.06em] text-violet-strong">
              <CalendarClock size={18} aria-hidden />
              <span className="min-w-0 flex-1">Revise today</span>
              <span className="shrink-0 text-sm font-semibold normal-case tracking-normal text-muted">{due.length} to revise</span>
            </h3>
            <ul className="-mx-2 mt-2 flex flex-col">
              {due.slice(0, 2).map((d) => (
                <li key={`${d.bookId}:${d.idea}`}>
                  <button
                    type="button"
                    onClick={() => onOpenBook(d.bookId, d.chunk)}
                    className="flex min-h-11 w-full items-center gap-3 rounded-btn px-2 py-2 text-left transition-colors hover:bg-soft"
                  >
                    <span aria-hidden className="size-2 shrink-0 rounded-full bg-violet" />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 break-words text-base text-ink">{d.idea}</span>
                      <span className="block truncate text-sm text-muted">{d.bookTitle}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {notes.count > 0 && notes.bookId && (
          <Row icon={<NotebookPen size={20} aria-hidden />} onClick={() => onOpenBook(notes.bookId!)}>
            <span className="font-semibold">My notes</span> · {notes.count} {notes.count === 1 ? "note" : "notes"}
          </Row>
        )}
        <Row icon={<TrendingUp size={20} aria-hidden />} onClick={onProgress}>
          <span className="font-semibold">My progress</span> · chapters, tests and doubts
        </Row>
      </div>
    </section>
  );
}

function Row({ icon, onClick, children }: { icon: React.ReactNode; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-14 min-w-0 items-center gap-3 rounded-card bg-surface px-4 py-3 text-left shadow-card ring-1 ring-line/70 transition-colors hover:ring-violet/40"
    >
      <span className="shrink-0 text-violet-strong">{icon}</span>
      <span className="min-w-0 flex-1 text-base text-ink">{children}</span>
      <ChevronRight size={18} aria-hidden className="shrink-0 text-muted" />
    </button>
  );
}
