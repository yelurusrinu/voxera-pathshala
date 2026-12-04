"use client";

import { BookOpen, Download, Play, RotateCw, Square } from "lucide-react";
import { Children, useEffect, useMemo, useState } from "react";
import type { Book, CatalogItem } from "@/lib/book/types";
import { findLanguage } from "@/lib/languages";
import { findNcertBook } from "@/lib/ncert/catalog";
import { startImport, stopImport, useNcertJobs, type Job } from "@/components/NcertLibrary";
import { useMedia } from "@/components/Drawer";
import { Button, cx } from "@/components/ui";
import { partialPercent, percentOf, readText, serverFacts, shared, type ServerFacts } from "@/lib/home/serverProgress";
import { learnSummary } from "@/lib/learn/records";
import { scoped } from "@/lib/profile";
import { subjectLabel, subjectLang } from "@/lib/ncert/shelf";

export function bookSize(book: CatalogItem) {
  if (book.ncert) return { bw: 182, bh: 252, bd: 26 };
  const bh = 232 + ((book.passages * 37 + book.chapters * 11) % 44);
  return { bw: Math.round(bh * 0.66), bh, bd: Math.round(22 + Math.min(24, book.passages / 30)) };
}

export const coverUrl = (code: string) => `/api/ncert/cover/${code}`;

export function languageLabel(language: string): string {
  return findLanguage(language)?.native ?? language;
}

export function mediumLabel(language: string): string {
  const native = languageLabel(language);
  return native === language ? language : `${language} · ${native}`;
}

export function plainTitle(book: CatalogItem): string {
  return book.ncert ? book.title.replace(/ · Class \d+$/, "") : book.title;
}

export function totalLessons(book: CatalogItem): number {
  return (book.ncert && findNcertBook(book.ncert)?.chapters) || book.chapters;
}

const fullBooks = new Map<string, Promise<Book | null>>();

export function fetchBook(id: string): Promise<Book | null> {
  let hit = fullBooks.get(id);
  if (!hit) {
    hit = fetch(`/api/books/${encodeURIComponent(id)}`)
      .then((res) => (res.ok ? (res.json() as Promise<Book>) : null))
      .catch(() => null);
    hit.then((b) => b || fullBooks.delete(id));
    fullBooks.set(id, hit);
  }
  return hit;
}

export function readingSpot(id: string): { furthestRead: number; position: number } {
  try {
    const raw = localStorage.getItem(scoped(`voxera:context:${id}`));
    const ctx = raw ? (JSON.parse(raw) as { furthestRead?: number; position?: number }) : {};
    return { furthestRead: ctx.furthestRead ?? -1, position: ctx.position ?? 0 };
  } catch {
    return { furthestRead: -1, position: 0 };
  }
}

// Must match the reader's Lessons panel: finished lessons / NCERT lesson count.
export function readPercent(item: CatalogItem, full: Book, furthestRead: number): number {
  const total = totalLessons(item);
  if (!total) return 0;
  const finished = full.chapters.filter((c) => c.lastChunk <= furthestRead).length;
  return Math.round((Math.min(finished, total) / total) * 100);
}

