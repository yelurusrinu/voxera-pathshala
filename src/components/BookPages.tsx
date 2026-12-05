"use client";

import { Bookmark, ChevronLeft, ChevronRight, Languages, Lightbulb, MapPin, Play, Share2, Sparkles, StickyNote, WholeWord, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_LAYOUT,
  HEADING_LINES,
  pageOfChunk,
  pageOfOffset,
  paginate,
  type Page,
  type PageLayout,
} from "@/lib/book/paginate";
import { segmentItem } from "@/lib/book/segments";
import { cleanLessonTitle } from "@/components/OriginalPages";
import { sentenceSpans, spanAt, type Span } from "@/lib/book/sentences";
import type { Book } from "@/lib/book/types";
import { textPageFit } from "@/lib/teach/boardLayout";

const FONT_SIZE = 18;
// Measured in Chrome for Georgia at 16px over three books: at 7.5px per character one line
// overflowed on some pages; 7.8 leaves about a line spare and never overflowed.
const CHAR_WIDTH = (7.8 * FONT_SIZE) / 16;
const LINE_HEIGHT = 32;
const PAGE_PAD_X_WIDE = 44;
const PAGE_PAD_X_NARROW = 20;
const PAGE_CHROME_Y = 92;
const SHORT_CHROME_Y = 60;
const MAX_LINE_CHARS = 70;
const SHORT_BOX = 420;
const MAX_TRIM = 6;
const SPREAD_MIN = 900;
const NARROW_COLUMN = 360;
const MIN_LINE_CHARS = 35;
const READING_FONT = 'Georgia, "Iowan Old Style", var(--font-devanagari), var(--font-telugu), serif';

export type PassageAction = "read" | "explain" | "simplify";
export type PassageExtra = "save" | "note" | "word" | "share" | "translate";

export type Speaking = {
  chunk: number;
  start: number;
  end: number;
  word: { start: number; end: number } | null;
} | null;

type Selection = { chunk: number; key: string; offset: number } | null;
type Ending = "chapter" | "book" | null;

const BROWSE_HOLD_MS = 20000;
const PAGE_READ_MS = 1200;
// Measured: the highlight went blank for under 0.5 s mid-passage when a chained read_passage arrived;
// turning at once flipped the page forward and straight back.
const NARRATION_SETTLE_MS = 1500;

const speakingKeyOf =(s: NonNullable<Speaking>) => `${s.chunk}:${s.word?.start ?? s.start}`;

function caretOffset(el: HTMLElement, x: number, y: number): number | null {
  let node: Node | null = null;
  let at = 0;
  if (typeof document.caretPositionFromPoint === "function") {
    const pos = document.caretPositionFromPoint(x, y);
    if (pos) [node, at] = [pos.offsetNode, pos.offset];
  } else if (typeof document.caretRangeFromPoint === "function") {
    const range = document.caretRangeFromPoint(x, y);
    if (range) [node, at] = [range.startContainer, range.startOffset];
  }
  if (!node || !el.contains(node)) return null;
  const range = document.createRange();
  range.setStart(el, 0);
  range.setEnd(node, at);
  return range.toString().length;
}


function splitTitle(title: string): { kicker: string | null; name: string } {
  const colon = title.indexOf(": ");
  if (colon > 0) {
    const kicker = title.slice(0, colon).replace(/^CHAPTER/, "Chapter");
    return { kicker: /^[IVXLC]+$/.test(kicker) ? `Chapter ${kicker}` : kicker, name: title.slice(colon + 2) };
  }
  const numbered = title.match(/^([IVXLC]+)\. (.+)$/);
  if (numbered) return { kicker: `Story ${numbered[1]}`, name: numbered[2] };
  return { kicker: null, name: title };
}

