"use client";

import { BookOpen, ChevronDown, ChevronLeft, ChevronRight, ExternalLink, MoveHorizontal, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button, cx, IconButton, SheetHeader, Spinner } from "@/components/ui";
import type { Book } from "@/lib/book/types";
import { findNcertBook } from "@/lib/ncert/catalog";

type NcertBook = Book & { ncert: NonNullable<Book["ncert"]> };
type PdfDoc = Awaited<ReturnType<typeof import("unpdf").getDocumentProxy>>;

const ZOOM_KEY = "voxera:page-zoom";
const ZOOMS = [0.75, 1, 1.25, 1.5, 2, 2.5, 3];
const FIT_MAX = 880;
const MAX_CANVAS_PIXELS = 12_000_000;
// iOS Safari kills the tab past a few hundred MB of canvas, and drawn pages are kept.
const PHONE_CANVAS_PIXELS = 4_000_000;
const HINT_KEY = "voxera:pinch-hint";

// Seen on phones: a page drawn while pdf.js was still loading its fonts lost its title text; such pages are drawn again.
let fontEpoch = 0;
if (typeof document !== "undefined" && document.fonts) document.fonts.addEventListener("loadingdone", () => (fontEpoch += 1));

export function chapterPdfUrl(book: NcertBook, chapter: number): string {
  return `/api/ncert/pdf/${book.ncert.code}/${book.ncert.chapterFiles[chapter] ?? chapter + 1}`;
}

export function lessonNumber(book: Book, position: number): number {
  return book.ncert?.chapterFiles[position] ?? position + 1;
}

export function ncertLessons(book: Book): { total: number; missing: number[] } {
  const files = book.ncert?.chapterFiles;
  if (!book.ncert || !files) return { total: book.chapters.length, missing: [] };
  const total = Math.max(findNcertBook(book.ncert.code)?.chapters ?? 0, book.chapters.length, ...files);
  const have = new Set(files);
  return { total, missing: Array.from({ length: total }, (_, i) => i + 1).filter((n) => !have.has(n)) };
}

// Imported NCERT titles sometimes carry PDF running-head residue, e.g. "Science58 Carbon and its Compounds", "Lines and angLes2".
export function cleanLessonTitle(title: string): string {
  return title
    .replace(/^\p{L}+\d+\s+(?=\p{Lu})/u, "")
    .replace(/(\p{Ll})\d+$/u, "$1")
    .trim();
}

const PHONE_QUERY = 640;

type Kind = "phone" | "wide";

function loadZoom(): Record<Kind, number | null> {
  try {
    const saved = Number(localStorage.getItem(`${ZOOM_KEY}:wide`));
    return { phone: null, wide: ZOOMS.includes(saved) ? saved : null };
  } catch {
    return { phone: null, wide: null };
  }
}

function hintSeen(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) === "1";
  } catch {
    return true;
  }
}

export function ChapterPdf({
  book,
  chapter,
  className,
  onPage,
  scrollTo,
  fitColumn = false,
  hideBar = false,
}: {
  book: NcertBook;
  chapter: number;
  className?: string;
  bare?: boolean;
  onPage?: (page: number, total: number) => void;
  scrollTo?: { page: number; id: number };
  fitColumn?: boolean;
  hideBar?: boolean;
}) {
  const src = chapterPdfUrl(book, chapter);
  const title = cleanLessonTitle(book.chapters.find((c) => c.index === chapter)?.title ?? "this lesson");
  return <PdfPages key={src} url={src} title={title} lang={book.lang} className={className} onPage={onPage} scrollTo={scrollTo} fitColumn={fitColumn} hideBar={hideBar} />;
}