export function useReadProgress(books: CatalogItem[]): { percent: Map<string, number>; started: Set<string>; reached: Map<string, number> } {
  const localStarted = useMemo(() => new Set(books.filter((b) => !b.pending && readingSpot(b.id).furthestRead >= 0).map((b) => b.id)), [books]);
  const [localPercent, setPercent] = useState<Map<string, number>>(() => new Map());
  const [server, setServer] = useState<ServerFacts | null>(null);
  useEffect(() => {
    let cancelled = false;
    const byId = new Map(books.map((b) => [b.id, b]));
    for (const id of localStarted) {
      void fetchBook(id).then((full) => {
        const item = byId.get(id);
        if (cancelled || !full || !item) return;
        const value = readPercent(item, full, readingSpot(id).furthestRead);
        setPercent((prev) => (prev.get(id) === value ? prev : new Map(prev).set(id, value)));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [books, localStarted]);
  useEffect(() => {
    let cancelled = false;
    void shared(() => learnSummary()).then((s) => !cancelled && s && setServer(serverFacts(s.progress)));
    return () => {
      cancelled = true;
    };
  }, []);
  const [serverPercent, setServerPercent] = useState<Map<string, number>>(() => new Map());
  useEffect(() => {
    if (!server) return;
    let cancelled = false;
    for (const b of books) {
      const records = server.records.get(b.id);
      if (!b.ncert || !records) continue;
      void fetchBook(b.id).then((full) => {
        if (cancelled || !full) return;
        const files = full.ncert?.chapterFiles;
        const passages = new Map(full.chapters.map((c, i) => [files?.[i] ?? i + 1, c.lastChunk - c.firstChunk + 1]));
        const value = partialPercent(records, passages, totalLessons(b));
        setServerPercent((prev) => (prev.get(b.id) === value ? prev : new Map(prev).set(b.id, value)));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [books, server]);
  return useMemo(() => {
    if (!server) return { percent: localPercent, started: localStarted, reached: new Map<string, number>() };
    const percent = new Map(localPercent);
    const started = new Set(localStarted);
    for (const b of books) {
      if (!b.ncert) continue;
      percent.set(b.id, serverPercent.get(b.id) ?? percentOf(server.finished.get(b.id) ?? 0, totalLessons(b)));
      if (server.started.has(b.id)) started.add(b.id);
      else started.delete(b.id);
    }
    return { percent, started, reached: server.reached };
  }, [books, localPercent, localStarted, server, serverPercent]);
}

export function ShelfVolume({
  book,
  className,
  eager = false,
  high = false,
}: {
  book: CatalogItem;
  active?: boolean;
  className?: string;
  eager?: boolean;
  high?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const cover = book.ncert && !failed ? coverUrl(book.ncert) : null;
  const title = plainTitle(book);
  return (
    <span
      className={cx("relative block aspect-[5/7] w-full overflow-hidden rounded-xl bg-soft dark:bg-[#2a241d]", className)}
      style={book.color ? { backgroundImage: `linear-gradient(color-mix(in srgb, ${book.color} 22%, transparent), color-mix(in srgb, ${book.color} 10%, transparent))` } : undefined}
    >
      {(!cover || !loaded) && (
        <span
          lang={book.lang}
          className="font-display absolute inset-0 flex items-center justify-center p-3 text-center text-[0.95rem] font-semibold leading-snug text-muted [text-wrap:balance]"
        >
          <span className="line-clamp-4">{title}</span>
        </span>
      )}
      {cover && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={(img) => {
            if (img?.complete && img.naturalWidth > 0) setLoaded(true);
          }}
          src={cover}
          alt={`Cover of ${title}`}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={high ? "high" : undefined}
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={cx("absolute inset-0 size-full object-contain transition-opacity duration-200", loaded ? "opacity-100" : "opacity-0")}
        />
      )}
    </span>
  );
}

const COLS_SM = "(min-width: 640px)";
const COLS_MD = "(min-width: 768px)";
const COLS_XL = "(min-width: 1280px)";
const COLS_CLASS: Record<number, string> = { 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4", 5: "grid-cols-5" };

function useColumns(): number {
  const sm = useMedia(COLS_SM, true);
  const md = useMedia(COLS_MD, true);
  const xl = useMedia(COLS_XL, false);
  return xl ? 5 : md ? 4 : sm ? 3 : 2;
}

function rowsOf<T>(items: T[], cols: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += cols) rows.push(items.slice(i, i + cols));
  return rows;
}

const ROW_GAP = "gap-x-4 sm:gap-x-6 [--gap:1rem] sm:[--gap:1.5rem]";
const COVER_PAD = "px-1 sm:px-2 [--pad:0.25rem] sm:[--pad:0.5rem]";

function ShelfRow({ cols, children }: { cols: number; children: React.ReactNode }) {
  return (
    <div className={cx("relative grid [container-type:inline-size]", COLS_CLASS[cols], ROW_GAP)} style={{ "--cols": cols } as React.CSSProperties}>
      <span
        aria-hidden
        className="pointer-events-none absolute -inset-x-2 h-3 rounded-[2px_2px_5px_5px] bg-[linear-gradient(180deg,var(--wood-a)_0%,var(--wood-b)_70%,var(--wood-edge)_100%)] shadow-[inset_0_1px_0_var(--wood-hi),0_8px_12px_-6px_rgb(var(--shade)/0.4)] dark:bg-[linear-gradient(180deg,#5a4630_0%,#4a3a28_60%,#3e2f20_100%)] dark:shadow-[inset_0_1px_0_rgb(255_220_170/0.12),0_8px_14px_-6px_rgb(0_0_0/0.7)]"
        style={{ top: "calc(((100cqw - (var(--cols) - 1) * var(--gap)) / var(--cols) - 2 * var(--pad)) * 7 / 5)" }}
      />
      {children}
    </div>
  );
}

export function ShelfStage({ children, className }: { children: React.ReactNode; className?: string }) {
  const cols = useColumns();
  const items = Children.toArray(children);
  return (
    <div role="list" className={cx("flex flex-col gap-y-10 [--pad:0.25rem] sm:gap-y-12 sm:[--pad:0.5rem]", className)}>
      {rowsOf(items, cols).map((row, i) => (
        <ShelfRow key={i} cols={cols}>
          {row}
        </ShelfRow>
      ))}
    </div>
  );
}

export function Bookshelf({
  books,
  progress,
  onOpen,
  trailing,
  loading = false,
  started,
}: {
  books: CatalogItem[];
  progress: Map<string, number>;
  started?: Set<string>;
  initialActive?: string;
  onOpen: (id: string) => void;
  trailing?: React.ReactNode;
  onRemoved?: (id: string) => void;
  loading?: boolean;
}) {
  const jobs = useNcertJobs();
  return (
    <ShelfStage>
      {books.map((book, i) => (
        <BookCard
          key={book.id}
          book={book}
          index={i}
          done={progress.get(book.id) ?? 0}
          started={started?.has(book.id) ?? false}
          measuring={!!started?.has(book.id) && !progress.has(book.id)}
          job={book.ncert ? jobs[book.ncert] : undefined}
          onOpen={onOpen}
          loading={loading}
        />
      ))}
      {trailing && <div role="listitem">{trailing}</div>}
    </ShelfStage>
  );
}

type CardState = {
  status: string;
  tone: "muted" | "accent" | "danger" | "success";
  action: { label: string; icon: React.ReactNode; run: () => void; aria: string };
  extra?: { count: number; run: () => void };
};

function cardState(book: CatalogItem, done: number, started: boolean, job: Job | undefined, open: () => void): CardState {
  const title = plainTitle(book);
  const total = totalLessons(book);
  const code = book.ncert;
  const stop = code ? () => stopImport(code) : () => {};
  if (code && job?.state === "queued") {
    return {
      status: "Waiting to download…",
      tone: "accent",
      action: { label: "Stop", icon: <Square size={14} aria-hidden />, run: stop, aria: `Stop downloading ${title}` },
    };
  }
  if (code && job?.state === "running") {
    return {
      status: total ? `Downloading lesson ${job.chapter} of ${total}` : `Downloading lesson ${job.chapter}`,
      tone: "accent",
      action: { label: "Stop", icon: <Square size={14} aria-hidden />, run: stop, aria: `Stop downloading ${title}` },
    };
  }
  if (code && job?.state === "error" && (book.pending || book.partial)) {
    return {
      status: job.message === "Stopped." ? "Download stopped" : job.message,
      tone: "danger",
      action: {
        label: "Try again",
        icon: <RotateCw size={16} aria-hidden />,
        run: () => (book.pending ? open() : startImport(code)),
        aria: `Try downloading ${title} again`,
      },
    };
  }
  if (book.pending) {
    return {
      status: "Not downloaded",
      tone: "muted",
      action: { label: "Download", icon: <Download size={16} aria-hidden />, run: open, aria: `Download ${title}` },
    };
  }
  const missing = book.partial && code ? Math.max(0, total - book.chapters) : 0;
  const extra = missing > 0 && code ? { count: missing, run: () => startImport(code) } : undefined;
  const status = book.partial && total ? `${book.chapters} of ${total} lessons on this device` : "Ready on this device";
  if (done > 0 || started) {
    return {
      status: done > 0 ? readText(done) : "Started reading",
      tone: "accent",
      action: { label: "Continue", icon: <Play size={16} aria-hidden />, run: open, aria: done > 0 ? `Continue ${title}, ${readText(done)}` : `Continue ${title}` },
      extra,
    };
  }
  return {
    status,
    tone: book.partial ? "muted" : "success",
    action: { label: "Open", icon: <BookOpen size={16} aria-hidden />, run: open, aria: `Open ${title}` },
    extra,
  };
}

// Starts part-visible: some embedded browser panes freeze the animation clock at 0, which left the grid blank.
function riseRef(index: number) {
  return (el: HTMLDivElement | null) => {
    if (!el || el.dataset.risen || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.dataset.risen = "1";
    el.animate([{ opacity: 0.4, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], {
      duration: 300,
      delay: Math.min(index * 40, 300),
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      fill: "backwards",
    });
  };
}

const DOT: Record<CardState["tone"], string> = {
  muted: "bg-muted/50",
  accent: "bg-violet",
  danger: "bg-danger",
  success: "bg-success",
};

function BookCard({
  book,
  index,
  done,
  started,
  measuring,
  job,
  onOpen,
  loading,
}: {
  book: CatalogItem;
  index: number;
  done: number;
  started: boolean;
  measuring: boolean;
  job?: Job;
  onOpen: (id: string) => void;
  loading: boolean;
}) {
  const title = plainTitle(book);
  const busy = job?.state === "running" || job?.state === "queued";
  const open = () => {
    if (!busy && !loading) onOpen(book.id);
  };
  const state = cardState(book, done, started, job, open);
  return (
    <div ref={riseRef(index)} role="listitem" className="group flex min-w-0 flex-col">
      <div className={cx("relative pb-3", COVER_PAD)}>
        <button
          type="button"
          onClick={open}
          tabIndex={-1}
          aria-hidden
          className={cx(
            "relative block w-full origin-bottom overflow-hidden rounded-[3px_6px_6px_3px] shadow-[inset_4px_0_0_rgb(0_0_0/0.12),0_1px_2px_rgb(var(--shade)/0.18),0_10px_18px_-10px_rgb(var(--shade)/0.5)] transition-[transform,box-shadow] duration-[260ms] ease-soft",
            busy || loading ? "cursor-default" : "cursor-pointer group-hover:-translate-y-1 group-hover:shadow-[inset_4px_0_0_rgb(0_0_0/0.12),0_2px_4px_rgb(var(--shade)/0.18),0_18px_26px_-12px_rgb(var(--shade)/0.55)] group-focus-within:-translate-y-1",
          )}
        >
          <ShelfVolume book={book} eager={index < 8} high={index < 4} className={cx("rounded-none", busy && "opacity-75")} />
        </button>
      </div>
      <div className="flex flex-1 flex-col px-0.5 pt-3.5">
        {book.subject && (
          <p className="flex items-center gap-1.5 truncate text-xs font-semibold uppercase tracking-[0.06em] text-muted">
            <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: book.color }} />
            <span lang={subjectLang(book)}>{subjectLabel(book)}</span>
          </p>
        )}
        <h4
          lang={book.lang}
          title={title}
          className={cx("font-display line-clamp-2 break-words text-[1.02rem] font-semibold leading-[1.28] text-ink", book.subject ? "mt-1" : "")}
        >
          {title}
        </h4>
        {loading || measuring ? (
          <span aria-hidden className="skeleton mt-2 block h-3.5 w-3/4 rounded-full" />
        ) : (
          <p aria-live="polite" title={state.status} className={cx("mt-1 flex items-baseline gap-1.5 text-sm [&>span:first-child]:translate-y-[-2px]", state.tone === "danger" ? "text-danger" : "text-muted")}>
            <span aria-hidden className={cx("size-1.5 shrink-0 rounded-full", DOT[state.tone], busy && "animate-pulse")} />
            <span className="line-clamp-2 leading-snug">{state.status}</span>
          </p>
        )}
        <div className="mt-auto flex flex-col gap-1.5 pt-3">
          {!loading && state.extra && (
            <button
              type="button"
              onClick={state.extra.run}
              aria-label={`Download ${state.extra.count} more lessons of ${title}`}
              title={`Download ${state.extra.count} more lessons`}
              className="-mx-1 inline-flex min-h-11 items-center gap-1.5 rounded-btn px-1 text-left text-sm font-medium text-muted transition-colors hover:bg-soft hover:text-ink"
            >
              <Download size={15} aria-hidden className="shrink-0" />
              <span className="truncate underline decoration-line decoration-1 underline-offset-4">Download {state.extra.count} more</span>
            </button>
          )}
          {loading ? (
            <span aria-hidden className="skeleton block h-11 w-full rounded-btn" />
          ) : (
            <Button variant="secondary" icon={state.action.icon} onClick={state.action.run} aria-label={state.action.aria} fullWidth>
              {state.action.label}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export function ShelfSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading books">
      <ShelfStage>
        {Array.from({ length: 10 }, (_, i) => (
          <div key={i} aria-hidden className="flex flex-col">
            <div className={cx("pb-3", COVER_PAD)}>
              <span className="skeleton block aspect-[5/7] w-full" style={{ animationDelay: `${i * 90}ms` }} />
            </div>
            <span className="skeleton mt-4 block h-3 w-1/3 rounded-full" />
            <span className="skeleton mt-2 block h-4 w-4/5 rounded-full" />
            <span className="skeleton mt-2 block h-3 w-1/2 rounded-full" />
            <span className="skeleton mt-4 block h-11 w-full rounded-btn" />
          </div>
        ))}
      </ShelfStage>
    </div>
  );
}
