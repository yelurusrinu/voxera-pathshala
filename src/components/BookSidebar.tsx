"use client";

import { Bookmark as BookmarkIcon, Check, ListTree, PanelLeftClose, Play, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Book } from "@/lib/book/types";
import type { Bookmark } from "@/lib/context/manager";

type Tab = "contents" | "saved";

export function BookSidebar({
  book,
  furthestRead,
  current,
  bookmarks,
  onChapter,
  onPassage,
  onClose,
  variant,
}: {
  book: Book;
  furthestRead: number;
  current: number;
  bookmarks: Bookmark[];
  onChapter: (firstChunk: number) => void;
  onPassage: (chunk: number) => void;
  onClose: () => void;
  variant: "panel" | "drawer";
}) {
  const [tab, setPicked] = useState<Tab>("contents");
  const listRef = useRef<HTMLOListElement>(null);
  const tabs: { value: Tab; label: string; icon: typeof ListTree }[] = [
    { value: "contents", label: "Contents", icon: ListTree },
    { value: "saved", label: bookmarks.length ? `Saved ${bookmarks.length}` : "Saved", icon: BookmarkIcon },
  ];

  useEffect(() => {
    if (tab !== "contents") return;
    listRef.current?.querySelector<HTMLElement>("[aria-current='true']")?.scrollIntoView({ block: "nearest" });
  }, [tab, current]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-3">
        <div className="min-w-0">
          <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-muted">In this book</div>
          <div lang={book.lang} className="truncate font-serif text-[15px] text-ink">
            {book.title}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={variant === "panel" ? "Hide sidebar" : "Close sidebar"}
          title={variant === "panel" ? "Hide sidebar" : "Close"}
          className="shrink-0 rounded-full p-2 text-muted transition hover:bg-soft hover:text-ink active:scale-95"
        >
          {variant === "panel" ? <PanelLeftClose size={17} /> : <X size={18} />}
        </button>
      </div>

      <div role="tablist" aria-label="Sidebar sections" className="mx-3 grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-soft p-1">
        {tabs.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setPicked(value)}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs transition ${
              tab === value ? "bg-surface text-violet shadow-raise" : "text-ink/70 hover:text-ink"
            }`}
          >
            <Icon size={13} />
            {label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4 pt-2 [scrollbar-width:thin]" role="tabpanel">
        {tab === "contents" && (
          <ol ref={listRef} aria-label="Contents" className="flex flex-col gap-px">
            {book.chapters.map((c) => {
              const here = c.index === current;
              const done = c.lastChunk <= furthestRead;
              return (
                <li key={c.index}>
                  <button
                    type="button"
                    aria-current={here ? "true" : undefined}
                    onClick={() => onChapter(c.firstChunk)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                      here ? "bg-violet/10 text-violet" : "text-ink hover:bg-soft"
                    }`}
                  >
                    <span className="flex size-4 shrink-0 items-center justify-center">
                      {here ? (
                        <Play size={11} fill="currentColor" strokeWidth={0} aria-label="Current chapter" />
                      ) : done ? (
                        <Check size={13} className="text-violet" aria-label="Finished" />
                      ) : (
                        <span className="size-1.5 rounded-full bg-line" />
                      )}
                    </span>
                    <span lang={book.lang} className={`min-w-0 flex-1 truncate font-serif text-sm ${done && !here ? "text-ink/70" : ""}`}>
                      {c.title}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}

        {tab === "saved" &&
          (bookmarks.length === 0 ? (
            <p className="px-3 py-2 text-xs leading-relaxed text-muted">
              Tap a paragraph and choose Save, or say &ldquo;remember this line&rdquo; while listening.
            </p>
          ) : (
            <ul className="flex flex-col gap-px">
              {[...bookmarks].reverse().map((b) => (
                <li key={b.id}>
                  <button
                    type="button"
                    onClick={() => onPassage(b.chunk)}
                    className="w-full rounded-xl px-3 py-2 text-left transition hover:bg-soft"
                  >
                    <div lang={book.lang} className="truncate text-[11px] text-cite-ink">
                      {book.chunks[b.chunk]?.chapterTitle}
                    </div>
                    <p lang={book.lang} className="mt-0.5 line-clamp-3 font-serif text-[13px] leading-snug text-ink/85">
                      &ldquo;{b.text}&rdquo;
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          ))}

      </div>
    </div>
  );
}
