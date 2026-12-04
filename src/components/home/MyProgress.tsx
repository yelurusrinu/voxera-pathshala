"use client";

import { MessageCircleQuestion, Play, TrendingUp } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { plainTitle } from "@/components/Bookshelf";
import { Button, Chip, cx, ProgressBar, SheetHeader, Spinner } from "@/components/ui";
import type { CatalogItem } from "@/lib/book/types";
import { resumeLabel, type AttemptRow } from "@/lib/learn/attempt";
import { inProgressAttempts, learnSummary, type Summary } from "@/lib/learn/records";
import { findNcertBook } from "@/lib/ncert/catalog";
import { ncertShelf } from "@/lib/ncert/shelf";

const SHOWN = 5;

const day = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "" : new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

export function MyProgress({
  books,
  bookIds,
  onClose,
  onResume,
}: {
  books: CatalogItem[];
  bookIds?: string[];
  onClose: () => void;
  onResume: (row: AttemptRow) => void;
}) {
  const titleId = useId();
  const [summary, setSummary] = useState<Summary | null | undefined>(undefined);
  const [open, setOpen] = useState<AttemptRow[]>([]);
  const [moreTests, setMoreTests] = useState(false);
  const [moreDoubts, setMoreDoubts] = useState(false);
  const shelf = useMemo(() => new Map(ncertShelf(books).map((b) => [b.id, b])), [books]);
  const name = (id: string) => {
    const b = shelf.get(id);
    return b ? plainTitle(b) : id.replace(/^ncert-/, "");
  };
  const inScope = (id: string) => !bookIds || bookIds.includes(id);

  useEffect(() => {
    let stop = false;
    void Promise.all([learnSummary(), inProgressAttempts()]).then(([s, o]) => {
      if (stop) return;
      setSummary(s);
      setOpen((o ?? []).filter((t) => inScope(t.bookId)));
    });
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => {
      stop = true;
      window.removeEventListener("keydown", key);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose]);

  const finished = useMemo(() => {
    const by = new Map<string, number>();
    for (const p of summary?.progress ?? []) if (p.finished && inScope(p.bookId)) by.set(p.bookId, (by.get(p.bookId) ?? 0) + 1);
    return [...by];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary]);
  const tests = (summary?.tests ?? []).filter((t) => t.status === "done" && inScope(t.bookId)).sort((a, b) => (b.finishedAt ?? b.startedAt).localeCompare(a.finishedAt ?? a.startedAt));
  const doubts = (summary?.doubts ?? []).filter((d) => inScope(d.bookId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-card bg-bg shadow-lift sm:rounded-card">
        <SheetHeader title="My progress" hint="Chapters, tests and doubts" icon={<TrendingUp size={20} aria-hidden />} titleId={titleId} onClose={onClose} />
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          {summary === undefined && (
            <p role="status" className="flex items-center gap-3 py-6 text-base text-muted">
              <Spinner /> Getting your progress…
            </p>
          )}
          {summary === null && (
            <p role="alert" className="rounded-card border border-danger-line bg-danger-soft px-4 py-3 text-base text-danger">
              Your progress could not load right now. Please try again in a moment.
            </p>
          )}

          {open.length > 0 && (
            <section aria-label="Resume your test" className="mb-6">
              {open.slice(0, 2).map((t) => (
                <div key={t.id} className="mb-2 flex items-center gap-3 rounded-card border border-violet/25 bg-violet-soft p-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">Resume your test</p>
                    <p className="truncate text-sm text-muted">{name(t.bookId)}</p>
                    <p className="truncate text-sm text-muted">{resumeLabel(t)}</p>
                  </div>
                  <Button size="sm" className="min-h-11" icon={<Play size={16} aria-hidden />} onClick={() => onResume(t)}>
                    Resume
                  </Button>
                </div>
              ))}
            </section>
          )}

          {summary && (
            <>
              <section aria-labelledby={`${titleId}-ch`}>
                <h3 id={`${titleId}-ch`} className="font-display text-lg font-semibold text-ink">
                  Chapters finished
                </h3>
                {finished.length === 0 ? (
                  <p className="mt-2 text-base text-muted">No chapter finished yet. Finish a lesson and it will show here.</p>
                ) : (
                  <ul className="mt-2 flex flex-col gap-4">
                    {finished.map(([id, count]) => {
                      const total = findNcertBook(id.replace(/^ncert-/, ""))?.chapters;
                      return (
                        <li key={id}>
                          <ProgressBar value={count} max={total ?? Math.max(count, 1)} label={`${name(id)}: ${count}${total ? ` of ${total}` : ""} chapters`} showValue tone="success" size="sm" />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <section aria-labelledby={`${titleId}-t`} className="mt-6">
                <h3 id={`${titleId}-t`} className="font-display text-lg font-semibold text-ink">
                  Tests and quizzes
                </h3>
                {tests.length === 0 ? (
                  <p className="mt-2 text-base text-muted">No finished test yet. Say &ldquo;quiz me&rdquo; in a lesson to try one.</p>
                ) : (
                  <ul className="mt-2 flex flex-col">
                    {(moreTests ? tests : tests.slice(0, SHOWN)).map((t) => {
                      const score = t.score ?? 0;
                      const ratio = t.total ? score / t.total : 0;
                      return (
                        <li key={t.id} className="flex min-h-14 items-center gap-3 border-b border-line/60 py-2 last:border-0">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-base font-semibold text-ink">{t.kind === "test" ? "Whole-book test" : `Lesson ${t.chapter ?? ""} quiz`}</p>
                            <p className="truncate text-sm text-muted">
                              {name(t.bookId)} · {day(t.finishedAt ?? t.startedAt)}
                            </p>
                          </div>
                          <Chip tone={ratio >= 0.75 ? "success" : ratio >= 0.4 ? "warn" : "danger"} className="shrink-0 text-sm">
                            {score} / {t.total ?? 0}
                          </Chip>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {tests.length > SHOWN && <More open={moreTests} total={tests.length} onToggle={() => setMoreTests((v) => !v)} />}
              </section>

              <section aria-labelledby={`${titleId}-d`} className="mt-6">
                <h3 id={`${titleId}-d`} className="font-display flex items-center gap-2 text-lg font-semibold text-ink">
                  <MessageCircleQuestion size={18} aria-hidden className="text-violet-strong" /> My doubts
                </h3>
                {doubts.length === 0 ? (
                  <p className="mt-2 text-base text-muted">No doubts yet. Ask the teacher anything while you read.</p>
                ) : (
                  <ul className="mt-2 flex flex-col gap-3">
                    {(moreDoubts ? doubts : doubts.slice(0, SHOWN)).map((d) => (
                      <li key={d.id} className="rounded-card bg-surface p-3 ring-1 ring-line/70">
                        <p className="text-base font-semibold text-ink">{d.question}</p>
                        <p className={cx("mt-1 text-base leading-relaxed", d.answer ? "text-ink" : "text-muted")}>{d.answer ?? "No answer saved."}</p>
                        <p className="mt-1 text-sm text-muted">
                          {name(d.bookId)}
                          {d.chapter ? ` · lesson ${d.chapter}` : ""}
                          {d.source === "test" ? " · asked in a test" : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
                {doubts.length > SHOWN && <More open={moreDoubts} total={doubts.length} onToggle={() => setMoreDoubts((v) => !v)} />}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function More({ open, total, onToggle }: { open: boolean; total: number; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} className="mt-1 min-h-11 rounded-btn px-2 text-sm font-semibold text-violet-strong hover:bg-soft">
      {open ? "Show fewer" : `Show all ${total}`}
    </button>
  );
}
