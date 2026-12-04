"use client";

import { Bookmark as BookmarkIcon, Check, Cloud, CloudDownload, PanelLeftClose, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { startImport, stopImport, useNcertJobs } from "@/components/NcertLibrary";
import { cleanLessonTitle, lessonNumber, ncertLessons } from "@/components/OriginalPages";
import { findNcertBook } from "@/lib/ncert/catalog";
import { Button, cx, ProgressBar, Spinner } from "@/components/ui";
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
  const done = book.chapters.filter((c) => c.lastChunk <= furthestRead).length;
  const { total, missing } = ncertLessons(book);
  const tabs: { value: Tab; label: string; count?: number }[] = [
    { value: "contents", label: "Lessons", count: total },
    { value: "saved", label: "Saved lines", count: bookmarks.length || undefined },
  ];

  useEffect(() => {
    if (tab !== "contents") return;
    listRef.current?.querySelector<HTMLElement>("[aria-current='true']")?.scrollIntoView({ block: "nearest" });
  }, [tab, current]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      <div className="flex items-start gap-2 px-5 pb-4 pt-5">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-2xl font-semibold leading-tight text-ink">Lessons</h2>
          <p lang={book.lang} className="mt-0.5 line-clamp-2 text-sm text-muted">
            {book.title}
          </p>
        </div>
        <Button
          variant="ghost"
          onClick={onClose}
          title={variant === "panel" ? "Hide the lesson list" : "Close"}
          icon={variant === "panel" ? <PanelLeftClose size={18} aria-hidden /> : <X size={18} aria-hidden />}
          className="-mr-2 -mt-1 px-3 text-muted hover:text-ink"
        >
          {variant === "panel" ? "Hide" : "Close"}
        </Button>
      </div>

      <div className="px-5 pb-4">
        <div className="mb-2 flex items-baseline justify-between gap-2 text-sm">
          <span className="font-semibold text-ink">
            {done} of {total} finished
          </span>
          <span className="tabular-nums text-muted">{total ? Math.round((done / total) * 100) : 0}%</span>
        </div>
        <ProgressBar label="Lessons finished" value={done} max={Math.max(1, total)} tone="success" size="sm" />
        {missing.length > 0 && (
          <p className="mt-2 text-[0.8125rem] text-muted">
            {missing.length === 1 ? "1 lesson is" : `${missing.length} lessons are`} not on this device yet
          </p>
        )}
      </div>

      <div role="tablist" aria-label="Lists" className="flex gap-5 border-b border-line/80 px-5">
        {tabs.map(({ value, label, count }) => {
          const on = tab === value;
          return (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setPicked(value)}
              className={cx(
                "relative -mb-px flex min-h-11 items-center gap-1.5 border-b-2 text-[0.95rem] font-semibold transition-colors",
                on ? "border-violet text-ink" : "border-transparent text-muted hover:text-ink",
              )}
            >
              {label}
              {count !== undefined && (
                <span
                  className={cx(
                    "rounded-full px-1.5 text-xs font-semibold tabular-nums leading-5",
                    on ? "bg-violet-soft text-violet-strong" : "bg-soft text-muted",
                  )}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-6 pt-3 [scrollbar-width:thin]" role="tabpanel">
        {tab === "contents" && (
          <ol ref={listRef} aria-label="Lessons" className="relative flex flex-col">
            {book.chapters.map((c, i) => {
              const here = c.index === current;
              const finished = c.lastChunk <= furthestRead;
              const last = i === book.chapters.length - 1 && missing.length === 0;
              return (
                <li key={c.index} className="relative">
                  {!last && (
                    <span
                      aria-hidden
                      className={cx("absolute left-[1.6rem] top-10 -bottom-2 w-px", finished ? "bg-success/40" : "bg-line")}
                    />
                  )}
                  <button
                    type="button"
                    aria-current={here ? "true" : undefined}
                    onClick={() => onChapter(c.firstChunk)}
                    className={cx(
                      "relative flex min-h-14 w-full items-start gap-3 rounded-[14px] px-2.5 py-2.5 text-left transition-colors",
                      here ? "bg-violet-soft" : "hover:bg-soft",
                    )}
                  >
                    <span
                      aria-hidden
                      className={cx(
                        "flex size-8 shrink-0 items-center justify-center rounded-full font-display text-sm font-semibold tabular-nums ring-4",
                        here
                          ? "bg-violet text-on-accent ring-violet-soft"
                          : finished
                            ? "bg-success text-surface ring-surface"
                            : "border border-line bg-surface text-muted ring-surface",
                      )}
                    >
                      {finished && !here ? <Check size={16} strokeWidth={3} /> : lessonNumber(book, i)}
                    </span>
                    <span className="min-w-0 flex-1 pt-1">
                      <span
                        lang={book.lang}
                        className={cx("line-clamp-2 text-[0.95rem] leading-snug", here ? "font-semibold text-ink" : "text-ink")}
                      >
                        {cleanLessonTitle(c.title)}
                      </span>
                      {(here || finished) && (
                        <span className={cx("mt-0.5 block text-[0.8125rem] font-medium", here ? "text-violet-strong" : "text-success")}>
                          {here ? "Reading now" : "Finished"}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
            {missing.length > 0 && book.ncert && <MissingLessons code={book.ncert.code} missing={missing} total={total} />}
          </ol>
        )}

        {tab === "saved" &&
          (bookmarks.length === 0 ? (
            <div className="flex flex-col items-center px-4 py-10 text-center">
              <span className="mb-3 flex size-12 items-center justify-center rounded-full bg-violet-soft text-violet-strong">
                <BookmarkIcon size={22} aria-hidden />
              </span>
              <p className="font-display text-lg font-semibold text-ink">No saved lines yet</p>
              <p className="mt-1 text-sm text-muted">In Text view, tap a line and choose &ldquo;Save line&rdquo;.</p>
            </div>
          ) : (
            <ul className="flex flex-col gap-1">
              {[...bookmarks].reverse().map((b) => (
                <li key={b.id}>
                  <button
                    type="button"
                    onClick={() => onPassage(b.chunk)}
                    className="w-full rounded-[14px] border-l-[3px] border-violet/60 px-3 py-2.5 text-left transition-colors hover:bg-soft"
                  >
                    <span lang={book.lang} className="block truncate text-[0.8125rem] font-medium text-muted">
                      {cleanLessonTitle(book.chunks[b.chunk]?.chapterTitle ?? "")}
                    </span>
                    <span lang={book.lang} className="mt-0.5 line-clamp-3 font-serif text-base leading-snug text-ink">
                      &ldquo;{b.text}&rdquo;
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ))}
      </div>
    </div>
  );
}

function span(numbers: number[]): string {
  const first = numbers[0];
  const last = numbers[numbers.length - 1];
  if (numbers.length === 1) return `Lesson ${first}`;
  return last - first === numbers.length - 1 ? `Lessons ${first}–${last}` : `${numbers.length} more lessons`;
}

// Reads chapterTitles if master adds it to NcertBook; until then rows fall back to "Lesson n".
function missingTitle(code: string, n: number): string | undefined {
  const entry = findNcertBook(code) as { chapterTitles?: string[] } | undefined;
  return entry?.chapterTitles?.[n - 1];
}

export function MissingLessons({ code, missing, total }: { code: string; missing: number[]; total: number }) {
  const job = useNcertJobs()[code];
  const busy = job?.state === "queued" || job?.state === "running";
  const status =
    job?.state === "running"
      ? `Downloading lesson ${job.chapter} of ${total}…`
      : job?.state === "queued"
        ? "Waiting to download…"
        : job?.state === "error" && job.message !== "Stopped."
          ? "The download stopped. Try again."
          : `${span(missing)} ${missing.length === 1 ? "is" : "are"} not downloaded yet`;
  return (
    <>
      <li className="relative my-2 rounded-[14px] bg-soft px-3 py-3">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink" role="status">
          {busy ? <Spinner size={16} className="text-violet" /> : <CloudDownload size={18} aria-hidden className="text-violet-strong" />}
          {status}
        </p>
        <Button
          variant={busy ? "ghost" : "secondary"}
          icon={busy ? <Square size={14} aria-hidden /> : <CloudDownload size={18} aria-hidden />}
          onClick={() => (busy ? stopImport(code) : startImport(code))}
          className="mt-2 w-full"
        >
          {busy ? "Stop" : missing.length === 1 ? "Download 1 lesson" : `Download ${missing.length} lessons`}
        </Button>
      </li>
      {missing.map((n, i) => {
        const title = missingTitle(code, n);
        return (
          <li key={n} className="relative" aria-label={`Lesson ${n}${title ? `, ${title}` : ""}, not downloaded yet`}>
            {i < missing.length - 1 && (
              <span aria-hidden className="absolute left-[1.6rem] top-10 -bottom-2 w-px border-l border-dashed border-line" />
            )}
            <div className="flex min-h-14 items-start gap-3 px-2.5 py-2.5 text-muted">
              <span
                aria-hidden
                className="flex size-8 shrink-0 items-center justify-center rounded-full border border-dashed border-line bg-surface font-display text-sm font-semibold tabular-nums ring-4 ring-surface"
              >
                {n}
              </span>
              <span className="min-w-0 flex-1 pt-1">
                <span className="line-clamp-2 text-[0.95rem] leading-snug text-muted">{title ?? `Lesson ${n}`}</span>
                <span className="mt-0.5 flex items-center gap-1.5 text-[0.8125rem] text-muted/80">
                  <Cloud size={14} aria-hidden />
                  Not downloaded
                </span>
              </span>
            </div>
          </li>
        );
      })}
    </>
  );
}
