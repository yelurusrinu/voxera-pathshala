"use client";

import { BookCheck, Clock, Flame, Menu, Play } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import type { CatalogItem } from "@/lib/book/types";
import type { Bookmark } from "@/lib/context/manager";
import { Drawer, useMedia } from "@/components/Drawer";
import { HomeSidebar, SidebarDrawerContent, type SavedLine, type SidebarData } from "@/components/HomeSidebar";
import { LanguageMenu } from "@/components/LanguageMenu";
import { Logo } from "@/components/Logo";
import type { Provider } from "@/lib/voice/types";
import { Bookshelf, languageLabel, ShelfSkeleton, ShelfVolume } from "@/components/Bookshelf";
import { ThemeCycleButton } from "@/components/ThemeSwitch";
import { UploadBook } from "@/components/UploadBook";
import { loadStats, minutesSince, streak } from "@/lib/stats";
import { StudyDashboard } from "@/components/StudyDashboard";
import { scoped } from "@/lib/profile";

const LAST_BOOK_KEY = "voxera:last-book";
const RECENT_KEY = "voxera:recent-books";
const SIDEBAR_KEY = "voxera:sidebar";
const WIDE = "(min-width: 1024px)";

function readContext(id: string): { furthestRead?: number; bookmarks?: Bookmark[] } | null {
  try {
    const raw = localStorage.getItem(scoped(`voxera:context:${id}`));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function savedProgress(item: CatalogItem): number {
  const furthest = readContext(item.id)?.furthestRead ?? -1;
  return Math.min(100, Math.max(0, Math.round(((furthest + 1) / item.passages) * 100)));
}

function readList(key: string): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function lastBookId(): string | null {
  try {
    return localStorage.getItem(scoped(LAST_BOOK_KEY));
  } catch {
    return null;
  }
}

function loadCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === "collapsed";
  } catch {
    return false;
  }
}

