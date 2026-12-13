"use client";

import { ArrowRight, Search, TextSearch } from "lucide-react";
import { cleanLessonTitle } from "@/components/OriginalPages";
import { Button, cx, SheetHeader, Spinner, TextField } from "@/components/ui";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useDismiss } from "@/hooks/useDismiss";
import type { ReadingState } from "@/lib/book/tools";
import type { Passage } from "@/lib/book/types";
import { snippet } from "@/lib/home/snippet";

type Result = { status: "idle" } | { status: "loading" } | { status: "error" } | { status: "done"; passages: Passage[]; limited: boolean };

export function SearchPanel({
  bookId,
  reading,
  onOpenPassage,
  textbook = false,
  request,
  closeId,
}: {
  bookId: string;
  reading: ReadingState;
  onOpenPassage: (chunkIndex: number) => void;
  textbook?: boolean;
  request?: { query: string; id: number } | null;
  closeId?: number;
}) {
  const [open, setOpen] = useState(false);
  const [onlyRead, setOnlyRead] = useState(() => !textbook && reading.spoilerGuard);
  const [query, setQuery] = useState("");
  const [asked, setAsked] = useState("");
  const [result, setResult] = useState<Result>({ status: "idle" });
  const close = useCallback(() => setOpen(false), []);
  const ref = useDismiss<HTMLDivElement>(open, close);

  const [seenRequest, setSeenRequest] = useState(0);
  const [seenClose, setSeenClose] = useState(closeId ?? 0);
  if (request && request.id !== seenRequest) {
    setSeenRequest(request.id);
    setQuery(request.query);
    setOpen(true);
    setAsked(request.query.trim());
    setResult({ status: "loading" });
  }
  if ((closeId ?? 0) !== seenClose) {
    setSeenClose(closeId ?? 0);
    setOpen(false);
  }

  const load = async (q: string): Promise<Result> => {
    try {
      const res = await fetch("/api/tools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookId,
          name: "search_book",
          args: { query: q, scope: "whole_book", limit: 20 },
          state: {
            position: reading.position,
            lastBlockSize: reading.lastBlockSize,
            furthestRead: reading.furthestRead,
            spoilerGuard: onlyRead,
            resumeOffset: reading.resumeOffset,
          },
        }),
      });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { passages: Passage[] };
      return { status: "done", passages: data.passages, limited: onlyRead };
    } catch {
      return { status: "error" };
    }
  };

  const requestId = request?.id;
  const requestQuery = request?.query.trim();
  useEffect(() => {
    if (requestId && requestQuery) void load(requestQuery).then(setResult);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId, requestQuery]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setAsked(q);
    setResult({ status: "loading" });
    void load(q).then(setResult);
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
        className={cx(
          "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-btn px-2.5 text-sm font-semibold transition-colors active:translate-y-px sm:px-3",
          open ? "bg-violet-soft text-violet-strong" : "text-ink hover:bg-soft",
        )}
      >
        <Search size={20} aria-hidden="true" />
        <span className="hidden sm:inline">Search</span>
      </button>

      {open && <div aria-hidden onClick={close} className="fixed inset-0 z-40 bg-black/40" />}
      {open && (
        <div
          role="dialog"
          aria-label="Search this book"
          className="absolute right-0 top-full z-50 mt-2 flex max-h-[min(40rem,calc(100dvh-6rem))] w-[27rem] max-w-[calc(100vw-2rem)] origin-top-right animate-[shelf-panel-in_180ms_var(--ease-soft)] flex-col overflow-hidden rounded-card border border-line/70 bg-surface shadow-pop max-sm:fixed max-sm:inset-x-3 max-sm:top-16 max-sm:max-h-[calc(100dvh-5rem)] max-sm:w-auto max-sm:max-w-none"
        >
          <SheetHeader title="Search this book" hint="Find a word or topic" icon={<Search size={20} aria-hidden="true" />} onClose={close} />
          <form onSubmit={submit} className="flex shrink-0 items-end gap-2 px-4 pt-4 sm:px-5">
            <TextField
              autoFocus
              type="search"
              label="Search words"
              hideLabel
              icon={<Search size={18} aria-hidden="true" />}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              maxLength={200}
              placeholder="Type a word, name or topic"
              wrapperClassName="flex-1"
              className="placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
            />
            <Button type="submit" disabled={!query.trim()} loading={result.status === "loading"}>
              Search
            </Button>
          </form>
          <label className="flex shrink-0 cursor-pointer items-center gap-2 px-4 pt-2 text-sm text-muted sm:px-5">
            <input type="checkbox" checked={onlyRead} onChange={(e) => setOnlyRead(e.target.checked)} className="size-4 accent-[var(--violet)]" />
            Only what I&apos;ve read
          </label>

          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 pb-4 pt-2 sm:px-5" aria-live="polite">
            {result.status === "idle" && (
              <div className="flex flex-col items-center gap-2 px-4 py-7 text-center">
                <span className="flex size-12 items-center justify-center rounded-full bg-violet-soft text-violet-strong">
                  <TextSearch size={22} aria-hidden="true" />
                </span>
                <p className="font-display text-lg font-semibold text-ink">Find it in the book</p>
                <p className="max-w-xs text-[0.95rem] leading-relaxed text-muted">Find any word in the book and jump straight to that page.</p>
              </div>
            )}
            {result.status === "loading" && (
              <p className="flex items-center gap-2 px-1 py-4 text-base text-muted">
                <Spinner size={18} /> Searching…
              </p>
            )}
            {result.status === "error" && (
              <p className="mt-2 rounded-btn bg-danger-soft px-3 py-2.5 text-base text-danger">Search did not work. Please try again.</p>
            )}
            {result.status === "done" && result.passages.length === 0 && (
              <Note>
                Nothing found
                {result.limited
                  ? " in the pages you have read so far. Untick “Only what I’ve read” to search the whole book."
                  : ". Try a different word."}
              </Note>
            )}
            {result.status === "done" && result.passages.length > 0 && (
              <>
                <p className="px-1 pb-1 pt-2 text-sm text-muted">
                  <span className="font-semibold text-ink">
                    {result.passages.length} {result.passages.length === 1 ? "match" : "matches"}
                  </span>
                  . Tap one to open it.{result.passages.length >= 20 && " Showing the best 20. Try a more specific word to narrow it down."}
                </p>
                <ul className="divide-y divide-line/70">
                  {result.passages.map((p) => (
                    <li key={p.chunkIndex} className="py-1">
                      <button
                        type="button"
                        onClick={() => {
                          onOpenPassage(p.chunkIndex);
                          setOpen(false);
                        }}
                        className="group flex w-full items-start gap-2 rounded-btn px-2 py-2.5 text-left transition-colors hover:bg-soft"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-violet-strong">{cleanLessonTitle(p.chapterTitle)}</span>
                          <span className="mt-1 line-clamp-3 font-serif text-base leading-snug text-ink">{snippet(p.text, asked).map((piece, i) =>
                              piece.hit ? (
                                <mark key={i} className="rounded-sm bg-violet-soft px-0.5 font-semibold text-violet-strong">
                                  {piece.text}
                                </mark>
                              ) : (
                                piece.text
                              ),
                            )}</span>
                        </span>
                        <ArrowRight
                          size={18}
                          aria-hidden="true"
                          className="mt-0.5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-violet-strong"
                        />
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {result.status === "done" && result.passages.length > 0 && result.limited && (
              <Note>Showing only the pages you have read so far.</Note>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="px-1 py-3 text-[0.95rem] leading-relaxed text-muted">{children}</p>;
}
