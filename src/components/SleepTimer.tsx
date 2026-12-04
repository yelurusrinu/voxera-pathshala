"use client";

import { Timer } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { cx } from "@/components/ui";
import { useDismiss } from "@/hooks/useDismiss";

const OPTIONS: { label: string; minutes: number | null; chapter?: boolean }[] = [
  { label: "10 minutes", minutes: 10 },
  { label: "20 minutes", minutes: 20 },
  { label: "30 minutes", minutes: 30 },
  { label: "1 hour", minutes: 60 },
  { label: "End of this lesson", minutes: null, chapter: true },
];

export function SleepTimer({
  sleep,
  onSleep,
  variant = "tool",
}: {
  sleep: { until: number | null; chapter: boolean };
  onSleep: (minutes: number | null, chapter?: boolean) => void;
  variant?: "tool" | "row";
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
  const label = sleep.chapter ? "Sleep timer: stops at end of lesson" : left ? `Sleep timer: stops in ${left} min` : "Sleep timer";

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
        className={cx(
          "transition-[background-color,border-color,color,transform] duration-150 active:scale-95",
          variant === "row"
            ? "flex min-h-12 w-full items-center gap-3 rounded-btn px-3 text-left text-base font-medium"
            : "inline-flex h-[3.25rem] min-w-[3.25rem] flex-col items-center justify-center gap-1 rounded-btn px-1.5 text-[11px] font-semibold leading-none",
          active ? "bg-violet-soft text-violet-strong" : variant === "row" ? "text-ink hover:bg-soft" : "text-muted hover:bg-soft hover:text-ink",
        )}
      >
        <Timer size={variant === "row" ? 19 : 20} aria-hidden="true" className={variant === "row" && !active ? "text-muted" : undefined} />
        {variant === "row" ? (
          <>
            <span className="flex-1">Sleep timer</span>
            <span className={cx("text-sm", active ? "font-semibold" : "text-muted")}>
              {left ? `${left} min left` : sleep.chapter ? "End of lesson" : "Off"}
            </span>
          </>
        ) : (
          <span className="tabular-nums">{left ? `${left}m left` : sleep.chapter ? "Lesson end" : "Sleep"}</span>
        )}
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Sleep timer"
          className="absolute bottom-full right-0 z-50 mb-2 w-64 animate-[shelf-panel-in_160ms_ease-out] rounded-card border border-line bg-surface p-2 shadow-pop"
        >
          <p className="px-3 pb-2 pt-1.5 font-display text-lg font-semibold text-ink">Stop reading after…</p>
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
              className="flex min-h-11 w-full items-center rounded-btn px-3 text-left text-base text-ink transition-colors hover:bg-violet-soft hover:text-violet-strong"
            >
              {o.label}
            </button>
          ))}
          {active && <div className="mx-2 my-1 h-px bg-line" aria-hidden="true" />}
          {active && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSleep(null);
                setOpen(false);
              }}
              className="mt-1 flex min-h-11 w-full items-center rounded-btn px-3 text-left text-base font-medium text-danger hover:bg-danger-soft"
            >
              Turn off timer
            </button>
          )}
        </div>
      )}
    </div>
  );
}