export function Catalog({
  books,
  error,
  language,
  engine,
  onLanguage,
  onOpen,
  onBooksChanged,
  sidebarFooter,
}: {
  books: CatalogItem[] | null;
  error: string | null;
  language: string;
  engine: Provider;
  onLanguage: (value: string) => void;
  onOpen: (id: string, chunk?: number) => void;
  onBooksChanged: () => void;
  sidebarFooter?: React.ReactNode;
}) {
  const wide = useMedia(WIDE);
  const [collapsed, setCollapsedState] = useState(loadCollapsed);
  const [drawer, setDrawer] = useState(false);
  const closeDrawer = useCallback(() => setDrawer(false), []);
  const setCollapsed = (value: boolean) => {
    setCollapsedState(value);
    try {
      localStorage.setItem(SIDEBAR_KEY, value ? "collapsed" : "open");
    } catch {}
  };

  const progress = useMemo(
    () => new Map((books ?? []).map((item) => [item.id, savedProgress(item)])),
    [books],
  );

  const resume = useMemo(() => {
    const started = (books ?? []).filter((b) => (progress.get(b.id) ?? 0) > 0);
    if (started.length === 0) return null;
    const last = lastBookId();
    return (
      started.find((b) => b.id === last) ??
      started.reduce((a, b) => ((progress.get(b.id) ?? 0) > (progress.get(a.id) ?? 0) ? b : a))
    );
  }, [books, progress]);

  const open = (id: string, chunk?: number) => {
    try {
      localStorage.setItem(scoped(LAST_BOOK_KEY), id);
      localStorage.setItem(scoped(RECENT_KEY), JSON.stringify([id, ...readList(scoped(RECENT_KEY)).filter((x) => x !== id)].slice(0, 12)));
    } catch {}
    onOpen(id, chunk);
  };

  const listening = useMemo(() => {
    const stats = loadStats();
    return {
      streak: streak(stats),
      week: minutesSince(stats, 7),
      chapters: Object.values(stats.finished).reduce((sum, n) => sum + n, 0),
    };
  }, []);

  const headline = "What would you like to explore today?";
  const [filter, setFilter] = useState("all");
  const languages = useMemo(() => {
    const counts = new Map<string, { count: number; lang?: string }>();
    for (const b of books ?? []) {
      const entry = counts.get(b.language) ?? { count: 0, lang: b.lang };
      entry.count += 1;
      counts.set(b.language, entry);
    }
    return [...counts].map(([language, { count, lang }]) => ({ language, count, lang }));
  }, [books]);
  const [subject, setSubject] = useState("all");
  const subjects = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of books ?? []) counts.set(b.subject ?? "Your books", (counts.get(b.subject ?? "Your books") ?? 0) + 1);
    return [...counts];
  }, [books]);
  const shown = useMemo(
    () =>
      (books ?? []).filter(
        (b) => (filter === "all" || b.language === filter) && (subject === "all" || (b.subject ?? "Your books") === subject),
      ),
    [books, filter, subject],
  );

  const sidebar: SidebarData = useMemo(() => {
    const list = books ?? [];
    const byId = new Map(list.map((b) => [b.id, b]));
    const last = lastBookId();
    const order = [...(last ? [last] : []), ...readList(scoped(RECENT_KEY))];
    const started = list
      .filter((b) => (progress.get(b.id) ?? 0) > 0)
      .sort((a, b) => (progress.get(b.id) ?? 0) - (progress.get(a.id) ?? 0));
    const recentIds = [...new Set([...order.filter((id) => byId.has(id)), ...started.map((b) => b.id)])].slice(0, 5);
    const saved: SavedLine[] = list
      .flatMap((b) =>
        (readContext(b.id)?.bookmarks ?? []).map((m) => ({
          bookId: b.id,
          bookTitle: b.title,
          lang: b.lang,
          chunk: m.chunk,
          text: m.text,
          at: m.at ?? 0,
        })),
      )
      .sort((a, b) => b.at - a.at);
    return {
      filters: [
        { value: "all", label: "All books", count: list.length },
        ...languages.map((l) => ({ value: l.language, label: languageLabel(l.language), count: l.count, lang: l.lang })),
      ],
      filter,
      recent: recentIds.map((id) => ({ book: byId.get(id)!, done: progress.get(id) ?? 0 })),
      saved,
      listening,
    };
  }, [books, progress, languages, filter, listening]);

  const sidebarProps = {
    ...sidebar,
    language,
    engine,
    onLanguage,
    onFilter: setFilter,
    onOpen: open,
    onAdded: (id: string) => {
      onBooksChanged();
      open(id);
    },
    footer: sidebarFooter,
  };

  return (
    <div className="flex h-full">
      {wide && <HomeSidebar {...sidebarProps} collapsed={collapsed} onCollapse={setCollapsed} />}
      {!wide && (
        <Drawer open={drawer} onClose={closeDrawer} label="Menu">
          <SidebarDrawerContent {...sidebarProps} onClose={closeDrawer} />
        </Drawer>
      )}
      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-5 pb-16 pt-8 sm:px-8">
          {!wide && (
            <header className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDrawer(true)}
                  aria-label="Open menu"
                  aria-expanded={drawer}
                  className="-ml-2 rounded-full p-2 text-ink transition hover:bg-soft active:scale-95"
                >
                  <Menu size={20} />
                </button>
                <Logo tagline={false} />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted max-md:hidden">Explain in</span>
                <LanguageMenu value={language} onChange={onLanguage} engine={engine} compact />
                <ThemeCycleButton />
              </div>
            </header>
          )}

          {resume ? (
            <ContinueHero book={resume} done={progress.get(resume.id) ?? 0} onOpen={open} />
          ) : (
            <div className="mx-auto mt-12 max-w-2xl animate-[fade-up_420ms_ease-out] text-center sm:mt-14">
              <div className="text-[11px] uppercase tracking-[0.28em] text-violet">The library</div>
              <h1 className="mt-4 font-serif text-4xl leading-tight text-ink sm:text-[52px] sm:leading-[1.08] [text-wrap:balance]">{headline}</h1>
              <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
                Take a book from the shelf. Voxera reads it aloud, explains it in your language, and you can
                interrupt with a question anytime.
              </p>
            </div>
          )}

          {!wide && <ListeningStats {...listening} />}

          {books && <StudyDashboard books={books} onOpen={open} />}

          {error && (
            <p role="alert" className="mt-10 rounded-lg border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
              {error}
            </p>
          )}

          <section id="shelf" className={`scroll-mt-6 ${resume ? "mt-20" : "mt-10 sm:mt-12"}`} aria-label="Bookshelf">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
              {resume ? (
                <h2 className="font-serif text-3xl leading-tight text-ink sm:text-4xl">{headline}</h2>
              ) : (
                <h2 className="text-[11px] font-medium uppercase tracking-[0.24em] text-muted">On the shelf</h2>
              )}
              {books && subjects.length > 1 && (
                <div role="group" aria-label="Filter by subject" className="flex flex-wrap gap-1.5">
                  <FilterChip active={subject === "all"} count={books.length} onClick={() => setSubject("all")}>
                    All subjects
                  </FilterChip>
                  {subjects.map(([name, count]) => (
                    <FilterChip key={name} active={subject === name} count={count} onClick={() => setSubject(name)}>
                      {name}
                    </FilterChip>
                  ))}
                </div>
              )}
              {books && languages.length > 1 && (
                <div role="group" aria-label="Filter books by language" className="flex flex-wrap gap-1.5">
                  <FilterChip active={filter === "all"} count={books.length} onClick={() => setFilter("all")}>
                    All
                  </FilterChip>
                  {languages.map((l) => (
                    <FilterChip
                      key={l.language}
                      active={filter === l.language}
                      count={l.count}
                      lang={l.lang}
                      onClick={() => setFilter(l.language)}
                    >
                      {languageLabel(l.language)}
                    </FilterChip>
                  ))}
                </div>
              )}
            </div>

            {books ? (
              books.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-line px-6 py-16 text-center">
                  <p className="font-serif text-2xl text-ink">The shelf is empty</p>
                  <p className="mt-2 text-sm text-muted">Add a book to the server&apos;s library and it will appear here.</p>
                </div>
              ) : (
                <Bookshelf
                  key={`${filter}:${subject}`}
                  books={shown}
                  progress={progress}
                  initialActive={shown.some((b) => b.id === resume?.id) ? resume?.id : undefined}
                  onOpen={open}
                  onRemoved={(id) => {
                    try {
                      localStorage.removeItem(scoped(`voxera:context:${id}`));
                    } catch {}
                    onBooksChanged();
                  }}
                  trailing={
                    <UploadBook
                      onAdded={(id) => {
                        onBooksChanged();
                        open(id);
                      }}
                    />
                  }
                />
              )
            ) : (
              !error && <ShelfSkeleton />
            )}
          </section>

          <p className="mt-14 text-center text-xs text-muted">
            All books are public-domain texts from Project Gutenberg and Telugu Wikisource.
          </p>
        </div>
      </main>
    </div>
  );
}

