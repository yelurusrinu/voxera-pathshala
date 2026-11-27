"use client";

import { ArrowRight, BookOpen } from "lucide-react";
import { useState, type CSSProperties } from "react";
import type { CatalogItem } from "@/lib/book/types";
import { findLanguage } from "@/lib/languages";
import { RemoveUploadButton } from "@/components/UploadBook";

export function bookSize(book: CatalogItem) {
  const bh = 232 + ((book.passages * 37 + book.chapters * 11) % 44);
  return { bw: Math.round(bh * 0.66), bh, bd: Math.round(22 + Math.min(24, book.passages / 30)) };
}

function sizeVars(book: CatalogItem): CSSProperties {
  const { bw, bh, bd } = bookSize(book);
  return { "--bw": bw, "--bh": bh, "--bd": bd } as CSSProperties;
}

export function languageLabel(language: string): string {
  return findLanguage(language)?.native ?? language;
}

export function ShelfVolume({ book, active }: { book: CatalogItem; active: boolean }) {
  const c = book.color;
  const lang = book.lang ?? findLanguage(book.language)?.code;
  const latin = !lang || lang === "en";
  return (
    <span className="shelf-book relative block" data-active={active} style={sizeVars(book)}>
      <span className="shelf-shadow" aria-hidden />
      <span className="shelf-volume">
        <span
          className="shelf-face shelf-spine flex flex-col items-center justify-between overflow-hidden py-3"
          style={{ background: `linear-gradient(90deg, color-mix(in oklab, ${c} 70%, black), color-mix(in oklab, ${c} 86%, black) 60%, color-mix(in oklab, ${c} 74%, black))` }}
          aria-hidden
        >
          <span className="h-px w-3/5 bg-[#f3dfb0]/50" />
          {/* Pseudo-content so Playwright's `text=<title>` resolves to the cover title, which stays visible on phones. */}
          <span
            data-title={book.title}
            className="min-h-0 flex-1 overflow-hidden py-2 font-serif text-[11px] tracking-wide text-white/85 [writing-mode:vertical-rl] after:content-[attr(data-title)]"
          />
          <span className="h-px w-3/5 bg-[#f3dfb0]/50" />
        </span>
        <span className="shelf-face shelf-pages" aria-hidden />
        <span className="shelf-face shelf-top" aria-hidden />
        <span
          className="shelf-face shelf-front flex flex-col text-white"
          style={{
            background: `linear-gradient(160deg, color-mix(in oklab, ${c} 82%, white) 0%, ${c} 42%, color-mix(in oklab, ${c} 72%, black) 100%)`,
          }}
        >
          <span className="absolute inset-y-0 left-[9px] w-[2px] bg-black/20 shadow-[1px_0_0_rgba(255,255,255,0.18)]" />
          <span className="absolute inset-0 bg-[linear-gradient(90deg,rgba(0,0,0,0.18),rgba(255,255,255,0.08)_8%,transparent_22%)]" />
          <span className="absolute inset-[11px] left-[19px] rounded-[2px] border border-white/25" />
          <span className="relative flex h-full flex-col items-center px-[10%] pb-[15%] pl-[17%] pt-[14%] text-center">
            <span
              lang={lang}
              className={`rounded-full border border-white/35 bg-black/10 px-2 py-[1px] text-white/90 ${
                latin ? "text-[9px] uppercase tracking-[0.2em]" : "text-[11px] leading-[1.5]"
              }`}
            >
              {languageLabel(book.language)}
            </span>
            {book.uploaded && (
              <span className="mt-1.5 rounded-full bg-white/90 px-2 py-[1px] text-[9px] font-medium uppercase tracking-[0.18em] text-black/70">
                Yours
              </span>
            )}
            <span className="mt-auto flex items-center gap-1.5" aria-hidden>
              <span className="h-px w-5 bg-[#f3dfb0]/70" />
              <span className="size-1 rotate-45 bg-[#f3dfb0]/80" />
              <span className="h-px w-5 bg-[#f3dfb0]/70" />
            </span>
            <span
              lang={lang}
              className={`mt-2.5 [text-wrap:balance] [text-shadow:0_1px_1px_rgba(0,0,0,0.25)] ${
                latin
                  ? "font-serif text-[calc(17px*var(--s))] leading-[1.18]"
                  : "font-sans text-[calc(20px*var(--s))] font-semibold leading-[1.35]"
              }`}
            >
              {book.title}
            </span>
            <span
              lang={lang}
              className={`mt-2 text-white/80 ${
                latin ? "text-[calc(11px*var(--s))] uppercase tracking-[0.14em]" : "text-[calc(11.5px*var(--s))] leading-snug"
              }`}
            >
              {book.author}
            </span>
          </span>
        </span>
      </span>
    </span>
  );
}