export function BookPages({
  book,
  cited,
  focus,
  position,
  next,
  readingCount,
  scale,
  speaking,
  onMarkRead,
  onPageRead,
  onAsk,
  onExtra,
  storyMode = false,
  onChapter,
  startChunk,
}: {
  onChapter?: (index: number) => void;
  startChunk?: number;
  book: Book;
  cited: number[];
  focus: { chunk: number; n: number; user: boolean } | null;
  position: number;
  next: { chunk: number; offset: number };
  readingCount: number;
  scale: number;
  speaking: Speaking;
  furthestRead: number;
  onMarkRead: (chunkIndex: number) => void;
  onAsk: (chunkIndex: number, action: PassageAction, offset: number) => void;
  onExtra: (chunkIndex: number, action: PassageExtra, offset: number) => void;
  onPageRead?: (chunk: number, endsChapter: boolean) => void;
  storyMode?: boolean;
}) {
  const spreadRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const el = spreadRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width);
      const height = Math.round(entry.contentRect.height);
      setBox((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const short = box.height > 0 && box.height < SHORT_BOX;
  const wide = box.width >= SPREAD_MIN || (short && box.width >= 640);
  const padX = wide ? PAGE_PAD_X_WIDE : PAGE_PAD_X_NARROW;
  const pageWidth = (wide ? box.width / 2 : box.width) - padX * 2;
  const fit = box.width > 0 && pageWidth + PAGE_PAD_X_NARROW * 2 < NARROW_COLUMN ? Math.max(0.75, Math.min(1, pageWidth / (MIN_LINE_CHARS * CHAR_WIDTH * scale))) : 1;
  const [room, setRoom] = useState(0);
  const avail = room > 0 ? room : box.height - (short ? SHORT_CHROME_Y : PAGE_CHROME_Y);
  const fitKey = `${box.width}:${avail}:${scale * fit}`;
  const [trim, setTrim] = useState({ key: "", n: 0 });
  const fitted = textPageFit({ room: avail, lineHeight: LINE_HEIGHT, scale: scale * fit, trim: trim.key === fitKey ? trim.n : 0 });
  const textScale = fitted.scale;
  const charsPerLine = Math.max(20, Math.min(MAX_LINE_CHARS, Math.floor(pageWidth / (CHAR_WIDTH * textScale))));
  const measure = Math.ceil(MAX_LINE_CHARS * CHAR_WIDTH * textScale);
  const lines = fitted.lines;
  const layout = useMemo<PageLayout>(() => (box.width > 0 ? { charsPerLine, lines } : DEFAULT_LAYOUT), [box.width, charsPerLine, lines]);

  const pages = useMemo(() => paginate(book, layout), [book, layout]);
  const spans = useMemo(() => {
    const m = new Map<number, { first: number; count: number }>();
    for (const p of pages) {
      const e = m.get(p.chapterIndex);
      if (e) e.count += 1;
      else m.set(p.chapterIndex, { first: p.number, count: 1 });
    }
    return m;
  }, [pages]);
  const [view, setView] = useState(() => ({ pages, index: pageOfChunk(pages, startChunk ?? position) }));
  const [seenFocus, setSeenFocus] = useState(focus);
  const speakingKey = speaking ? speakingKeyOf(speaking) : null;
  const [seenSpeaking, setSeenSpeaking] = useState<string | null>(null);
  const [selected, setSelected] = useState<Selection>(null);
  const citedSet = useMemo(() => new Set(cited), [cited]);
  const fromRange = useMemo(
    () => (selected ? spanAt(sentenceSpans(book.chunks[selected.chunk].text), selected.offset) : null),
    [book, selected],
  );

  const [browse, setBrowse] = useState(0);
  const [browsing, setBrowsing] = useState(false);
  const browsed = () => {
    setBrowsing(true);
    setBrowse((n) => n + 1);
  };
  useEffect(() => {
    if (!browsing) return;
    const timer = setTimeout(() => {
      setBrowsing(false);
      setSelected(null);
    }, BROWSE_HOLD_MS);
    return () => clearTimeout(timer);
  }, [browsing, browse]);
  const hold = browsing;

  const step = wide ? 2 : 1;
  const spreadStart = (i: number) => (wide ? i - (i % 2) : i);
  let nextIndex = view.index;
  const show = (target: number) => {
    const from = spreadStart(Math.min(nextIndex, pages.length - 1));
    if (target < from || target > from + step - 1) {
      nextIndex = target;
      setView({ pages, index: target });
    }
  };
  const [ended, setEnded] = useState(0);
  if (view.pages !== pages) {
    const first = view.pages[view.index]?.items[0];
    nextIndex = speaking && !hold
      ? pageOfOffset(pages, speaking.chunk, speaking.word?.start ?? speaking.start)
      : first
        ? pageOfOffset(pages, first.chunk, first.offset)
        : pageOfChunk(pages, position);
    setView({ pages, index: nextIndex });
  }
  if (focus !== seenFocus) {
    setSeenFocus(focus);
    if (focus?.user) {
      nextIndex = pageOfChunk(pages, focus.chunk);
      setView({ pages, index: nextIndex });
      setEnded(0);
      browsed();
    } else if (focus) {
      setEnded(0);
      const from = spreadStart(Math.min(nextIndex, pages.length - 1));
      // A resume mid-passage focuses the passage's first page; turning there flipped back, then forward again.
      const onSpread = pages.slice(from, from + step).some((p) => p.items.some((item) => item.chunk === focus.chunk));
      if (!hold && !speaking && !onSpread) {
        nextIndex = pageOfChunk(pages, focus.chunk);
        setView({ pages, index: nextIndex });
      }
    }
  }
  if (speakingKey !== seenSpeaking) {
    setSeenSpeaking(speakingKey);
    if (!hold && speaking) show(pageOfOffset(pages, speaking.chunk, speaking.word?.start ?? speaking.start));
    else if (!hold && seenSpeaking !== null) setEnded((n) => n + 1);
  }
  if (hold && ended) setEnded(0);

  const nextChunk = next.chunk;
  const nextOffset = next.offset;
  const chunkCount = book.chunks.length;
  useEffect(() => {
    if (!ended || speakingKey !== null) return;
    const timer = setTimeout(() => {
      setEnded(0);
      if (nextChunk >= chunkCount) return;
      const target = pageOfOffset(pages, nextChunk, nextOffset);
      setView((v) => {
        const from = wide ? v.index - (v.index % 2) : v.index;
        return target < from || target > from + (wide ? 2 : 1) - 1 ? { pages, index: target } : v;
      });
    }, NARRATION_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [ended, speakingKey, nextChunk, nextOffset, chunkCount, pages, wide]);

  const index = Math.min(view.index, pages.length - 1);
  const left = spreadStart(index);
  const [turn, setTurn] = useState({ left, dir: 0 });
  if (turn.left !== left) setTurn({ left, dir: left > turn.left ? 1 : -1 });
  const forward = useRef(false);
  const goTo = (target: number) => {
    forward.current = target > left;
    setSelected(null);
    browsed();
    setView({ pages, index: Math.max(0, Math.min(pages.length - 1, target)) });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, select, textarea, [role='dialog'], [role='menu'], [role='listbox']")) return;
      if (e.key === "Escape") setSelected(null);
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const delta = e.key === "ArrowRight" ? step : -step;
      forward.current = delta > 0;
      setSelected(null);
      setBrowsing(true);
      setBrowse((n) => n + 1);
      setView((v) => {
        const base = wide ? v.index - (v.index % 2) : v.index;
        return { ...v, index: Math.max(0, Math.min(v.pages.length - 1, base + delta)) };
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, wide]);

  const selecting = selected !== null;
  useLayoutEffect(() => {
    const boxes = Array.from(spreadRef.current?.querySelectorAll<HTMLElement>("[data-page-scroll]") ?? []);
    if (selecting || boxes.length === 0) return;
    const first = boxes[0];
    const measured = first.clientHeight - (parseFloat(getComputedStyle(first).paddingTop) || 0);
    if (Math.abs(measured - room) >= 1) {
      setRoom(measured);
      return;
    }
    const over = Math.max(...boxes.map((el) => el.scrollHeight - el.clientHeight));
    if (over <= 1) return;
    const add = Math.ceil(over / (LINE_HEIGHT * textScale));
    setTrim((t) => {
      const n = t.key === fitKey ? t.n : 0;
      return n >= MAX_TRIM ? t : { key: fitKey, n: Math.min(MAX_TRIM, n + add) };
    });
  }, [pages, left, room, fitKey, textScale, selecting, box.height, short]);

  const current = pages[left];
  const second = wide ? pages[left + 1] : undefined;
  const visibleChapter = second?.startsChapter ? second.chapterIndex : current.chapterIndex;
  useEffect(() => {
    onChapter?.(visibleChapter);
  }, [onChapter, visibleChapter]);
  useEffect(() => {
    if (!onPageRead) return;
    const timer = setTimeout(() => {
      if (!forward.current) return;
      forward.current = false;
      for (const i of wide ? [left, left + 1] : [left]) {
        const page = pages[i];
        const last = page?.items[page.items.length - 1];
        if (last) onPageRead(last.chunk, i >= pages.length - 1 || pages[i + 1].chapterIndex !== page.chapterIndex);
      }
    }, PAGE_READ_MS);
    return () => clearTimeout(timer);
  }, [left, pages, wide, onPageRead]);
  const endingOf = (i: number): Ending =>
    i >= pages.length - 1 ? "book" : pages[i + 1].chapterIndex !== pages[i].chapterIndex ? "chapter" : null;
  const shared = {
    book,
    citedSet,
    position,
    readingCount,
    scale: textScale,
    selected,
    fromRange,
    speaking,
    onSelect: (value: Selection) => {
      setSelected(value);
      if (value) browsed();
    },
    onMarkRead,
    onAsk,
    onExtra,
    storyMode,
    spans,
    short,
    padX,
    measure,
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="relative mx-auto flex min-h-0 w-full max-w-5xl flex-1">
        <TurnButton side="left" disabled={left <= 0} tucked={selected !== null} onClick={() => goTo(left - step)} />
        <div
          ref={spreadRef}
          className={`flex min-h-0 flex-1 overflow-hidden rounded-[14px] border bg-paper shadow-spread transition-[border-color,box-shadow] duration-300 ${
            storyMode ? "border-violet/40 ring-4 ring-violet/10" : "border-paper-line"
          }`}
        >
          <div
            key={left}
            className={`flex min-h-0 min-w-0 flex-1 ${turn.dir > 0 ? "page-turn-next" : turn.dir < 0 ? "page-turn-prev" : ""}`}
          >
            <PageView page={current} gutter={wide ? "right" : null} ending={endingOf(left)} {...shared} />
            {wide &&
              (second ? (
                <PageView page={second} gutter="left" ending={endingOf(left + 1)} {...shared} />
              ) : (
                <div className="flex-1 border-l border-paper-line bg-paper" />
              ))}
          </div>
        </div>
        <TurnButton side="right" disabled={left + step >= pages.length} tucked={selected !== null} onClick={() => goTo(left + step)} />
      </div>
    </div>
  );
}

function TurnButton({
  side,
  disabled,
  tucked,
  onClick,
}: {
  side: "left" | "right";
  disabled: boolean;
  tucked: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={side === "left" ? "Previous page" : "Next page"}
      title={side === "left" ? "Previous page" : "Next page"}
      className={`absolute z-[5] flex size-11 items-center justify-center rounded-full text-muted transition hover:text-violet-strong active:scale-95 disabled:pointer-events-none disabled:opacity-0 max-lg:bottom-0 max-lg:hover:bg-soft lg:top-1/2 lg:-translate-y-1/2 lg:border lg:border-line/80 lg:bg-surface lg:shadow-card lg:hover:border-violet/60 ${
        tucked ? "max-lg:hidden" : ""
      } ${side === "left" ? "left-1 lg:-left-16" : "right-1 lg:-right-16"}`}
    >
      {side === "left" ? <ChevronLeft size={22} /> : <ChevronRight size={22} />}
    </button>
  );
}

function PageView({
  page,
  book,
  citedSet,
  position,
  readingCount,
  scale,
  selected,
  fromRange,
  speaking,
  gutter,
  ending,
  spans,
  short,
  padX,
  measure,
  onSelect,
  onMarkRead,
  onAsk,
  onExtra,
  storyMode = false,
}: {
  short: boolean;
  padX: number;
  measure: number;
  ending: Ending;
  spans: Map<number, { first: number; count: number }>;
  page: Page;
  book: Book;
  citedSet: Set<number>;
  position: number;
  readingCount: number;
  scale: number;
  selected: Selection;
  fromRange: Span | null;
  speaking: Speaking;
  gutter: "left" | "right" | null;
  onSelect: (value: Selection) => void;
  onMarkRead: (chunkIndex: number) => void;
  onAsk: (chunkIndex: number, action: PassageAction, offset: number) => void;
  onExtra: (chunkIndex: number, action: PassageExtra, offset: number) => void;
  storyMode?: boolean;
}) {
  const shade =
    gutter === "right"
      ? "linear-gradient(to left, rgb(var(--shade) / 0.08), transparent 9%)"
      : gutter === "left"
        ? "linear-gradient(to right, rgb(var(--shade) / 0.08), transparent 9%)"
        : undefined;
  const { kicker, name } = splitTitle(page.chapterTitle);
  const span = spans.get(page.chapterIndex);
  const counter = `${book.kind === "textbook" ? `Lesson ${book.ncert?.chapterFiles[page.chapterIndex] ?? page.chapterIndex + 1}` : `Chapter ${page.chapterIndex + 1}`} · ${span ? `${page.number - span.first + 1} of ${span.count}` : page.number}`;
  const selectedHere = selected?.key.startsWith(`${page.number}:`) ? selected : null;
  const act = (run: () => void) => {
    run();
    onSelect(null);
  };
  const scrollRef = useRef<HTMLDivElement>(null);
  const speakingHere = speaking
    ? page.items.some(
        (item) =>
          item.chunk === speaking.chunk &&
          speaking.start < item.offset + item.text.length &&
          speaking.end > item.offset,
      )
    : false;
  const speakingKey = speakingHere && speaking ? speakingKeyOf(speaking) : null;

  useEffect(() => {
    const box = scrollRef.current;
    if (!speakingKey || !box || box.scrollHeight <= box.clientHeight) return;
    const mark =
      box.querySelector<HTMLElement>("[data-speaking-word]") ?? box.querySelector<HTMLElement>("[data-speaking]");
    if (!mark) return;
    const top = mark.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    const bottom = top + mark.offsetHeight;
    if (top < box.scrollTop) box.scrollTo({ top, behavior: "smooth" });
    else if (bottom > box.scrollTop + box.clientHeight)
      box.scrollTo({ top: bottom - box.clientHeight, behavior: "smooth" });
  }, [speakingKey]);

  const selectedKey = selectedHere?.key;
  useEffect(() => {
    const box = scrollRef.current;
    const mark = selectedKey ? box?.querySelector<HTMLElement>("[data-selected]") : null;
    if (!box || !mark) return;
    const top = mark.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    const bottom = top + mark.offsetHeight;
    if (bottom > box.scrollTop + 24 && top < box.scrollTop + box.clientHeight - 24) return;
    const head = parseFloat(getComputedStyle(box).paddingTop) || 0;
    box.scrollTo({ top: Math.max(0, top - head) });
  }, [selectedKey]);

  return (
    <article
      lang={book.lang ?? (book.language === "Telugu" ? "te" : undefined)}
      className={`flex min-w-0 flex-1 flex-col ${gutter === "left" ? "border-l border-paper-line" : ""}`}
      style={{ backgroundImage: shade }}
    >
      <div className={`truncate px-5 text-center italic text-muted lg:px-11 ${short ? "h-7 pt-1.5 text-xs" : "h-10 pt-3.5 text-[0.8125rem]"}`} style={{ fontFamily: READING_FONT }}>
        {page.startsChapter ? book.title : cleanLessonTitle(name)}
      </div>
      <div
        ref={scrollRef}
        data-page-scroll
        className={`min-h-0 flex-1 overflow-y-auto overflow-x-hidden [scrollbar-width:thin] ${short ? "pt-1" : "pt-2"}`}
        style={{ paddingInline: `max(${padX}px, calc((100% - ${measure}px) / 2))` }}
      >
        {page.startsChapter && (
          <div
            className="flex flex-col items-center justify-center text-center"
            style={{ height: HEADING_LINES * LINE_HEIGHT * scale }}
          >
            {kicker && <div className="text-sm font-semibold text-violet-strong">{kicker}</div>}
            <h2 className="font-display mt-1 line-clamp-2 text-[1.625rem] font-semibold leading-tight text-page-ink lg:text-[2rem]">{cleanLessonTitle(name)}</h2>
            <span aria-hidden className="mt-3 h-0.5 w-10 rounded-full bg-violet/60" />
          </div>
        )}
        {page.items.map((item, k) => {
          const key = `${page.number}:${k}`;
          const isCited = citedSet.has(item.chunk);
          const isCurrent = item.chunk === position;
          const isBeingRead = item.chunk >= position && item.chunk < position + readingCount;
          const isSelected = selected?.key === key;
          const firstOfChunk = !item.continued && book.chunks[item.chunk].text.startsWith(item.text);
          const end = item.offset + item.text.length;
          const pick = (offset: number) => {
            const sameSpot = isSelected && fromRange && offset >= fromRange.start && offset < fromRange.end;
            onSelect(sameSpot ? null : { chunk: item.chunk, key, offset });
          };
          const spokenHere = speaking?.chunk === item.chunk ? speaking : null;
          return (
            <div key={key} className="relative">
              {isCurrent && firstOfChunk && (
                <Bookmark
                  size={14}
                  fill="currentColor"
                  aria-label="Your place in the book"
                  className="absolute -left-4 top-2.5 text-violet lg:-left-6"
                />
              )}
              <p
                role="button"
                tabIndex={0}
                data-chunk={item.chunk}
                data-reading={isBeingRead || undefined}
                data-selected={isSelected || undefined}
                onClick={(e) => {
                  const at = caretOffset(e.currentTarget, e.clientX, e.clientY);
                  pick(Math.max(item.offset, Math.min(end, item.offset + (at ?? 0))));
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(isSelected ? null : { chunk: item.chunk, key, offset: item.offset });
                  }
                }}
                className={`-mx-2 cursor-pointer whitespace-pre-line rounded-md px-2 text-page-ink [text-wrap:pretty] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-violet/50 ${
                  item.continued ? "" : "[text-indent:1.4em]"
                } ${
                  isCited ? "bg-cite" : isBeingRead ? "bg-violet/[0.06]" : isSelected ? "" : "hover:bg-ink/[0.04]"
                }`}
                style={{
                  fontFamily: READING_FONT,
                  fontSize: FONT_SIZE * scale,
                  lineHeight: `${LINE_HEIGHT * scale}px`,
                  marginBottom: 0.4 * LINE_HEIGHT * scale,
                }}
              >
                <ItemText
                  text={item.text}
                  offset={item.offset}
                  sentence={spokenHere}
                  word={spokenHere?.word ?? null}
                  from={selected?.chunk === item.chunk ? fromRange : null}
                />
              </p>
              {(book.chunks[item.chunk].verses ?? [])
                .filter((v) => v.end > item.offset && v.end <= item.offset + item.text.length + 2)
                .map((v) => (
                  <p
                    key={v.start}
                    className="-mt-1 mb-2 rounded-r-lg border-l-4 border-violet/50 bg-violet/[0.06] px-3 py-1.5 font-sans text-page-ink"
                    style={{ fontSize: FONT_SIZE * scale * 0.85, lineHeight: `${LINE_HEIGHT * scale * 0.85}px` }}
                  >
                    <span className="mr-1.5 font-medium text-violet">భావం</span>
                    {v.meaning}
                  </p>
                ))}
            </div>
          );
        })}
      </div>
      {selectedHere && (
        <div
          role="toolbar"
          aria-label="What to do with this line"
          className="mx-2 mb-2 grid grid-cols-4 gap-1 rounded-[18px] border border-line/70 bg-surface p-1.5 sm:flex sm:flex-wrap sm:items-center sm:justify-center font-sans text-ink shadow-pop animate-[fade-up_160ms_ease-out] lg:mx-6"
        >
          <ToolbarButton primary label="Read from here" onClick={() => act(() => onAsk(selectedHere.chunk, "read", selectedHere.offset))}>
            <Play size={16} aria-hidden /> Read from here
          </ToolbarButton>
          {!storyMode && (
            <>
              <ToolbarButton label="Explain" onClick={() => act(() => onAsk(selectedHere.chunk, "explain", selectedHere.offset))}>
                <Lightbulb size={16} aria-hidden /> Explain
              </ToolbarButton>
              <ToolbarButton label="Explain more simply" onClick={() => act(() => onAsk(selectedHere.chunk, "simplify", selectedHere.offset))}>
                <Sparkles size={16} aria-hidden /> Simpler
              </ToolbarButton>
            </>
          )}
          <ToolbarButton label="Mark my place here" onClick={() => act(() => onMarkRead(selectedHere.chunk))}>
            <MapPin size={16} aria-hidden /> My place
          </ToolbarButton>
          {(
            [
              ["save", Bookmark, "Save line", "Save this line"],
              ["note", StickyNote, "Add note", "Write a note about this line"],
              ["word", WholeWord, "Meaning", "Meaning of the tapped word"],
              ["translate", Languages, "Translate", "Show in my language"],
              ["share", Share2, "Share", "Share this line"],
            ] as const
          )
            .filter(([action]) => !(storyMode && action === "word"))
            .map(([action, Icon, short, label]) => (
              <ToolbarButton key={action} label={label} onClick={() => act(() => onExtra(selectedHere.chunk, action, selectedHere.offset))}>
                <Icon size={16} aria-hidden /> {short}
              </ToolbarButton>
            ))}
          <ToolbarButton label="Close" wide onClick={() => onSelect(null)}>
            <X size={16} aria-hidden /> Close
          </ToolbarButton>
        </div>
      )}
      <div className={`${short ? "h-7" : "h-11"} items-center justify-center text-[0.8125rem] tabular-nums text-muted ${selectedHere ? "hidden" : "flex"}`}>
        {ending ? (
          <span className="flex items-center gap-2">
            <span className="font-semibold text-violet-strong">
              {ending === "book" ? (book.lang === "te" ? "సమాప్తం" : "The end") : endOfPart(book)}
            </span>
            <span aria-hidden>·</span>
            <span>{counter}</span>
          </span>
        ) : (
          <span>{counter}</span>
        )}
      </div>
    </article>
  );
}

function ItemText({
  text,
  offset,
  sentence,
  word,
  from,
}: {
  text: string;
  offset: number;
  sentence: Span | null;
  word: Span | null;
  from: Span | null;
}) {
  const segments = segmentItem(text, offset, { sentence, word, from });
  if (segments.length === 1 && !segments[0].sentence && !segments[0].from) return text;

  const render = (seg: (typeof segments)[number], k: number) =>
    seg.word ? (
      <span
        key={k}
        data-speaking-word
        className="-mx-px rounded-[3px] bg-violet px-px text-on-accent shadow-sm transition-colors duration-100 [box-decoration-break:clone]"
      >
        {seg.text}
      </span>
    ) : seg.from ? (
      <span
        key={k}
        className="rounded-sm bg-violet/15 underline decoration-violet decoration-2 underline-offset-4 [box-decoration-break:clone]"
      >
        {seg.text}
      </span>
    ) : (
      <span key={k}>{seg.text}</span>
    );

  const out: React.ReactNode[] = [];
  for (let k = 0; k < segments.length; k++) {
    if (!segments[k].sentence) {
      out.push(render(segments[k], k));
      continue;
    }
    const first = k;
    while (k + 1 < segments.length && segments[k + 1].sentence) k++;
    out.push(
      <span
        key={`s${first}`}
        data-speaking
        className="rounded bg-speak text-speak-ink ring-2 ring-violet/30 [box-decoration-break:clone]"
      >
        {segments.slice(first, k + 1).map((seg, n) => render(seg, first + n))}
      </span>,
    );
  }
  return <>{out}</>;
}

function ToolbarButton({
  children,
  label,
  onClick,
  primary = false,
  wide = false,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
  primary?: boolean;
  wide?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      className={`flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-medium transition ${
        primary
          ? "col-span-4 bg-violet font-semibold text-on-accent hover:bg-violet-strong"
          : "hover:bg-soft hover:text-violet-strong max-sm:flex-col max-sm:gap-0.5 max-sm:px-1 max-sm:py-1.5 max-sm:text-xs"
      } ${wide ? "max-sm:col-span-4" : ""}`}
    >
      {children}
    </button>
  );
}

function endOfPart(book: Book): string {
  if (book.kind === "textbook") return book.lang === "te" ? "పాఠం ముగిసింది" : "End of lesson";
  return book.lang === "te" ? "కథ ముగిసింది" : "End of chapter";
}