function FilterChip({
  active,
  count,
  lang,
  onClick,
  children,
}: {
  active: boolean;
  count: number;
  lang?: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition active:scale-[0.97] ${
        active
          ? "border-ink bg-ink text-bg"
          : "border-line bg-surface text-ink/80 hover:border-violet/60 hover:text-ink"
      }`}
    >
      <span lang={lang}>{children}</span>
      <span className={`text-xs ${active ? "text-bg/70" : "text-muted"}`}>{count}</span>
    </button>
  );
}

function ListeningStats({ streak, week, chapters }: { streak: number; week: number; chapters: number }) {
  if (streak === 0 && week === 0 && chapters === 0) return null;
  const items = [
    { icon: Flame, value: streak, label: "day streak", show: streak > 0 },
    { icon: Clock, value: week, label: week === 1 ? "minute this week" : "minutes this week", show: week > 0 },
    { icon: BookCheck, value: chapters, label: chapters === 1 ? "chapter finished" : "chapters finished", show: chapters > 0 },
  ].filter((item) => item.show);
  return (
    <ul aria-label="Your listening" className="mt-6 flex flex-wrap items-center justify-center gap-2 text-sm text-muted">
      {items.map(({ icon: Icon, value, label }) => (
        <li key={label} className="flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5">
          <Icon size={15} className="text-violet" />
          <span>
            <span className="font-medium tabular-nums text-ink">{value}</span> {label}
          </span>
        </li>
      ))}
    </ul>
  );
}

function ContinueHero({ book, done, onOpen }: { book: CatalogItem; done: number; onOpen: (id: string) => void }) {
  const chapter = Math.min(book.chapters, Math.max(1, Math.ceil((done / 100) * book.chapters)));
  return (
    <section className="mt-12 animate-[fade-up_420ms_ease-out] overflow-hidden rounded-[32px] border border-line bg-[image:var(--hero)] shadow-[0_30px_70px_-50px_rgb(var(--shade)/0.45)]">
      <div className="grid items-center gap-8 p-6 sm:grid-cols-[auto_1fr] sm:gap-14 sm:p-12">
        <div className="shelf-hero flex justify-center sm:block">
          <button
            type="button"
            onClick={() => onOpen(book.id)}
            aria-label={`Continue ${book.title}`}
            className="shelf-button relative block cursor-pointer px-4 pb-4"
            tabIndex={-1}
          >
            <ShelfVolume book={book} active={false} />
          </button>
        </div>
        <div className="min-w-0">
          <div className="text-[11px] uppercase tracking-[0.28em] text-violet">Continue reading</div>
          <h1 lang={book.lang} className="mt-3 font-serif text-3xl leading-tight text-ink sm:text-5xl">
            <button type="button" onClick={() => onOpen(book.id)} className="text-left transition-colors hover:text-violet">
              {book.title}
            </button>
          </h1>
          <p lang={book.lang} className="mt-2 text-sm text-muted sm:text-base">{book.author}</p>
          <div className="mt-7 max-w-md">
            <div className="flex items-baseline justify-between text-sm">
              <span className="text-ink">
                Chapter {chapter} <span className="text-muted">of {book.chapters}</span>
              </span>
              <span className="tabular-nums text-muted">{done}% read</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-[linear-gradient(90deg,var(--violet),var(--electric))]"
                style={{ width: `${Math.max(done, 2)}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpen(book.id)}
            className="mt-8 inline-flex items-center gap-3 rounded-full bg-violet py-3.5 pl-4 pr-7 text-base font-medium text-on-accent shadow-[0_14px_30px_-12px_color-mix(in_oklab,var(--violet)_70%,transparent)] transition hover:-translate-y-0.5 hover:bg-violet-strong active:translate-y-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet/30"
          >
            <span className="flex size-8 items-center justify-center rounded-full bg-white/20">
              <Play size={15} fill="currentColor" />
            </span>
            Continue
          </button>
          <p className="mt-4 text-sm text-muted">Voxera picks up right where you left off.</p>
        </div>
      </div>
    </section>
  );
}