function PdfPages({
  url,
  title,
  lang,
  className,
  onPage,
  scrollTo,
  fitColumn = false,
  hideBar = false,
}: {
  url: string;
  title: string;
  lang?: string;
  className?: string;
  onPage?: (page: number, total: number) => void;
  scrollTo?: { page: number; id: number };
  fitColumn?: boolean;
  hideBar?: boolean;
}) {
  const [doc, setDoc] = useState<PdfDoc | null>(null);
  const [sizes, setSizes] = useState<{ w: number; h: number }[]>([]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [chosen, setChosen] = useState(loadZoom);
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(1);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let loaded: PdfDoc | null = null;
    (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(String(res.status));
        const data = new Uint8Array(await res.arrayBuffer());
        const { getDocumentProxy } = await import("unpdf");
        const pdf = await getDocumentProxy(data);
        loaded = pdf;
        const pages = await Promise.all(
          Array.from({ length: pdf.numPages }, async (_, i) => {
            const vp = (await pdf.getPage(i + 1)).getViewport({ scale: 1 });
            return { w: vp.width, h: vp.height };
          }),
        );
        if (cancelled) return;
        setSizes(pages);
        setDoc(pdf);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      void loaded?.destroy();
    };
  }, [url, attempt]);

  const kind: Kind = width > 0 && width < PHONE_QUERY ? "phone" : "wide";
  const [split, setSplit] = useState<{ fit: boolean; zoom: number | null }>({ fit: fitColumn, zoom: null });
  if (split.fit !== fitColumn) setSplit({ fit: fitColumn, zoom: null });
  const zoom = fitColumn ? (split.zoom ?? 1) : (chosen[kind] ?? 1);
  const keepAt = useRef<number | null>(null);
  const applyZoom = (next: number) => {
    const el = scrollRef.current;
    if (el && el.scrollHeight > 0) keepAt.current = el.scrollTop / el.scrollHeight;
    if (fitColumn) {
      setSplit({ fit: true, zoom: next });
      return;
    }
    setChosen((c) => ({ ...c, [kind]: next }));
    if (kind === "phone") return;
    try {
      localStorage.setItem(`${ZOOM_KEY}:wide`, String(next));
    } catch {}
  };
  const setZoom = (step: number) => applyZoom(ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, ZOOMS.indexOf(zoom) + step))]);
  const [seen] = useState(hintSeen);
  const hint = !seen && !!doc && kind === "phone";
  useEffect(() => {
    if (!hint) return;
    try {
      localStorage.setItem(HINT_KEY, "1");
    } catch {}
  }, [hint]);

  const gutter = width < 640 ? 12 : 24;
  const fit = Math.max(200, Math.min(FIT_MAX, width - gutter * 2));
  const pageWidth = Math.round(fit * zoom);

  const pageTops = useMemo(
    () =>
      sizes.reduce<number[]>((tops, _, i) => {
        const prev = i === 0 ? 0 : tops[i - 1] + Math.round((pageWidth * sizes[i - 1].h) / sizes[i - 1].w) + 16;
        return [...tops, i === 0 ? 16 : prev];
      }, []),
    [sizes, pageWidth],
  );

  const reportPage = () => {
    const el = scrollRef.current;
    if (!el || pageTops.length === 0) return;
    const probe = el.scrollTop + el.clientHeight / 3;
    let n = 1;
    pageTops.forEach((t, i) => {
      if (t <= probe) n = i + 1;
    });
    setPage(n);
    onPage?.(n, pageTops.length);
  };

  useEffect(() => {
    if (doc) onPage?.(1, doc.numPages);
  }, [doc, onPage]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || keepAt.current === null) return;
    el.scrollTop = keepAt.current * el.scrollHeight;
    keepAt.current = null;
  }, [pageWidth]);

  const jumped = useRef<number | null>(null);
  useEffect(() => {
    const el = scrollRef.current;
    if (!doc || !el || !scrollTo || jumped.current === scrollTo.id) return;
    jumped.current = scrollTo.id;
    el.scrollTo({ top: Math.max(0, (pageTops[scrollTo.page - 1] ?? 0) - 8), behavior: "smooth" });
  }, [doc, scrollTo, pageTops]);

  return (
    <div className={cx("relative flex min-h-0 flex-col", className)}>
      <div ref={scrollRef} onScroll={reportPage} data-pan-x className="min-h-0 flex-1 touch-pan-x touch-pan-y touch-pinch-zoom overflow-auto overscroll-contain [scrollbar-width:thin]">
        {failed ? (
          <div className="flex min-h-full items-center justify-center p-6">
            <div className="flex max-w-sm flex-col items-center rounded-card bg-surface px-6 py-8 text-center shadow-card">
              <p className="font-display text-xl font-semibold text-ink">Pages did not open</p>
              <p className="mt-1 text-sm text-muted">Check your internet connection and try again.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Button
                  variant="secondary"
                  icon={<RotateCcw size={16} aria-hidden />}
                  onClick={() => {
                    setFailed(false);
                    setAttempt((n) => n + 1);
                  }}
                >
                  Try again
                </Button>
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 rounded-btn px-4 text-sm font-semibold text-violet-strong transition-colors hover:bg-soft"
                >
                  <ExternalLink size={16} aria-hidden />
                  Open them in a new tab
                </a>
              </div>
            </div>
          </div>
        ) : !doc ? (
          <div className="flex justify-center py-4" style={{ paddingInline: gutter }}>
            <div
              role="status"
              className="flex aspect-[1/1.414] w-full flex-col items-center justify-center gap-3 rounded-card bg-surface px-6 text-center shadow-card"
              style={{ maxWidth: fit }}
            >
              <Spinner size={28} className="text-violet" />
              <p lang={lang} className="font-display text-lg font-semibold text-ink">
                Opening {title}…
              </p>
              <p className="text-sm text-muted">Getting page 1 ready</p>
            </div>
          </div>
        ) : (
          <div className="flex w-max min-w-full animate-fade-in flex-col items-center gap-4 py-4" style={{ paddingInline: gutter }}>
            {sizes.map((s, i) => (
              <Fragment key={i}>
                <PdfPage doc={doc} number={i + 1} width={pageWidth} height={Math.round((pageWidth * s.h) / s.w)} total={sizes.length} />
                {i === 0 && hint && (
                  <p role="note" className="text-center text-sm text-muted" style={{ maxWidth: fit }}>
                    Pinch to zoom, or switch to Text for bigger letters
                  </p>
                )}
              </Fragment>
            ))}
          </div>
        )}
      </div>
      {doc && !failed && !hideBar && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-line/70 bg-surface px-2 max-sm:absolute max-sm:bottom-2 max-sm:right-2 max-sm:z-10 max-sm:rounded-full max-sm:border max-sm:px-1 max-sm:shadow-pop sm:px-4">
          <p className="text-[0.8125rem] tabular-nums text-muted max-sm:hidden sm:text-sm" aria-live="off">
            Page {page} of {sizes.length}
          </p>
          <div role="group" aria-label="Page size" className="flex shrink-0 items-center gap-0.5">
            {zoom !== 1 && (
              <>
                <button
                  type="button"
                  onClick={() => applyZoom(1)}
                  title="Show the whole width of the page"
                  aria-label="Fit width"
                  className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2 text-[0.8125rem] font-semibold text-ink transition-colors hover:bg-soft sm:px-3 sm:text-sm"
                >
                  <MoveHorizontal size={18} aria-hidden />
                  <span className="max-sm:sr-only">Fit width</span>
                </button>
                <span aria-hidden className="h-6 w-px bg-line" />
              </>
            )}
            <button
              type="button"
              onClick={() => setZoom(-1)}
              disabled={zoom === ZOOMS[0]}
              title="Make the pages smaller"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2.5 text-[0.8125rem] font-semibold text-ink transition-colors hover:bg-soft disabled:opacity-35 sm:px-3 sm:text-sm"
            >
              <ZoomOut size={18} aria-hidden />
              <span className="max-sm:sr-only">Smaller</span>
            </button>
            <span aria-hidden className="h-6 w-px bg-line" />
            <button
              type="button"
              onClick={() => setZoom(1)}
              disabled={zoom === ZOOMS[ZOOMS.length - 1]}
              title="Make the pages bigger"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2.5 text-[0.8125rem] font-semibold text-ink transition-colors hover:bg-soft disabled:opacity-35 sm:px-3 sm:text-sm"
            >
              <ZoomIn size={18} aria-hidden />
              <span className="max-sm:sr-only">Bigger</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function PdfPage({ doc, number, width, height, total }: { doc: PdfDoc; number: number; width: number; height: number; total: number }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const holderRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(number <= 2);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    const el = boxRef.current;
    if (!el || near) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "1200px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);

  useEffect(() => {
    if (!near) return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<void> } | null = null;
    const draw = async (): Promise<HTMLCanvasElement | null> => {
      const page = await doc.getPage(number);
      const base = page.getViewport({ scale: 1 });
      const phone = window.matchMedia("(pointer: coarse)").matches;
      const dpr = phone ? (window.devicePixelRatio || 1) * 2 : Math.min(window.devicePixelRatio || 1, 2);
      const cap = phone ? PHONE_CANVAS_PIXELS : MAX_CANVAS_PIXELS;
      let scale = (width / base.width) * dpr;
      const area = base.width * base.height * scale * scale;
      if (area > cap) scale *= Math.sqrt(cap / area);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.className = "block h-full w-full";
      const ctx = canvas.getContext("2d");
      if (!ctx || cancelled) return null;
      task = page.render({ canvas, canvasContext: ctx, viewport });
      await task.promise;
      return cancelled ? null : canvas;
    };
    const timer = setTimeout(async () => {
      for (let attempt = 0; attempt < 3 && !cancelled; attempt++) {
        const epoch = fontEpoch;
        let canvas: HTMLCanvasElement | null = null;
        try {
          canvas = await draw();
        } catch {
          continue;
        }
        if (!canvas) return;
        await document.fonts?.ready;
        if (cancelled) return;
        if (fontEpoch !== epoch && attempt < 2) continue;
        holderRef.current?.replaceChildren(canvas);
        setDrawn(true);
        return;
      }
    }, 80);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      task?.cancel();
    };
  }, [near, doc, number, width]);

  return (
    <div
      ref={boxRef}
      role="img"
      aria-label={`Page ${number} of ${total}`}
      className="relative shrink-0 overflow-hidden rounded-card bg-white shadow-card ring-1 ring-line/50"
      style={{ width, height }}
    >
      <div ref={holderRef} className={cx("h-full w-full transition-opacity duration-300", drawn ? "opacity-100" : "opacity-0")} />
      {!drawn && (
        <div className="absolute inset-0 flex items-center justify-center bg-surface">
          <Spinner size={22} className="text-muted" />
        </div>
      )}
    </div>
  );
}

