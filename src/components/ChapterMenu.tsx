"use client";

import { BookOpen, Check, ChevronDown } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDismiss } from "@/hooks/useDismiss";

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
}: {
  chapters: ChapterOption[];
  current: number;
  onChoose: (index: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss<HTMLDivElement>(open, close);
  const listRef = useRef<HTMLUListElement>(null);
  const active = chapters.find((c) => c.index === current) ?? chapters[0];

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>("[aria-selected='true']")?.scrollIntoView({ block: "center" });
  }, [open]);

  return (
    <div ref={ref} className="relative min-w-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Chapter: ${active.kicker ? `${active.kicker}, ` : ""}${active.name}. Choose a chapter`}
        className={`group flex max-w-full items-center gap-3 rounded-2xl border bg-surface py-2 pl-3 pr-3.5 text-left shadow-raise transition hover:border-violet/60 ${
          open ? "border-violet/60" : "border-line"
        }`}
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet/10 text-violet">
          <BookOpen size={16} />
        </span>
        <span className="flex min-w-0 flex-col leading-tight">
          {active.kicker && (
            <span className="text-[10px] font-medium uppercase tracking-[0.18em] text-violet">{active.kicker}</span>
          )}
          <span className="truncate font-serif text-[15px] text-ink">{active.name}</span>
        </span>
        <ChevronDown
          size={16}
          className={`ml-1 shrink-0 text-muted transition-transform group-hover:text-ink ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <ul
          ref={listRef}
          role="listbox"
          aria-label="Chapters"
          className="absolute animate-[shelf-panel-in_160ms_ease-out] left-0 top-full z-50 mt-2 max-h-[min(60vh,28rem)] w-[22rem] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-pop"
        >
          {chapters.map((c) => {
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
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition ${
                    selected ? "bg-violet/10" : "hover:bg-soft"
                  }`}
                >
                  <span
                    className={`w-12 shrink-0 text-[10px] font-medium uppercase tracking-[0.14em] ${
                      selected ? "text-violet" : "text-muted"
                    }`}
                  >
                    {c.kicker?.replace(/^(Chapter|Story|Letter)\s+/i, "") ?? ""}
                  </span>
                  <span className={`min-w-0 flex-1 truncate font-serif text-sm ${selected ? "text-violet" : "text-ink"}`}>
                    {c.name}
                  </span>
                  {selected ? (
                    <span className="shrink-0 text-[10px] uppercase tracking-[0.12em] text-violet">Here</span>
                  ) : c.read ? (
                    <Check size={14} className="shrink-0 text-muted" aria-label="Read" />
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
