"use client";

import { Keyboard, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useDismiss } from "@/hooks/useDismiss";

const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ["Space"], label: "Start talking · interrupt · pause listening" },
  { keys: ["←", "→"], label: "Previous / next page" },
  { keys: ["Enter"], label: "Actions for the focused paragraph" },
  { keys: ["Tab"], label: "Move between paragraphs and controls" },
  { keys: ["Esc"], label: "Close a panel or clear the selection" },
  { keys: ["?"], label: "Show these shortcuts" },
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
        className={`rounded-full p-2 transition hover:bg-soft active:scale-95 ${open ? "bg-soft text-violet" : "text-ink"}`}
      >
        <Keyboard size={18} />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Keyboard shortcuts"
          className="absolute right-0 top-full z-50 mt-2 w-[22rem] animate-[shelf-panel-in_160ms_ease-out] rounded-2xl border border-line bg-surface p-4 shadow-pop"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">Keyboard shortcuts</h2>
            <button
              type="button"
              onClick={close}
              aria-label="Close keyboard shortcuts"
              className="-mr-1.5 rounded-full p-1.5 text-muted transition hover:bg-soft hover:text-ink"
            >
              <X size={14} />
            </button>
          </div>
          <dl className="mt-3 flex flex-col gap-2.5">
            {SHORTCUTS.map((s) => (
              <div key={s.label} className="flex items-center justify-between gap-4">
                <dt className="text-sm text-ink/85">{s.label}</dt>
                <dd className="flex shrink-0 gap-1">
                  {s.keys.map((k) => (
                    <kbd
                      key={k}
                      className="min-w-7 rounded-md border border-line border-b-2 bg-soft px-1.5 py-0.5 text-center text-xs text-ink"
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
