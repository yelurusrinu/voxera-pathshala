"use client";

import { BookOpen, ChevronRight, Users } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ShelfVolume } from "@/components/Bookshelf";
import { Button, cx, EmptyState } from "@/components/ui";
import { useClasses } from "@/hooks/useClasses";
import type { CatalogItem } from "@/lib/book/types";
import { homeworkSummary } from "@/lib/home/classes";
import { ncertShelf } from "@/lib/ncert/shelf";

const TONE = { late: "text-danger", soon: "text-warn", later: "text-muted", none: "text-muted" };

export function MyClasses({ books, refresh, onJoin }: { books: CatalogItem[]; refresh: number; onJoin: () => void }) {
  const state = useClasses(refresh);
  const shelf = useMemo(() => new Map(ncertShelf(books).map((b) => [b.id, b])), [books]);
  const [now] = useState(() => Date.now());

  return (
    <section aria-labelledby="classes-title" className="mt-6 sm:mt-10">
      <div className="flex items-center justify-between gap-3">
        <h2 id="classes-title" className="font-display text-xl font-semibold leading-tight text-ink sm:text-2xl">
          My classes
        </h2>
        {state.status === "ready" && state.classes.length > 0 && (
          <Button variant="ghost" size="sm" onClick={onJoin} icon={<Users size={16} aria-hidden />} className="min-h-11 text-violet-strong">
            Join a class
          </Button>
        )}
      </div>

      <div className="mt-3">
        {state.status === "loading" && (
          <div aria-busy="true" aria-label="Loading your classes" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1].map((i) => (
              <span key={i} className="skeleton block h-28 rounded-card" />
            ))}
          </div>
        )}
        {state.status === "error" && (
          <p role="alert" className="rounded-card border border-danger-line bg-danger-soft px-4 py-3 text-base text-danger">
            Your classes could not load right now. You can still read any book below.
          </p>
        )}
        {state.status === "ready" && state.classes.length === 0 && (
          <EmptyState
            icon={<Users size={26} aria-hidden />}
            title="You are not in a class yet"
            message="Have a code from your teacher? Join the class to see its book, homework and notes in one place. You can always read any book below."
            action={<Button onClick={onJoin}>Join a class</Button>}
            className="py-8"
          />
        )}
        {state.status === "ready" && state.classes.length > 0 && (
          <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            {state.classes.map((c) => {
              const mine = state.homework.filter((a) => a.classId === c.id);
              const { open, due } = homeworkSummary(mine, now);
              const covers = c.books.map((id) => shelf.get(id)).filter((b): b is CatalogItem => !!b).slice(0, 3);
              const fresh = state.news.has(c.id);
              return (
                <li key={c.id}>
                  <Link
                    href={`/library/class/${encodeURIComponent(c.id)}`}
                    className="group flex min-h-28 items-center gap-4 rounded-card bg-surface p-3.5 shadow-card ring-1 ring-line/70 transition-[box-shadow,transform] hover:-translate-y-0.5 hover:ring-violet/40"
                  >
                    <span aria-hidden className="flex shrink-0 -space-x-4">
                      {covers.length === 0 ? (
                        <span className="flex aspect-[5/7] w-14 items-center justify-center rounded-[3px_6px_6px_3px] bg-violet-soft text-violet-strong">
                          <BookOpen size={20} aria-hidden />
                        </span>
                      ) : (
                        covers.map((b, i) => (
                          <span key={b.id} className="block w-14 shrink-0 rounded-[3px_6px_6px_3px] shadow-[0_6px_14px_-6px_rgb(var(--shade)/0.5)]" style={{ zIndex: 3 - i }}>
                            <ShelfVolume book={b} eager high className="rounded-[3px_6px_6px_3px] [&_.line-clamp-4]:text-[0.55rem] [&_.line-clamp-4]:leading-tight" />
                          </span>
                        ))
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start gap-2">
                        <span className="font-display min-w-0 flex-1 text-lg font-semibold leading-snug text-ink">{c.name}</span>
                        {fresh && (
                          <span className="mt-2 size-3 shrink-0 rounded-full bg-violet" role="img" aria-label="New announcement" />
                        )}
                      </span>
                      {c.teacherName && <span className="block truncate text-sm text-muted">{c.teacherName}</span>}
                      <span className="mt-1.5 block text-sm font-medium text-ink">
                        {open > 0 ? `${open} homework to do` : "No homework right now"}
                        {open > 0 && due.text && <span className={cx("font-medium", TONE[due.tone])}> · {due.text}</span>}
                      </span>
                    </span>
                    <ChevronRight size={18} aria-hidden className="shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
