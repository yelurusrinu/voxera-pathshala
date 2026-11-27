"use client";

import { Moon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useDismiss } from "@/hooks/useDismiss";

const OPTIONS: { label: string; minutes: number | null; chapter?: boolean }[] = [
  { label: "10 minutes", minutes: 10 },
  { label: "20 minutes", minutes: 20 },
  { label: "30 minutes", minutes: 30 },
  { label: "1 hour", minutes: 60 },
  { label: "End of this chapter", minutes: null, chapter: true },
];

export function SleepTimer({
  sleep,
  onSleep,
}: {
  sleep: { until: number | null; chapter: boolean };
  onSleep: (minutes: number | null, chapter?: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss<HTMLDivElement>(open, close);
  const active = sleep.until !== null || sleep.chapter;

  useEffect(() => {
    if (!sleep.until) return;
    const id = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(id);
  }, [sleep.until]);

  const left = sleep.until ? Math.max(1, Math.ceil((sleep.until - now - 1000) / 60000)) : null;
  const label = sleep.chapter ? "Sleep at chapter end" : left ? `Sleep in ${left} min` : "Sleep timer";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => {
          setNow(Date.now());
          setOpen((o) => !o);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        className={`flex items-center gap-1 rounded-full border p-2 text-xs transition ${
          active ? "border-violet bg-violet/10 text-violet" : "border-line bg-surface text-muted hover:text-ink"
        }`}
      >
        <Moon size={18} />
        {left && <span className="pr-0.5 tabular-nums">{left}</span>}
      </button>
      {open && (
        <div role="menu" aria-label="Sleep timer" className="absolute animate-[shelf-panel-in_160ms_ease-out] bottom-full right-0 z-50 mb-2 w-52 rounded-2xl border border-line bg-surface p-1.5 shadow-pop">
          <div className="px-3 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-muted">Stop reading after</div>
          {OPTIONS.map((o) => (
            <button
              key={o.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setNow(Date.now());
                onSleep(o.minutes, o.chapter);
                setOpen(false);
              }}
              className="block w-full rounded-xl px-3 py-2 text-left text-sm text-ink hover:bg-soft"
            >
              {o.label}
            </button>
          ))}
          {active && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSleep(null);
                setOpen(false);
              }}
              className="block w-full rounded-xl px-3 py-2 text-left text-sm text-danger hover:bg-danger-soft"
            >
              Turn off
            </button>
          )}
        </div>
      )}
    </div>
  );
}
