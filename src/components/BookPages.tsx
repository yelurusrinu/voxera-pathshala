"use client";

import { Bookmark, BookmarkPlus, ChevronLeft, ChevronRight, Languages, Lightbulb, Play, Share2, Sparkles, WholeWord, X } from "lucide-react";
import { ChapterMenu } from "@/components/ChapterMenu";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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
import { sentenceSpans, spanAt, type Span } from "@/lib/book/sentences";
import type { Book } from "@/lib/book/types";

const WIDE = "(min-width: 1024px)";

// Measured in Chrome for Georgia at 16px over three books: at 7.5px per character one line
// overflowed on some pages; 7.8 leaves about a line spare and never overflowed.
const CHAR_WIDTH = 7.8;
const LINE_HEIGHT = 28;
const FONT_SIZE = 16;
const PAGE_PAD_X = 44;
const PAGE_CHROME_Y = 84;

export type PassageAction = "read" | "explain" | "simplify";
export type PassageExtra = "save" | "word" | "share" | "translate";

export type Speaking = {
  chunk: number;
  start: number;
  end: number;
  word: { start: number; end: number } | null;
} | null;

type Selection = { chunk: number; key: string; offset: number } | null;
type Ending = "chapter" | "book" | null;

const BROWSE_HOLD_MS = 20000;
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

