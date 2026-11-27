"use client";

import { CalendarClock, Flame, HelpCircle, Share2, Target } from "lucide-react";
import { useMemo, useState } from "react";
import type { CatalogItem } from "@/lib/book/types";
import type { ContextState } from "@/lib/context/manager";
import { buildDashboard, reportText } from "@/lib/dashboard";
import { loadLearner } from "@/lib/learner";
import { activeProfileId, listProfiles, scoped } from "@/lib/profile";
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
  const data = useMemo(() => buildDashboard(books, readContext, now, loadLearner()), [books, now]);
  const stats = useMemo(() => {
    const s = loadStats();
    return { streak: streak(s), week: minutesSince(s, 7) };
  }, []);
  const name = useMemo(() => listProfiles().find((p) => p.id === activeProfileId())?.name ?? "Me", []);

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

  return (
    <section aria-label="My study" className="mt-12 animate-[fade-up_420ms_ease-out] rounded-[28px] border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-[0.24em] text-violet">My study</div>
          <h2 className="mt-1 font-serif text-2xl text-ink">
            {name}
            {data.learner && <span className="text-base text-muted"> · {data.learner}</span>}
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void share()}
            className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs text-ink hover:border-violet hover:text-violet"
          >
            <Share2 size={13} /> {copied ? "Copied" : "Share with parent or teacher"}
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(reportText(data, name, stats.streak, stats.week))}`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs text-ink hover:border-violet hover:text-violet"
          >
            WhatsApp
          </a>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile icon={Flame} value={`${stats.streak}`} label="day streak" />
        <Tile icon={Target} value={accuracy === null ? "–" : `${accuracy}%`} label={`${data.understood}/${data.answered} answers right`} />
        <Tile icon={CalendarClock} value={`${data.due.length}`} label="ideas to revise" />
        <Tile icon={HelpCircle} value={`${data.doubts.length}`} label="doubts asked" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <ul className="flex flex-col gap-2" aria-label="Units">
          {data.units.map((u) => (
            <li key={u.id}>
              <button type="button" onClick={() => onOpen(u.id)} className="w-full rounded-2xl border border-line px-4 py-3 text-left transition hover:border-violet">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-medium text-ink">{u.title}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted">{u.percent}% read</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-soft">
                  <div className="h-full rounded-full bg-violet" style={{ width: `${u.percent}%` }} />
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-3 text-[11px] text-muted">
                  {u.subject && <span>{u.subject}</span>}
                  <span>
                    {u.understood}/{u.answered} right
                  </span>
                  {u.lastTest && (
                    <span>
                      Test {u.lastTest.score}/{u.lastTest.total}
                    </span>
                  )}
                  {u.due > 0 && <span className="text-danger">{u.due} to revise</span>}
                </div>
              </button>
            </li>
          ))}
        </ul>

        <div>
          <h3 className="text-[11px] font-medium uppercase tracking-[0.2em] text-muted">Revise today</h3>
          {data.due.length === 0 ? (
            <p className="mt-2 text-sm text-muted">Nothing due. Take a quiz or a whole-book test to keep it that way.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1">
              {data.due.slice(0, 6).map((d) => (
                <li key={`${d.bookId}:${d.idea}`}>
                  <button type="button" onClick={() => onOpen(d.bookId, d.chunk)} className="w-full rounded-xl px-3 py-2 text-left hover:bg-soft">
                    <span className="block truncate text-sm text-ink">{d.idea}</span>
                    <span className="block truncate text-[11px] text-muted">{d.bookTitle}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[11px] text-muted">Missed ideas come back after 1, 3 and 7 days until you get them right.</p>
        </div>
      </div>
    </section>
  );
}

function Tile({ icon: Icon, value, label }: { icon: typeof Flame; value: string; label: string }) {
  return (
    <div className="rounded-2xl bg-soft px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-violet">
        <Icon size={14} />
        <span className="font-serif text-xl text-ink">{value}</span>
      </div>
      <div className="mt-0.5 text-[11px] leading-tight text-muted">{label}</div>
    </div>
  );
}