export function LessonPicker({
  book,
  chapter,
  onChapter,
  compact = false,
  className,
}: {
  book: Book;
  chapter: number;
  onChapter: (index: number) => void;
  compact?: boolean;
  className?: string;
}) {
  const position = Math.max(0, book.chapters.findIndex((c) => c.index === chapter));
  const prev = book.chapters[position - 1];
  const next = book.chapters[position + 1];
  return (
    <div className={cx("flex min-w-0 items-center gap-1", className)}>
      <IconButton
        label="Previous lesson"
        icon={<ChevronLeft size={20} aria-hidden />}
        disabled={!prev}
        onClick={() => prev && onChapter(prev.index)}
        className={cx("disabled:opacity-30", compact && "max-sm:hidden")}
      />
      <label className="relative flex min-w-0 flex-1 items-center">
        <span className="sr-only">Lesson</span>
        <select
          value={chapter}
          onChange={(e) => onChapter(Number(e.target.value))}
          lang={book.lang}
          className="min-h-11 w-full min-w-0 cursor-pointer appearance-none truncate rounded-full border border-line/80 bg-surface py-2 pl-4 pr-10 text-base font-semibold text-ink shadow-raise transition-colors hover:border-violet/50 focus:border-violet"
        >
          {book.chapters.map((c, i) => (
            <option key={c.index} value={c.index}>
              {lessonNumber(book, i)}. {cleanLessonTitle(c.title)}
            </option>
          ))}
        </select>
        <ChevronDown size={18} aria-hidden className="pointer-events-none absolute right-3.5 text-muted" />
      </label>
      <IconButton
        label="Next lesson"
        icon={<ChevronRight size={20} aria-hidden />}
        disabled={!next}
        onClick={() => next && onChapter(next.index)}
        className={cx("disabled:opacity-30", compact && "max-sm:hidden")}
      />
    </div>
  );
}

export function OriginalPages({
  book,
  chapter,
  onChapter,
  onClose,
}: {
  book: NcertBook;
  chapter: number;
  onChapter: (index: number) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade-in bg-[rgb(var(--shade)/0.5)] backdrop-blur-[2px] sm:p-5"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="mx-auto flex h-full w-full max-w-5xl flex-col overflow-hidden bg-bg pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-pop focus:outline-none sm:rounded-[22px] sm:pb-0 sm:pt-0"
      >
        <SheetHeader title="Book pages" hint={book.title} titleId={titleId} icon={<BookOpen size={20} aria-hidden />} onClose={onClose} className="bg-surface" />
        <div className="flex items-center gap-2 border-b border-line/70 bg-surface px-2 py-2 sm:px-4">
          <LessonPicker book={book} chapter={chapter} onChapter={onChapter} className="flex-1 sm:max-w-xl" />
        </div>
        <ChapterPdf book={book} chapter={chapter} className="min-h-0 flex-1" />
      </div>
    </div>
  );
}