function useWide() {
  return useSyncExternalStore(
    (notify) => {
      const mq = window.matchMedia(WIDE);
      mq.addEventListener("change", notify);
      return () => mq.removeEventListener("change", notify);
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  );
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
  furthestRead,
  onMarkRead,
  onAsk,
  onExtra,
  storyMode = false,
  onChapter,
}: {
  onChapter?: (index: number) => void;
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
  storyMode?: boolean;
}) {
  const wide = useWide();
  const spreadRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<PageLayout>(DEFAULT_LAYOUT);

  useEffect(() => {
    const el = spreadRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const pageWidth = (wide ? width / 2 : width) - PAGE_PAD_X * 2;
      const next = {
        charsPerLine: Math.max(20, Math.floor(pageWidth / (CHAR_WIDTH * scale))),
        lines: Math.max(9, Math.floor((height - PAGE_CHROME_Y) / (LINE_HEIGHT * scale))),
      };
      setLayout((prev) =>
        prev.charsPerLine === next.charsPerLine && prev.lines === next.lines ? prev : next,
      );
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [wide, scale]);

  const pages = useMemo(() => paginate(book, layout), [book, layout]);
  const [view, setView] = useState(() => ({ pages, index: pageOfChunk(pages, position) }));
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
  const goTo = (target: number) => {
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

  const current = pages[left];
  const second = wide ? pages[left + 1] : undefined;
  const visibleChapter = second?.startsChapter ? second.chapterIndex : current.chapterIndex;
  useEffect(() => {
    onChapter?.(visibleChapter);
  }, [onChapter, visibleChapter]);
  const endingOf = (i: number): Ending =>
    i >= pages.length - 1 ? "book" : pages[i + 1].chapterIndex !== pages[i].chapterIndex ? "chapter" : null;
  const shared = {
    book,
    citedSet,
    position,
    readingCount,
    scale,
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
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mx-auto mb-2.5 flex w-full max-w-5xl items-center justify-between gap-3">
        <ChapterMenu
          chapters={book.chapters.map((c) => ({
            index: c.index,
            ...splitTitle(c.title),
            read: c.lastChunk <= furthestRead,
          }))}
          current={visibleChapter}
          onChoose={(index) => {
            const chapter = book.chapters.find((c) => c.index === index);
            if (chapter) goTo(pageOfChunk(pages, chapter.firstChunk));
          }}
        />
        <span className="shrink-0 rounded-full border border-line bg-surface px-3 py-1 text-xs tabular-nums text-muted">
          Page {current.number}
          {second ? `–${second.number}` : ""} of {pages.length}
        </span>
      </div>

      <div className="relative mx-auto flex min-h-0 w-full max-w-5xl flex-1">
        <TurnButton side="left" disabled={left <= 0} onClick={() => goTo(left - step)} />
        <div
          ref={spreadRef}
          className={`flex min-h-0 flex-1 overflow-hidden rounded-lg border bg-paper shadow-spread transition-[border-color,box-shadow] duration-300 ${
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
        <TurnButton side="right" disabled={left + step >= pages.length} onClick={() => goTo(left + step)} />
      </div>
    </div>
  );
}

function TurnButton({
  side,
  disabled,
  onClick,
}: {
  side: "left" | "right";
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={side === "left" ? "Previous page" : "Next page"}
      className={`absolute top-1/2 z-10 -translate-y-1/2 rounded-full border border-line bg-surface p-2.5 text-ink shadow-raise transition hover:border-violet hover:text-violet active:scale-95 disabled:pointer-events-none disabled:opacity-0 ${
        side === "left" ? "-left-4 lg:-left-14" : "-right-4 lg:-right-14"
      }`}
    >
      {side === "left" ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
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
  onSelect,
  onMarkRead,
  onAsk,
  onExtra,
  storyMode = false,
}: {
  ending: Ending;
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

  return (
    <article
      lang={book.lang ?? (book.language === "Telugu" ? "te" : undefined)}
      className={`flex min-w-0 flex-1 flex-col ${gutter === "left" ? "border-l border-paper-line" : ""}`}
      style={{ backgroundImage: shade }}
    >
      <div className="h-10 truncate px-11 pt-5 text-center text-[10px] uppercase tracking-[0.22em] text-muted">
        {page.startsChapter ? book.title : name}
      </div>
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-11 pt-2 [scrollbar-width:none]">
        {page.startsChapter && (
          <div
            className="flex flex-col items-center justify-center text-center"
            style={{ height: HEADING_LINES * LINE_HEIGHT * scale }}
          >
            {kicker && <div className="text-[11px] uppercase tracking-[0.3em] text-violet">{kicker}</div>}
            <h2 className="mt-2 line-clamp-2 font-serif text-[26px] leading-tight text-page-ink">{name}</h2>
            <div className="mt-3 flex items-center gap-1.5" aria-hidden>
              <span className="h-px w-6 bg-page-ink/20" />
              <span className="size-1 rotate-45 bg-violet/60" />
              <span className="h-px w-6 bg-page-ink/20" />
            </div>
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
                  size={13}
                  fill="currentColor"
                  aria-label="Your reading position"
                  className="absolute -left-6 top-2 text-violet"
                />
              )}
              <p
                role="button"
                tabIndex={0}
                data-chunk={item.chunk}
                data-reading={isBeingRead || undefined}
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
                className={`-mx-2 cursor-pointer whitespace-pre-line rounded px-2 font-serif text-page-ink outline-none transition-colors focus-visible:ring-2 focus-visible:ring-violet/50 ${
                  item.continued ? "" : "[text-indent:1.4em]"
                } ${
                  isCited
                      ? "bg-cite"
                      : isBeingRead
                      ? "bg-violet/[0.08]"
                      : isSelected
                        ? ""
                        : "hover:bg-ink/[0.045]"
                }`}
                style={{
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
                    className="-mt-1 mb-2 rounded-r-lg border-l-2 border-violet/50 bg-violet/[0.06] px-3 py-1.5 font-sans text-page-ink/80"
                    style={{ fontSize: FONT_SIZE * scale * 0.82, lineHeight: `${LINE_HEIGHT * scale * 0.85}px` }}
                  >
                    <span className="mr-1.5 text-[10px] font-medium uppercase tracking-[0.12em] text-violet">భావం</span>
                    {v.meaning}
                  </p>
                ))}
            </div>
          );
        })}
      </div>
      <div className="flex h-9 items-start justify-center font-serif text-xs text-muted">
        {selectedHere ? (
          <div
            role="toolbar"
            aria-label="Ask about this passage"
            className="flex max-w-full items-center overflow-x-auto whitespace-nowrap rounded-full border border-line bg-surface px-1 font-sans [scrollbar-width:none] text-xs text-ink shadow-pop"
          >
            <ToolbarButton label="Read from here" onClick={() => act(() => onAsk(selectedHere.chunk, "read", selectedHere.offset))}>
              <Play size={13} /> Read<span className="hidden sm:inline"> from here</span>
            </ToolbarButton>
            {!storyMode && (
              <>
                <ToolbarButton label="Explain" onClick={() => act(() => onAsk(selectedHere.chunk, "explain", selectedHere.offset))}>
                  <Lightbulb size={13} /> <span className="hidden sm:inline">Explain</span>
                </ToolbarButton>
                <ToolbarButton label="Simpler" onClick={() => act(() => onAsk(selectedHere.chunk, "simplify", selectedHere.offset))}>
                  <Sparkles size={13} /> <span className="hidden sm:inline">Simpler</span>
                </ToolbarButton>
              </>
            )}
            <ToolbarButton label="I'm here" onClick={() => act(() => onMarkRead(selectedHere.chunk))}>
              <Bookmark size={13} /> <span className="hidden sm:inline">I&apos;m here</span>
            </ToolbarButton>
            <span className="mx-0.5 h-4 w-px bg-line" />
            {(
              [
                ["save", BookmarkPlus, "Save this line"],
                ["word", WholeWord, "Meaning of the tapped word"],
                ["translate", Languages, "Show in my language"],
                ["share", Share2, "Share this line"],
              ] as const
            ).filter(([action]) => !(storyMode && action === "word")).map(([action, Icon, label]) => (
              <button
                key={action}
                type="button"
                aria-label={label}
                title={label}
                onClick={() => act(() => onExtra(selectedHere.chunk, action, selectedHere.offset))}
                className="shrink-0 rounded-full p-1.5 text-ink/70 transition hover:bg-soft hover:text-violet"
              >
                <Icon size={13} />
              </button>
            ))}
            <button
              type="button"
              aria-label="Close"
              onClick={() => onSelect(null)}
              className="rounded-full p-1.5 text-muted transition hover:bg-soft hover:text-ink"
            >
              <X size={13} />
            </button>
          </div>
        ) : ending ? (
          <span className="flex items-center gap-2 pt-1">
            <span aria-hidden className="h-px w-5 bg-page-ink/20" />
            <span className="font-sans text-[10px] font-medium uppercase tracking-[0.2em] text-violet">
              {ending === "book" ? (book.lang === "te" ? "సమాప్తం" : "The end") : endOfPart(book)}
            </span>
            <span aria-hidden className="h-px w-5 bg-page-ink/20" />
            <span>{page.number}</span>
          </span>
        ) : (
          <span className="pt-1.5">{page.number}</span>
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
        className="rounded-sm bg-speak text-speak-ink [box-decoration-break:clone]"
      >
        {segments.slice(first, k + 1).map((seg, n) => render(seg, first + n))}
      </span>,
    );
  }
  return <>{out}</>;
}

function ToolbarButton({ children, label, onClick }: { children: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex shrink-0 items-center gap-1 rounded-full px-2 py-1.5 transition hover:bg-violet/10 hover:text-violet sm:px-2.5"
    >
      {children}
    </button>
  );
}

function endOfPart(book: Book): string {
  if (book.kind === "textbook") return book.lang === "te" ? "పాఠం ముగిసింది" : "End of lesson";
  return book.lang === "te" ? "కథ ముగిసింది" : "End of chapter";
}
