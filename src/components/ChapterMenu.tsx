"use client";

import { Check, ChevronDown } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useDismiss } from "@/hooks/useDismiss";
import { cx } from "@/components/ui";

export interface ChapterOption {
  index: number;
  kicker: string | null;
  name: string;
  read: boolean;
}

export function ChapterMenu({
  chapters,
  current,
  onChoose,
  lang,
  total,
  footer,
}: {
  chapters: ChapterOption[];
  current: number;
  onChoose: (index: number) => void;
  lang?: string;
  total?: number;
  footer?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss<HTMLDivElement>(open, close);
  const listRef = useRef<HTMLUListElement>(null);
  const position = Math.max(0, chapters.findIndex((c) => c.index === current));
  const active = chapters[position];
  const finished = chapters.filter((c) => c.read).length;
  const count = Math.max(total ?? 0, chapters.length);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>("[aria-selected='true']")?.scrollIntoView({ block: "center" });
  }, [open]);

  if (!active) return null;

  return (
    <div ref={ref} className="relative min-w-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Lesson ${position + 1} of ${count}: ${active.name}. Choose a lesson`}
        className={cx(
          "flex min-h-11 max-w-full items-center gap-2 rounded-btn border bg-surface py-1.5 pl-3 pr-2.5 text-left shadow-raise transition hover:border-violet/60",
          open ? "border-violet" : "border-line",
        )}
      >
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="text-sm text-muted">
            Lesson {position + 1} of {count}
          </span>
          <span lang={lang} className="truncate text-base font-medium text-ink">
            {active.name}
          </span>
        </span>
        <ChevronDown size={18} aria-hidden className={cx("shrink-0 text-muted transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-2 w-[24rem] max-w-[calc(100vw-2rem)] animate-[shelf-panel-in_160ms_ease-out] rounded-card border border-line/70 bg-surface p-2 shadow-pop">
          <p className="px-2 pb-2 pt-1 text-sm text-muted">
            {finished} of {count} lessons finished
          </p>
          <ul ref={listRef} role="listbox" aria-label="Lessons" className="max-h-[min(60dvh,28rem)] overflow-y-auto overflow-x-hidden">
            {chapters.map((c, i) => {
              const selected = c.index === current;
              return (
                <li key={c.index}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onChoose(c.index);
                      setOpen(false);
                    }}
                    className={cx(
                      "flex min-h-11 w-full items-center gap-3 rounded-btn px-2.5 py-2 text-left transition",
                      selected ? "bg-violet-soft" : "hover:bg-soft",
                    )}
                  >
                    <span
                      aria-hidden
                      className={cx(
                        "flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums",
                        selected ? "bg-violet text-on-accent" : c.read ? "bg-success-soft text-success" : "bg-soft text-muted",
                      )}
                    >
                      {c.read && !selected ? <Check size={14} /> : i + 1}
                    </span>
                    <span lang={lang} className="min-w-0 flex-1 truncate text-base text-ink">
                      {c.name}
                    </span>
                    {selected ? (
                      <span className="shrink-0 text-sm font-medium text-violet-strong">Reading now</span>
                    ) : c.read ? (
                      <span className="sr-only">Finished</span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
          {footer && <div className="border-t border-line/70 px-1 pt-2">{footer}</div>}
        </div>
      )}
    </div>
  );
}
