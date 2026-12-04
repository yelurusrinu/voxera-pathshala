"use client";

import { Keyboard } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useDismiss } from "@/hooks/useDismiss";
import { cx, SheetHeader } from "@/components/ui";

const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ["Space"], label: "Start or stop talking" },
  { keys: ["←", "→"], label: "Previous or next page" },
  { keys: ["Enter"], label: "Options for the selected paragraph" },
  { keys: ["Tab"], label: "Move to the next paragraph or button" },
  { keys: ["Esc"], label: "Close a panel" },
  { keys: ["?"], label: "Show this list" },
];

export function ShortcutsHelp() {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss<HTMLDivElement>(open, close);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "?" || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      e.preventDefault();
      setOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div ref={ref} className="relative max-sm:hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Keyboard shortcuts"
        title="Keyboard shortcuts (?)"
        className={cx(
          "inline-flex size-11 items-center justify-center rounded-btn transition-colors active:translate-y-px",
          open ? "bg-violet-soft text-violet-strong" : "text-ink hover:bg-soft",
        )}
      >
        <Keyboard size={20} aria-hidden />
      </button>
      {open && (
        <div
          role="dialog"
          aria-labelledby="shortcuts-title"
          className="absolute right-0 top-full z-50 mt-2 w-[24rem] max-w-[calc(100vw-2rem)] origin-top-right animate-[shelf-panel-in_180ms_var(--ease-soft)] overflow-hidden rounded-card border border-line/70 bg-surface shadow-pop"
        >
          <SheetHeader
            title="Keyboard shortcuts"
            titleId="shortcuts-title"
            hint="Press ? to open this list"
            icon={<Keyboard size={20} aria-hidden />}
            onClose={close}
          />
          <dl className="divide-y divide-line/70 px-4 py-1 sm:px-5">
            {SHORTCUTS.map((s) => (
              <div key={s.label} className="flex min-h-12 items-center justify-between gap-4 py-2">
                <dt className="text-ink">{s.label}</dt>
                <dd className="flex shrink-0 gap-1">
                  {s.keys.map((k) => (
                    <kbd
                      key={k}
                      className="min-w-9 rounded-lg border border-b-[3px] border-line bg-raised px-2 py-1 text-center font-sans text-sm font-semibold text-ink"
                    >
                      {k}
                    </kbd>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}
