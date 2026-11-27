"use client";

import { Search } from "lucide-react";
import { useCallback, useState, type FormEvent } from "react";
import { useDismiss } from "@/hooks/useDismiss";
import type { ReadingState } from "@/lib/book/tools";
import type { Passage } from "@/lib/book/types";

type Result = { status: "idle" } | { status: "loading" } | { status: "error" } | { status: "done"; passages: Passage[]; limited: boolean };

export function SearchPanel({
  bookId,
  reading,
  onOpenPassage,
}: {
  bookId: string;
  reading: ReadingState;
  onOpenPassage: (chunkIndex: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<Result>({ status: "idle" });
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss<HTMLDivElement>(open, close);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setResult({ status: "loading" });
    try {
      const res = await fetch("/api/tools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookId,
          name: "search_book",
          args: { query: q, scope: "whole_book" },
          state: {
            position: reading.position,
            lastBlockSize: reading.lastBlockSize,
            furthestRead: reading.furthestRead,
            spoilerGuard: reading.spoilerGuard,
            resumeOffset: reading.resumeOffset,
          },
        }),
      });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { passages: Passage[] };
      setResult({ status: "done", passages: data.passages, limited: reading.spoilerGuard });
    } catch {
      setResult({ status: "error" });
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Search this book"
        title="Search this book"
        className={`rounded-full p-2 transition hover:bg-soft active:scale-95 ${open ? "bg-soft text-violet" : "text-ink"}`}
      >
        <Search size={18} />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Search this book"
          className="absolute animate-[shelf-panel-in_160ms_ease-out] right-0 top-full z-50 mt-2 w-[24rem] max-w-[calc(100vw-2rem)] max-sm:fixed max-sm:inset-x-3 max-sm:top-14 max-sm:w-auto max-sm:max-w-none rounded-2xl border border-line bg-surface p-3 shadow-pop"
        >
          <form onSubmit={submit} className="flex items-center gap-2 rounded-full border border-line bg-soft px-3.5 focus-within:border-violet">
            <Search size={15} className="shrink-0 text-muted" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              maxLength={200}
              placeholder="Words from the book, e.g. a name or object"
              aria-label="Search words"
              className="min-w-0 flex-1 bg-transparent py-2 text-sm text-ink outline-none placeholder:text-muted"
            />
          </form>

          <div className="mt-2 max-h-[52vh] overflow-y-auto" aria-live="polite">
            {result.status === "loading" && <Note>Searching…</Note>}
            {result.status === "error" && <Note>The search could not be completed. Try again.</Note>}
            {result.status === "done" && result.passages.length === 0 && (
              <Note>
                No passage matches
                {result.limited ? " in what you've read so far. Turn off No spoilers in settings to search the whole book." : "."}
              </Note>
            )}
            {result.status === "done" && result.passages.length > 0 && (
              <ul className="flex flex-col gap-1.5">
                {result.passages.map((p) => (
                  <li key={p.chunkIndex}>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenPassage(p.chunkIndex);
                        setOpen(false);
                      }}
                      className="w-full rounded-xl px-3 py-2 text-left transition hover:bg-soft"
                    >
                      <div className="text-[11px] text-cite-ink">{p.chapterTitle}</div>
                      <p className="mt-0.5 line-clamp-3 font-serif text-[13px] leading-snug text-ink/80">{p.text}</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {result.status === "done" && result.passages.length > 0 && result.limited && (
              <Note>Showing only what you&apos;ve read so far (No spoilers is on).</Note>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="px-3 py-2 text-xs leading-relaxed text-muted">{children}</p>;
}
