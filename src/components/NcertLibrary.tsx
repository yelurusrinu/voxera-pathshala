"use client";

import { GraduationCap, Library, Plus, X } from "lucide-react";
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { CatalogItem } from "@/lib/book/types";
import { NCERT_CLASSES, type Medium, type NcertBook } from "@/lib/ncert/catalog";
import type { ImportEvent } from "@/lib/ncert/import";
import { ncertShelf } from "@/lib/ncert/shelf";
import { Bookshelf, totalLessons, useReadProgress } from "@/components/Bookshelf";
import { Button, EmptyState, IconButton, IndexTabs, SegmentedTabs, Spinner, cx } from "@/components/ui";

export type Job =
  | { state: "queued" }
  | { state: "running"; chapter: number; got: number }
  | { state: "done"; chapters: number; complete: boolean }
  | { state: "error"; message: string };

let jobs: Record<string, Job> = {};
let queue: string[] = [];
let running: { code: string; abort: AbortController } | null = null;
const listeners = new Set<() => void>();
const added = new Set<(id: string) => void>();

function setJob(code: string, job: Job) {
  jobs = { ...jobs, [code]: job };
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

async function runImport(code: string) {
  const abort = new AbortController();
  running = { code, abort };
  setJob(code, { state: "running", chapter: 1, got: 0 });
  let got = 0;
  let finished = false;
  try {
    const res = await fetch("/api/ncert/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
      signal: abort.signal,
    });
    if (!res.ok || !res.body) {
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(data?.error || "The book could not be imported.");
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const e = JSON.parse(line) as ImportEvent;
        if (e.type === "fetching") setJob(code, { state: "running", chapter: e.chapter, got });
        else if (e.type === "chapter") got += 1;
        else if (e.type === "error") {
          setJob(code, { state: "error", message: e.message });
          finished = true;
        } else if (e.type === "done") {
          setJob(code, { state: "done", chapters: e.chapters, complete: e.complete });
          finished = true;
          for (const cb of added) cb(e.id);
        }
      }
    }
    if (!finished) setJob(code, { state: "error", message: "The import stopped before it finished." });
  } catch (err) {
    setJob(code, {
      state: "error",
      message: abort.signal.aborted ? "Stopped." : err instanceof Error ? err.message : "The book could not be imported.",
    });
  } finally {
    running = null;
    const next = queue.shift();
    if (next) void runImport(next);
  }
}

export function startImport(code: string) {
  if (running?.code === code || queue.includes(code)) return;
  if (running) {
    queue.push(code);
    setJob(code, { state: "queued" });
  } else void runImport(code);
}

export function stopImport(code: string) {
  if (running?.code === code) running.abort.abort();
  else if (queue.includes(code)) {
    queue = queue.filter((c) => c !== code);
    setJob(code, { state: "error", message: "Stopped." });
  }
}

export function useNcertJobs() {
  return useSyncExternalStore(subscribe, () => jobs, () => jobs);
}

const CLASS_KEY = "voxera:shelf-class";
const MEDIUM_KEY = "voxera:shelf-medium";
const LANGUAGE_SUBJECTS = new Set(["English", "Hindi"]);
// Measured 2 Dec 2026: 180 downloaded NCERT lesson PDFs averaged 4.6 MB each.
const MB_PER_LESSON = 4.6;

function loadPref<T extends string | number>(key: string, fallback: T, ok: (v: string) => boolean, parse: (v: string) => T): T {
  try {
    const v = localStorage.getItem(key);
    return v !== null && ok(v) ? parse(v) : fallback;
  } catch {
    return fallback;
  }
}

export function downloadedBooks(books: CatalogItem[]): CatalogItem[] {
  return ncertShelf(books).filter((b) => !b.pending && b.chapters > 0);
}

export function useImportBusy() {
  const current = useNcertJobs();
  return Object.values(current).some((j) => j.state === "running" || j.state === "queued");
}

export function useNcertAdded(onAdded: (id: string) => void) {
  const latest = useEffectEvent(onAdded);
  useEffect(() => {
    const cb = (id: string) => latest(id);
    added.add(cb);
    return () => {
      added.delete(cb);
    };
  }, []);
}