export function Bookshelf({
  books,
  progress,
  initialActive,
  onOpen,
  trailing,
  onRemoved,
}: {
  books: CatalogItem[];
  progress: Map<string, number>;
  initialActive?: string;
  onOpen: (id: string) => void;
  trailing?: React.ReactNode;
  onRemoved?: (id: string) => void;
}) {
  const [activeId, setActiveId] = useState(initialActive ?? books[0]?.id);
  const active = books.find((b) => b.id === activeId) ?? books[0];

  return (
    <div>
      <ShelfStage>
        {books.map((book) => (
          <li key={book.id} className="snap-center">
            <button
              type="button"
              onClick={() => onOpen(book.id)}
              onMouseEnter={() => setActiveId(book.id)}
              onFocus={() => setActiveId(book.id)}
              aria-label={`${book.title} by ${book.author}`}
              className="shelf-button block cursor-pointer"
            >
              <ShelfVolume book={book} active={book.id === active?.id} />
            </button>
          </li>
        ))}
        {trailing && <li className="snap-center self-end pb-1 max-sm:origin-bottom-left max-sm:scale-[0.8]">{trailing}</li>}
      </ShelfStage>

      {active && <ShelfDetails book={active} done={progress.get(active.id) ?? 0} onOpen={onOpen} onRemoved={onRemoved} />}
    </div>
  );
}

export function ShelfStage({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative">
      <div className="absolute inset-x-0 bottom-[30px] top-0 rounded-t-[28px] bg-[linear-gradient(180deg,var(--shelf-a),var(--shelf-b))] shadow-[inset_0_10px_24px_-18px_rgb(var(--shade)/0.25)]" />
      <div className="shelf-scroll relative overflow-x-auto overscroll-x-contain">
        <ul
          className="mx-auto flex w-max snap-x snap-mandatory items-end gap-5 px-6 pt-10 sm:gap-9 sm:px-10 sm:pt-12"
        >
          {children}
        </ul>
      </div>
      <div className="relative">
        <div className="h-[12px] bg-[linear-gradient(180deg,var(--ledge-a),var(--ledge-b))]" />
        <div className="h-[18px] rounded-b-[6px] bg-[linear-gradient(180deg,var(--lip-a),var(--lip-b))] shadow-[0_22px_30px_-20px_rgb(var(--shade)/0.45),inset_0_1px_0_var(--lip-hi)]" />
      </div>
    </div>
  );
}

function ShelfDetails({
  book,
  done,
  onOpen,
  onRemoved,
}: {
  book: CatalogItem;
  done: number;
  onOpen: (id: string) => void;
  onRemoved?: (id: string) => void;
}) {
  return (
    <section
      key={book.id}
      aria-live="polite"
      className="mt-8 grid animate-[shelf-panel-in_320ms_ease-out] gap-6 rounded-3xl border border-line bg-surface p-6 shadow-card sm:grid-cols-[1fr_auto] sm:items-center sm:p-8"
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-muted">
          <span className="size-2 rounded-full" style={{ background: book.color }} />
          {book.subject && <span>{book.subject}</span>}
          {book.grade && <span>· {book.grade} ·</span>}
          <span lang={book.lang}>{languageLabel(book.language)}</span> · {book.chapters} {book.kind === "textbook" ? "lessons" : "chapters"}
        </div>
        <h3 lang={book.lang} className="mt-2 font-serif text-2xl leading-snug text-ink sm:text-[28px]">
          <button type="button" onClick={() => onOpen(book.id)} className="text-left transition-colors hover:text-violet">
            {book.title}
          </button>
        </h3>
        <p lang={book.lang} className="mt-1 text-sm text-muted">{book.author}</p>
        {book.uploaded && onRemoved && <RemoveUploadButton book={book} onRemoved={onRemoved} className="mt-2 -ml-3" />}
        <p className="mt-3 max-w-xl font-serif text-[17px] leading-relaxed text-ink/80">{book.blurb}</p>
        {done > 0 && (
          <div className="mt-4 flex max-w-sm items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full bg-violet" style={{ width: `${done}%` }} />
            </div>
            <span className="text-xs tabular-nums text-muted">{done}% read</span>
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={() => onOpen(book.id)}
        className="flex items-center justify-center gap-2 rounded-full bg-ink px-6 py-3 text-sm font-medium text-bg shadow-raise transition hover:-translate-y-px hover:bg-violet hover:text-on-accent active:translate-y-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet/30"
      >
        {done > 0 ? <BookOpen size={16} /> : null}
        {done > 0 ? "Continue reading" : "Open book"}
        <ArrowRight size={16} />
      </button>
    </section>
  );
}

export function ShelfSkeleton() {
  const heights = [236, 262, 248, 270, 240, 256];
  return (
    <div aria-busy="true" aria-label="Loading the library">
      <ShelfStage>
        {heights.map((h, i) => (
          <li key={i} className="shrink-0" aria-hidden>
            <span
              className="skeleton block rounded-[3px_6px_6px_3px] [--sk:1] max-sm:[--sk:0.72]"
              style={{ width: `calc(${Math.round(h * 0.66)}px * var(--sk))`, height: `calc(${h}px * var(--sk))`, animationDelay: `${i * 120}ms` }}
            />
          </li>
        ))}
      </ShelfStage>
      <div className="mt-8 rounded-3xl border border-line bg-surface p-6 sm:p-8">
        <div className="skeleton h-3 w-40 rounded-full" />
        <div className="skeleton mt-4 h-7 w-72 max-w-full rounded-lg" />
        <div className="skeleton mt-3 h-3 w-28 rounded-full" />
        <div className="skeleton mt-5 h-4 w-full max-w-xl rounded-full" />
        <div className="skeleton mt-2.5 h-4 w-4/5 max-w-md rounded-full" />
      </div>
    </div>
  );
}
