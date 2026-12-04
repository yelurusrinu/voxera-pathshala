"use client";

import { readText } from "@/lib/home/serverProgress";
import { CalendarClock, Flame, HelpCircle, MessageCircle, Share2, Target } from "lucide-react";
import { useMemo, useState } from "react";
import type { CatalogItem } from "@/lib/book/types";
import type { ContextState } from "@/lib/context/manager";
import { buildDashboard, reportText } from "@/lib/dashboard";
import { Button, ProgressBar } from "@/components/ui";
import { useReadProgress } from "@/components/Bookshelf";
import { loadLearner } from "@/lib/learner";
import { useSession } from "@/lib/auth-client";
import { scoped } from "@/lib/profile";
import { loadStats, minutesSince, streak } from "@/lib/stats";

function readContext(id: string): Partial<ContextState> | null {
  try {
    const raw = localStorage.getItem(scoped(`voxera:context:${id}`));
    return raw ? (JSON.parse(raw) as Partial<ContextState>) : null;
  } catch {
    return null;
  }
}

export function StudyDashboard({ books, onOpen }: { books: CatalogItem[]; onOpen: (id: string, chunk?: number) => void }) {
  const [now] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);
  const { percent } = useReadProgress(books);
  const data = useMemo(() => {
    const d = buildDashboard(books, readContext, now, loadLearner());
    return { ...d, units: d.units.map((u) => ({ ...u, percent: percent.get(u.id) ?? 0 })) };
  }, [books, now, percent]);
  const stats = useMemo(() => {
    const s = loadStats();
    return { streak: streak(s), week: minutesSince(s, 7) };
  }, []);
  const name = (useSession().data?.user as { name?: string } | undefined)?.name?.trim() || "Me";

  if (data.units.length === 0) return null;
  const accuracy = data.answered ? Math.round((data.understood / data.answered) * 100) : null;

  const share = async () => {
    const text = reportText(data, name, stats.streak, stats.week);
    try {
      if (navigator.share) {
        await navigator.share({ title: "Study progress", text });
        return;
      }
    } catch {
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {}
  };

  const report = reportText(data, name, stats.streak, stats.week);
  const empty = stats.streak === 0 && data.answered === 0 && data.due.length === 0 && data.doubts.length === 0;
  const quiet = "text-muted hover:text-ink";

  return (
    <section aria-labelledby="my-progress" className="mt-16 sm:mt-20">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h2 id="my-progress" className="font-display text-2xl font-semibold leading-tight text-ink sm:text-3xl">
            My progress
          </h2>
          <p className="mt-1 text-base text-muted">
            {[name === "Me" ? "" : name, data.learner ?? "Books started, answers and ideas to revise."].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" icon={<Share2 size={16} aria-hidden />} onClick={() => void share()} className={quiet}>
            {copied ? "Copied" : "Share with parent or teacher"}
          </Button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(report)}`}
            target="_blank"
            rel="noreferrer"
            className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-btn px-4 text-[0.95rem] font-semibold transition-colors hover:bg-soft ${quiet}`}
          >
            <MessageCircle size={16} aria-hidden />
            Send on WhatsApp
          </a>
        </div>
      </div>

      {empty ? (
        <p className="mt-5 text-lg text-muted">Start a quiz to see your progress here.</p>
      ) : (
        <dl className="mt-7 grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4 sm:gap-x-10">
          <Stat icon={Flame} value={`${stats.streak}`} label={stats.streak === 1 ? "day in a row" : "days in a row"} />
          <Stat icon={Target} value={accuracy === null ? "–" : `${accuracy}%`} label={data.answered ? `answers right (${data.understood} of ${data.answered})` : "answers right"} />
          <Stat icon={CalendarClock} value={`${data.due.length}`} label="ideas to revise" />
          <Stat icon={HelpCircle} value={`${data.doubts.length}`} label="doubts asked" />
        </dl>
      )}

      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-14">
        <div className="min-w-0">
          <h3 className="font-display text-xl font-semibold text-ink">Your books</h3>
          <ul className="mt-3 divide-y divide-line/80 border-y border-line/80">
            {data.units.map((u) => (
              <li key={u.id}>
                <button
                  type="button"
                  onClick={() => onOpen(u.id)}
                  className="group -mx-3 block w-[calc(100%+1.5rem)] rounded-btn px-3 py-3.5 text-left transition-colors hover:bg-surface"
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate text-base font-semibold text-ink group-hover:text-violet-strong">{u.title}</span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-ink">{u.percent > 0 && u.percent < 1 ? "Just started" : `${Math.round(u.percent)}%`}</span>
                  </span>
                  <ProgressBar label={`${u.title}: ${readText(u.percent)}`} value={u.percent} size="sm" className="mt-2" />
                  <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
                    {u.subject && <span>{u.subject}</span>}
                    <span>{u.answered > 0 ? `${u.understood} of ${u.answered} right` : "No quiz yet"}</span>
                    {u.lastTest && (
                      <span>
                        Last test {u.lastTest.score}/{u.lastTest.total}
                      </span>
                    )}
                    {u.due > 0 && <span className="font-medium text-warn">{u.due} to revise</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="min-w-0">
          <h3 className="font-display text-xl font-semibold text-ink">Ideas to revise</h3>
          {data.due.length === 0 ? (
            <p className="mt-3 text-base text-ink">Nothing to revise today. Take a quiz to keep it that way.</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-1">
              {data.due.slice(0, 6).map((d) => (
                <li key={`${d.bookId}:${d.idea}`}>
                  <button
                    type="button"
                    onClick={() => onOpen(d.bookId, d.chunk)}
                    className="group -mx-3 flex min-h-11 w-[calc(100%+1.5rem)] items-start gap-3 rounded-btn px-3 py-2.5 text-left transition-colors hover:bg-surface"
                  >
                    <span aria-hidden className="mt-2 size-2 shrink-0 rounded-full bg-violet" />
                    <span className="min-w-0">
                      <span className="block truncate text-base text-ink group-hover:text-violet-strong">{d.idea}</span>
                      <span className="block truncate text-sm text-muted">{d.bookTitle}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-sm leading-relaxed text-muted">Ideas you missed come back after 1, 3 and 7 days until you get them right.</p>
        </div>
      </div>
    </section>
  );
}

function Stat({ icon: Icon, value, label }: { icon: typeof Flame; value: string; label: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <dt className="order-2 flex items-center gap-1.5 text-sm leading-snug text-muted">
        <Icon size={15} className="shrink-0 text-muted" aria-hidden />
        {label}
      </dt>
      <dd className="font-display order-1 text-4xl font-semibold tabular-nums leading-none text-ink sm:text-[2.75rem]">{value}</dd>
    </div>
  );
}