export function NcertLibrary({
  books,
  onOpen,
  variant = "tile",
  className = "",
}: {
  books: CatalogItem[];
  onOpen: (id: string) => void;
  variant?: "tile" | "button";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const busy = useImportBusy();

  return (
    <>
      {variant === "tile" ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={cx(
            "flex h-[250px] w-[160px] flex-col items-center justify-center gap-3 rounded-card border-2 border-dashed border-line bg-surface px-4 text-center text-muted transition-colors hover:border-violet hover:text-violet",
            className,
          )}
        >
          <span className="flex size-12 items-center justify-center rounded-full bg-violet-soft text-violet">
            {busy ? <Spinner size={22} /> : <GraduationCap size={24} aria-hidden="true" />}
          </span>
          <span className="font-display text-lg font-semibold leading-tight text-ink">Get NCERT books</span>
          <span className="text-sm">{busy ? "Downloading…" : "Class 6 to 12, free"}</span>
        </button>
      ) : (
        <Button
          variant="secondary"
          onClick={() => setOpen(true)}
          icon={busy ? <Spinner size={18} /> : <GraduationCap size={18} aria-hidden="true" />}
          className={className}
        >
          {busy ? "Downloading books…" : "Get NCERT books"}
        </Button>
      )}
      {open && (
        <NcertLibraryDialog
          books={books}
          onClose={() => setOpen(false)}
          onOpen={(id) => {
            setOpen(false);
            onOpen(id);
          }}
        />
      )}
    </>
  );
}

export const NCERT_SUBJECT_ORDER = [
  "Mathematics",
  "Science",
  "Social Science",
  "English",
  "Hindi",
  "Physics",
  "Chemistry",
  "Biology",
  "History",
  "Geography",
  "Political Science",
  "Economics",
  "Accountancy",
  "Business Studies",
  "Sociology",
  "Psychology",
];

const subjectRank = (s: string) => {
  const i = NCERT_SUBJECT_ORDER.indexOf(s);
  return i < 0 ? NCERT_SUBJECT_ORDER.length : i;
};

const MEDIUM_OPTIONS = [
  { value: "English" as const, label: "English", lang: "en", title: "English medium books" },
  { value: "Hindi" as const, label: "हिन्दी", lang: "hi", title: "Hindi medium books" },
];

export function MediumSwitch({ value, onChange, className }: { value: Medium; onChange: (m: Medium) => void; className?: string }) {
  const id = useId();
  return (
    <div className={cx("flex items-center gap-3", className)}>
      <span id={id} className="text-sm font-semibold text-muted">
        Book language
      </span>
      <SegmentedTabs label="Book language" options={MEDIUM_OPTIONS} value={value} onChange={onChange} />
    </div>
  );
}

export function NcertCover({
  code,
  title,
  color,
  lang,
  className,
}: {
  code: string;
  title: string;
  color: string;
  lang?: string;
  className?: string;
}) {
  const img = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<"loading" | "ok" | "failed">("loading");
  useEffect(() => {
    const el = img.current;
    if (el?.complete) setState(el.naturalWidth > 0 ? "ok" : "failed");
  }, []);
  return (
    <span
      className={cx("relative block aspect-[3/4] w-full overflow-hidden rounded-xl border border-line", className)}
      style={{ background: `color-mix(in srgb, ${color} 16%, var(--surface))` }}
    >
      {state !== "ok" && (
        <span
          lang={lang}
          className="absolute inset-0 flex items-center justify-center p-3 text-center text-sm font-semibold leading-snug text-ink [text-wrap:balance]"
        >
          <span className="line-clamp-4">{title}</span>
        </span>
      )}
      {state !== "failed" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={img}
          src={`/api/ncert/cover/${code}`}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setState("ok")}
          onError={() => setState("failed")}
          className={cx("absolute inset-0 size-full object-cover transition-opacity", state === "ok" ? "opacity-100" : "opacity-0")}
        />
      )}
    </span>
  );
}

function sizeRange(list: CatalogItem[]): string | null {
  const sizes = list
    .filter((b) => b.pending)
    .map((b) => Math.max(5, Math.round((totalLessons(b) * MB_PER_LESSON) / 5) * 5));
  if (sizes.length === 0) return null;
  const lo = Math.min(...sizes);
  const hi = Math.max(...sizes);
  return lo === hi ? `about ${lo} MB each` : `about ${lo}–${hi} MB each`;
}

export function NcertLibraryDialog({
  books,
  onClose,
  onOpen,
  view: initialView = "get",
}: {
  books: CatalogItem[];
  onClose: () => void;
  onOpen: (id: string) => void;
  view?: "get" | "mine";
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const classOf = (v: string) => Number(v.replace("Class ", ""));
  const [view, setView] = useState(initialView);
  const [cls, setCls] = useState(() => loadPref(CLASS_KEY, 10, (v) => NCERT_CLASSES.includes(classOf(v)), classOf));
  const [medium, setMedium] = useState<Medium>(() => loadPref<Medium>(MEDIUM_KEY, "English", (v) => v === "English" || v === "Hindi", (v) => v as Medium));
  const shelf = useMemo(() => ncertShelf(books), [books]);
  const { percent: progress, started } = useReadProgress(shelf);

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const shown = useMemo(
    () =>
      shelf
        .filter((b) => b.grade === `Class ${cls}` && (b.language === medium || LANGUAGE_SUBJECTS.has(b.subject ?? "")))
        .sort((a, b) => subjectRank(a.subject ?? "") - subjectRank(b.subject ?? "")),
    [shelf, cls, medium],
  );
  const mine = useMemo(() => {
    const byClass = new Map<number, CatalogItem[]>();
    for (const b of shelf) {
      if (b.pending || b.chapters <= 0) continue;
      const c = classOf(b.grade ?? "");
      byClass.set(c, [...(byClass.get(c) ?? []), b]);
    }
    return [...byClass].sort(([a], [b]) => (a === cls ? -1 : b === cls ? 1 : a - b));
  }, [shelf, cls]);
  const mineCount = mine.reduce((n, [, list]) => n + list.length, 0);
  const size = sizeRange(shown);

  const pick = (id: string) => {
    const item = shelf.find((b) => b.id === id);
    if (item?.pending && item.ncert) startImport(item.ncert);
    else onOpen(id);
  };

  const close = (
    <>
      <IconButton label="Close" icon={<X size={20} />} onClick={onClose} className="-mr-1.5 sm:hidden" />
      <Button variant="ghost" onClick={onClose} icon={<X size={18} aria-hidden="true" />} className="-mr-2 text-muted hover:text-ink max-sm:hidden">
        Close
      </Button>
    </>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[rgb(var(--shade)/0.45)] backdrop-blur-[2px] animate-fade-in sm:items-center sm:p-6"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={`${titleId}-hint`}
        tabIndex={-1}
        className="flex max-h-[94dvh] w-full max-w-6xl flex-col overflow-hidden rounded-t-[22px] bg-bg pb-[env(safe-area-inset-bottom)] sm:pb-0 text-ink shadow-pop animate-[sheet-in_260ms_cubic-bezier(0.2,0.7,0.2,1)] focus:outline-none sm:max-h-[min(90dvh,62rem)] sm:rounded-[22px]"
      >
        {view === "get" ? (
          <header className="shrink-0">
            <div className="flex items-center gap-2 px-4 pt-4 sm:gap-4 sm:px-7 sm:pt-6">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-violet-soft text-violet-strong max-sm:hidden">
                <GraduationCap size={22} aria-hidden="true" />
              </span>
              <h2 id={titleId} className="font-display min-w-0 flex-1 truncate text-[1.25rem] font-semibold leading-tight text-ink sm:text-[1.75rem]">
                <span className="max-sm:hidden">Get </span>NCERT books
              </h2>
              <SegmentedTabs label="Book language" options={MEDIUM_OPTIONS} value={medium} onChange={setMedium} className="shrink-0" />
              {close}
            </div>
            <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-6 px-4 sm:mt-0 sm:pl-[5.75rem] sm:pr-7">
              <p id={`${titleId}-hint`} className="text-[0.95rem] text-muted sm:text-base">
                <span className="max-sm:hidden">Free textbooks from NCERT. </span>Pick your class, then tap Download.
              </p>
              <p className="text-sm text-muted max-sm:hidden">
                <span className="font-semibold text-ink">Class {cls}</span> · {shown.length} {shown.length === 1 ? "book" : "books"}
                {size && ` · ${size}`}
              </p>
            </div>
            <IndexTabs
              label="Your class"
              value={String(cls)}
              onChange={(v) => setCls(Number(v))}
              options={NCERT_CLASSES.map((c) => ({
                value: String(c),
                srPrefix: "Class",
                label: (
                  <>
                    <span className="max-sm:hidden">Class</span>
                    <span className="index-tab-num">{c}</span>
                  </>
                ),
              }))}
              className="mt-3 px-3 sm:mt-5 sm:px-7"
            />
          </header>
        ) : (
          <header className="shrink-0 border-b-2 border-line px-4 pb-4 pt-4 sm:px-7 sm:pb-5 sm:pt-6">
            <div className="flex items-center gap-2 sm:gap-4">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-violet-soft text-violet-strong max-sm:hidden">
                <Library size={22} aria-hidden="true" />
              </span>
              <h2 id={titleId} className="font-display min-w-0 flex-1 truncate text-[1.25rem] font-semibold leading-tight text-ink sm:text-[1.75rem]">
                Downloaded books
              </h2>
              {close}
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 sm:mt-0 sm:pl-[3.75rem]">
              <p id={`${titleId}-hint`} className="text-[0.95rem] text-muted sm:text-base">
                {mineCount === 0
                  ? "Nothing on this device yet."
                  : (
                    <>
                      {mineCount} {mineCount === 1 ? "book" : "books"} on this device.
                      <span className="max-sm:hidden"> They open without internet.</span>
                    </>
                  )}
              </p>
              <Button variant="soft" size="sm" icon={<Plus size={16} aria-hidden="true" />} onClick={() => setView("get")}>
                Get more books
              </Button>
            </div>
          </header>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 pb-8 pt-6 sm:px-7">
          {view === "get" ? (
            <>
              <p className="mb-5 text-sm text-muted sm:hidden">
                <span className="font-semibold text-ink">Class {cls}</span> · {shown.length} {shown.length === 1 ? "book" : "books"}
                {size && ` · ${size}`}
              </p>
              {shown.length === 0 ? (
                <p className="py-12 text-center text-base text-muted">
                  No {medium === "Hindi" ? "हिन्दी" : "English"} books for Class {cls} yet.
                </p>
              ) : (
                <Bookshelf key={`${cls}:${medium}`} books={shown} progress={progress} started={started} onOpen={pick} />
              )}
            </>
          ) : mineCount === 0 ? (
            <EmptyState
              icon={<Library size={26} aria-hidden="true" />}
              title="No books yet"
              message="Download a book once and it stays here, ready to open."
              action={
                <Button icon={<Plus size={16} aria-hidden="true" />} onClick={() => setView("get")}>
                  Get NCERT books
                </Button>
              }
            />
          ) : (
            <div className="flex flex-col gap-10">
              {mine.map(([c, list]) => (
                <section key={c} aria-labelledby={`${titleId}-c${c}`}>
                  <h3 id={`${titleId}-c${c}`} className="font-display mb-5 flex items-baseline gap-2 text-xl font-semibold text-ink">
                    Class {c}
                    <span className="font-sans text-sm font-medium text-muted">
                      {list.length} {list.length === 1 ? "book" : "books"}
                    </span>
                  </h3>
                  <Bookshelf books={list} progress={progress} started={started} onOpen={pick} />
                </section>
              ))}
            </div>
          )}
        </div>

        <p className="shrink-0 border-t border-line/70 px-4 py-3 text-sm text-muted sm:px-7">
          From ncert.nic.in, unchanged.<span className="max-sm:hidden"> Books stay on this device once downloaded.</span>
        </p>
      </div>
    </div>
  );
}

export function ncertStatus(book: NcertBook, job?: Job, shelf?: CatalogItem): string {
  if (job?.state === "queued") return "Waiting to download";
  if (job?.state === "running") return `Downloading lesson ${job.chapter} of ${book.chapters}`;
  if (job?.state === "error") return job.message === "Stopped." ? "Download stopped" : "Could not download";
  if (!shelf || shelf.pending) return "Not downloaded";
  if (shelf.partial) return `${Math.min(shelf.chapters, book.chapters)} of ${book.chapters} lessons ready`;
  return "On this device";
}
