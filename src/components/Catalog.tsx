"use client";

import { readText } from "@/lib/home/serverProgress";
import { Menu, Play, Search, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CatalogItem } from "@/lib/book/types";
import type { Bookmark } from "@/lib/context/manager";
import { Drawer, useMedia } from "@/components/Drawer";
import { HomeSidebar, SidebarDrawerContent, type SavedLine, type SidebarData } from "@/components/HomeSidebar";
import { LanguageMenu } from "@/components/LanguageMenu";
import { Logo, LogoMark } from "@/components/Logo";
import type { Provider } from "@/lib/voice/types";
import { Bookshelf, fetchBook, plainTitle, ShelfVolume, totalLessons, useReadProgress } from "@/components/Bookshelf";
import { Button, cx, EmptyState, IconButton, IndexTabs, SegmentedTabs } from "@/components/ui";
import { ThemeCycleButton } from "@/components/ThemeSwitch";
import { startImport, useNcertAdded } from "@/components/NcertLibrary";
import { SUBJECT_HI, findNcertBook } from "@/lib/ncert/catalog";
import { ncertShelf } from "@/lib/ncert/shelf";
import { loadStats, minutesSince, streak } from "@/lib/stats";
import { StudyDashboard } from "@/components/StudyDashboard";
import { useSession } from "@/lib/auth-client";
import { scoped } from "@/lib/profile";
import { JoinClassDialog } from "@/components/home/JoinClass";
import { MyClasses } from "@/components/home/MyClasses";
import { MyProgress } from "@/components/home/MyProgress";
import { Today } from "@/components/home/Today";
import type { OpenAt } from "@/lib/home/classes";

const NO_BOOKS: CatalogItem[] = [];
const LAST_BOOK_KEY = "voxera:last-book";
const RECENT_KEY = "voxera:recent-books";
const SIDEBAR_KEY = "voxera:sidebar";
const WIDE = "(min-width: 1024px)";
const GRADE_KEY = "voxera:shelf-class";
const MEDIUM_KEY = "voxera:shelf-medium";
const DEFAULT_GRADES = ["Class 6", "Class 7", "Class 8", "Class 9", "Class 10", "Class 11", "Class 12"];
const MEDIUMS = [
  { value: "English", label: "English", lang: "en" },
  { value: "Hindi", label: "हिन्दी", lang: "hi" },
];

const SUBJECT_ORDER = Object.keys(SUBJECT_HI);
const SUBJECT_RANK = new Map(SUBJECT_ORDER.map((name, i) => [name, i]));
const LANGUAGE_SUBJECTS = new Set(["English", "Hindi"]);

function loadSaved(key: string, allowed: string[], fallback: string): string {
  try {
    const saved = localStorage.getItem(key);
    return saved && allowed.includes(saved) ? saved : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

function readContext(id: string): { furthestRead?: number; position?: number; bookmarks?: Bookmark[] } | null {
  try {
    const raw = localStorage.getItem(scoped(`voxera:context:${id}`));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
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

function matches(book: CatalogItem, query: string): boolean {
  if (!query) return true;
  const subject = book.subject ?? "";
  const entry = book.ncert ? findNcertBook(book.ncert) : undefined;
  const haystack = `${plainTitle(book)} ${entry?.title ?? ""} ${subject} ${SUBJECT_HI[subject] ?? ""}`.toLocaleLowerCase();
  return query
    .toLocaleLowerCase()
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}

export function Catalog({
  books,
  error,
  language,
  engine,
  onLanguage,
  onOpen,
  onBooksChanged,
  link,
  onLinkUsed,
}: {
  books: CatalogItem[] | null;
  error: string | null;
  language: string;
  engine: Provider;
  onLanguage: (value: string) => void;
  onOpen: (id: string, chunk?: number, at?: OpenAt) => void;
  onBooksChanged: () => void;
  link?: ({ book: string } & OpenAt) | null;
  onLinkUsed?: () => void;
}) {
  const wide = useMedia(WIDE);
  const [collapsed, setCollapsedState] = useState(loadCollapsed);
  const [drawer, setDrawer] = useState(false);
  const closeDrawer = useCallback(() => setDrawer(false), []);
  const setCollapsed = (value: boolean) => {
    setCollapsedState(value);
    save(SIDEBAR_KEY, value ? "collapsed" : "open");
  };

  const { percent: progress, started, reached } = useReadProgress(books ?? NO_BOOKS);

  const resume = useMemo(() => {
    const list = (books ?? []).filter((b) => started.has(b.id));
    if (list.length === 0) return null;
    const last = lastBookId();
    return (
      list.find((b) => b.id === last) ??
      list.reduce((a, b) => ((progress.get(b.id) ?? 0) > (progress.get(a.id) ?? 0) ? b : a))
    );
  }, [books, progress, started]);

  const open = (id: string, chunk?: number, at?: OpenAt) => {
    try {
      localStorage.setItem(scoped(LAST_BOOK_KEY), id);
      localStorage.setItem(scoped(RECENT_KEY), JSON.stringify([id, ...readList(scoped(RECENT_KEY)).filter((x) => x !== id)].slice(0, 12)));
    } catch {}
    onOpen(id, chunk, at);
  };

  const listening = useMemo(() => {
    const stats = loadStats();
    return {
      streak: streak(stats),
      week: minutesSince(stats, 7),
      chapters: Object.values(stats.finished).reduce((sum, n) => sum + n, 0),
    };
  }, []);

  const loading = !books && !error;
  const shelf = useMemo(() => ncertShelf(books ?? []), [books]);
  const expectResume = useMemo(() => {
    const last = lastBookId();
    return !!last && (readContext(last)?.furthestRead ?? -1) >= 0;
  }, []);
  const student = useSession().data?.user as { name?: string; grade?: number | null; medium?: string; role?: string } | undefined;
  const teacher = student?.role === "teacher";
  const [savedGrade] = useState(() => loadSaved(GRADE_KEY, DEFAULT_GRADES, ""));
  const [pickedGrade, setGradeState] = useState("");
  const [savedMedium, setMediumState] = useState(() => loadSaved(MEDIUM_KEY, MEDIUMS.map((m) => m.value), ""));
  const accountGrade = student?.grade && student.grade >= 6 && student.grade <= 12 ? `Class ${student.grade}` : "";
  const accountMedium = MEDIUMS.find((m) => m.value === student?.medium)?.value ?? "";
  const grade = pickedGrade || accountGrade || savedGrade || "Class 10";
  const medium = savedMedium || accountMedium || "English";
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState("All");
  const setGrade = (value: string) => {
    setGradeState(value);
    setSubject("All");
    save(GRADE_KEY, value);
  };
  const setMedium = (value: string) => {
    setMediumState(value);
    save(MEDIUM_KEY, value);
  };

  const grades = useMemo(() => {
    const found = new Set(shelf.map((b) => b.grade).filter((g): g is string => !!g));
    const list = found.size ? [...found] : DEFAULT_GRADES;
    return list.sort((a, b) => gradeOrder(a) - gradeOrder(b));
  }, [shelf]);

  const q = query.trim();
  const [allClasses, setAllClasses] = useState(false);
  const everywhere = allClasses && !!q;
  const inClass = useMemo(
    () => shelf.filter((b) => (everywhere || b.grade === grade) && (b.language === medium || LANGUAGE_SUBJECTS.has(b.subject ?? ""))),
    [shelf, grade, medium, everywhere],
  );
  const subjects = useMemo(
    () =>
      inClass.length > 12
        ? [...new Set(inClass.map((b) => b.subject ?? "Other"))].sort((a, b) => (SUBJECT_RANK.get(a) ?? 99) - (SUBJECT_RANK.get(b) ?? 99))
        : [],
    [inClass],
  );
  const activeSubject = subjects.includes(subject) ? subject : "All";
  const groups = useMemo(() => {
    const shown = inClass.filter((b) => (activeSubject === "All" || (b.subject ?? "Other") === activeSubject) && matches(b, q));
    const bySubject = new Map<string, CatalogItem[]>();
    for (const b of shown) {
      const name = b.subject ?? "Other";
      bySubject.set(name, [...(bySubject.get(name) ?? []), b]);
    }
    return [...bySubject].sort(([a], [b]) => (SUBJECT_RANK.get(a) ?? 99) - (SUBJECT_RANK.get(b) ?? 99));
  }, [inClass, activeSubject, q]);

  const openWhenReady = useRef<{ id: string; at?: OpenAt } | null>(null);
  const openAt = (id: string, at?: OpenAt) => {
    const item = shelf.find((b) => b.id === id);
    if (item?.pending && item.ncert) {
      openWhenReady.current = { id, at };
      startImport(item.ncert);
    } else open(id, undefined, at);
  };
  const pick = (id: string) => openAt(id);
  useNcertAdded((id) => {
    onBooksChanged();
    const wait = openWhenReady.current;
    if (wait?.id === id) {
      openWhenReady.current = null;
      open(id, undefined, wait.at);
    }
  });
  useEffect(() => {
    if (!link || !books) return;
    onLinkUsed?.();
    queueMicrotask(() => openAt(link.book, { lesson: link.lesson, teach: link.teach }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link, books]);

  const [joinOpen, setJoinOpen] = useState(false);
  const [classRefresh, setClassRefresh] = useState(0);
  const closeJoin = useCallback(() => setJoinOpen(false), []);
  const [progressOpen, setProgressOpen] = useState(false);
  const closeProgress = useCallback(() => setProgressOpen(false), []);

  const sidebar: SidebarData = useMemo(() => {
    const list = books ? shelf : [];
    const byId = new Map(list.map((b) => [b.id, b]));
    const last = lastBookId();
    const order = [...(last ? [last] : []), ...readList(scoped(RECENT_KEY))];
    const touched = list
      .filter((b) => (progress.get(b.id) ?? 0) > 0)
      .sort((a, b) => (progress.get(b.id) ?? 0) - (progress.get(a.id) ?? 0));
    const recentIds = [...new Set([...order.filter((id) => byId.has(id)), ...touched.map((b) => b.id)])].slice(0, 5);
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
      recent: recentIds.map((id) => ({ book: byId.get(id)!, done: progress.get(id) ?? 0, started: started.has(id) })),
      saved,
      listening,
    };
  }, [books, shelf, progress, started, listening]);

  const sidebarProps = {
    ...sidebar,
    language,
    engine,
    onLanguage,
    onOpen: open,
    books: books ?? [],
    onJoinClass: teacher ? undefined : () => setJoinOpen(true),
  };

  const mediumName = MEDIUMS.find((m) => m.value === medium)?.label ?? medium;
  const shown = groups.flatMap(([, list]) => list);
  const studentName = student?.name?.trim().split(/\s+/)[0] || null;

  return (
    <div className="flex h-dvh">
      {wide && <HomeSidebar {...sidebarProps} collapsed={collapsed} onCollapse={setCollapsed} />}
      {!wide && (
        <Drawer open={drawer} onClose={closeDrawer} label="Menu">
          <SidebarDrawerContent {...sidebarProps} onClose={closeDrawer} />
        </Drawer>
      )}
      <JoinClassDialog open={joinOpen} onClose={closeJoin} onJoined={() => setClassRefresh((n) => n + 1)} />
      <main className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden">
        {!wide && (
          <header className="flex items-center justify-between gap-2 px-4 pb-1 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-8 sm:pt-4">
            <div className="flex min-w-0 items-center gap-1">
              <IconButton
                label="Open menu"
                icon={<Menu size={22} />}
                onClick={() => setDrawer(true)}
                aria-expanded={drawer}
                className="-ml-2"
              />
              <span className="flex items-center gap-2 sm:hidden">
                <LogoMark size={32} className="shrink-0" />
                <span className="font-display text-lg font-semibold text-ink">Voxera</span>
                <span className="sr-only">Pathshala</span>
              </span>
              <span className="max-sm:hidden">
                <Logo tagline={false} />
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm text-muted max-md:hidden">Explain in</span>
              <LanguageMenu value={language} onChange={onLanguage} engine={engine} compact />
              <ThemeCycleButton />
            </div>
          </header>
        )}

        <div className="mx-auto max-w-[1180px] px-4 pb-16 sm:px-8 lg:px-10">
          <div className={cx("flex flex-col gap-3 pt-2 sm:gap-5 lg:flex-row lg:items-end lg:justify-between lg:gap-10", wide ? "sm:pt-10" : "sm:pt-4")}>
            <div className="min-w-0">
              <h1 className="font-display text-[1.65rem] font-semibold leading-tight text-ink sm:text-4xl lg:text-[2.6rem]">
                Namaste{studentName ? <>, <span className="text-violet-strong">{studentName}</span></> : ""}
              </h1>
              <p className="mt-1 text-base text-muted max-sm:hidden sm:mt-2 sm:text-lg">
                {resume || expectResume ? "Your bookmark is waiting. A little every day adds up." : "Pick your class, then open a book. A little every day adds up."}
              </p>
            </div>
            {resume ? (
              <ContinueCard book={resume} done={progress.get(resume.id)} lesson={reached.get(resume.id)} onOpen={open} />
            ) : (
              loading && expectResume && <ContinueSkeleton />
            )}
          </div>

          {error && (
            <p role="alert" className="mt-6 rounded-card border border-danger-line bg-danger-soft px-4 py-3 text-base text-danger">
              {error}
            </p>
          )}

          {books && !teacher && <MyClasses books={books} refresh={classRefresh} onJoin={() => setJoinOpen(true)} />}

          {books && (
            <Today books={books} teacher={teacher} onOpenBook={open} onResumeTest={(row) => open(row.bookId, undefined, { resume: row })} onProgress={() => setProgressOpen(true)} />
          )}
          {progressOpen && books && <MyProgress books={books} onClose={closeProgress} onResume={(row) => open(row.bookId, undefined, { resume: row })} />}

          <section id="shelf" aria-labelledby="shelf-title" className="mt-8 scroll-mt-2 sm:mt-12">
            <h2 id="shelf-title" className="font-display text-xl font-semibold leading-tight text-ink sm:text-2xl">
              All NCERT books
            </h2>
            <p className="mb-3 mt-1 text-base text-muted sm:mb-4">Study on your own. Every NCERT book for every class, and you can download any of them.</p>
            <StickyTabs sticky={!wide}>
              <IndexTabs
                label="Your class"
                value={grade}
                onChange={setGrade}
                options={grades.map((name) => ({
                  value: name,
                  label: (
                    <>
                      <span className="text-[0.85rem] max-sm:sr-only">Class</span>
                      <span className="index-tab-num">{gradeOrder(name)}</span>
                    </>
                  ),
                }))}
                className="max-sm:justify-between max-sm:gap-0.5 max-sm:[&>.index-tab]:min-w-0 max-sm:[&>.index-tab]:flex-1 max-sm:[&>.index-tab]:px-0 dark:[&>.index-tab:not([aria-checked=true])]:bg-[#241f1a] dark:[&>.index-tab:not([aria-checked=true])]:border-[#3a3026] dark:[&>.index-tab:not([aria-checked=true])]:text-[#c9bba6]"
              />
              {subjects.length > 1 && <SubjectChips subjects={subjects} value={activeSubject} onChange={setSubject} hindi={medium === "Hindi"} />}
            </StickyTabs>

            <div className="mt-4 flex items-center gap-2 sm:mt-6 sm:gap-3">
              <div className="relative min-w-0 flex-1 sm:max-w-md">
                <label htmlFor="find-book" className="sr-only">
                  Find a book
                </label>
                <Search size={18} aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  id="find-book"
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setAllClasses(false);
                  }}
                  placeholder="Find a book"
                  autoComplete="off"
                  className="min-h-12 w-full rounded-btn border border-line bg-surface pl-10 pr-11 text-base text-ink shadow-[inset_0_1px_2px_rgb(var(--shade)/0.05)] transition-colors placeholder:text-muted focus:border-violet focus:outline-none focus:ring-3 focus:ring-violet/20 [&::-webkit-search-cancel-button]:hidden"
                />
                {query && (
                  <IconButton
                    label="Clear search"
                    icon={<X size={18} />}
                    size="sm"
                    onClick={() => {
                      setQuery("");
                      setAllClasses(false);
                    }}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2"
                  />
                )}
              </div>
              <SegmentedTabs
                label="Book language"
                value={medium}
                onChange={setMedium}
                options={MEDIUMS.map((m) => ({ value: m.value, label: m.label, lang: m.lang, title: `${m.value} medium books` }))}
                className="shrink-0 sm:ml-auto"
              />
            </div>

            {shown.length > 0 && (
              <p className="mt-6 text-sm text-muted sm:mt-8">
                <span className="font-semibold text-ink">{everywhere ? "All classes" : grade}</span> · {medium} medium ·{" "}
                {activeSubject !== "All" ? `${activeSubject} · ` : ""}
                {shown.length} {shown.length === 1 ? "book" : "books"}
                {q ? ` matching “${q}”` : ""}
              </p>
            )}

            <div className="mt-5 sm:mt-6">
              {loading ? (
                <ShelfSkeleton />
              ) : shown.length === 0 ? (
                <EmptyState
                  title={q ? `No ${everywhere ? "book" : grade + " book"} matches “${q}”` : `No ${mediumName} books for ${grade}`}
                  message={q ? "Check the spelling or try a subject name." : "Try the other book language."}
                  action={
                    q ? (
                      <div className="flex flex-wrap justify-center gap-2">
                        {!everywhere && <Button onClick={() => setAllClasses(true)}>Search all classes</Button>}
                        <Button variant="secondary" onClick={() => setQuery("")}>
                          Clear search
                        </Button>
                      </div>
                    ) : (
                      <Button variant="secondary" onClick={() => setMedium(medium === "English" ? "Hindi" : "English")}>
                        Show {medium === "English" ? "हिन्दी" : "English"} books
                      </Button>
                    )
                  }
                />
              ) : (
                <Bookshelf key={`${grade}:${medium}:${activeSubject}`} books={shown} progress={progress} started={started} onOpen={pick} loading={loading} />
              )}
            </div>
          </section>

          {books && <StudyDashboard books={books} onOpen={open} />}

          <p className="mx-auto mt-16 max-w-md text-center text-sm leading-relaxed text-muted">
            Textbooks © NCERT. Each book is downloaded from ncert.nic.in onto this device for your own study.
          </p>
        </div>
      </main>
    </div>
  );
}

function ShelfSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading books" className="grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-4 lg:grid-cols-6">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex flex-col gap-2">
          <span className="skeleton block aspect-[5/7] w-full rounded-[3px_6px_6px_3px]" />
          <span className="skeleton block h-3 w-3/4 rounded-full" />
        </div>
      ))}
    </div>
  );
}

function SubjectChips({ subjects, value, onChange, hindi }: { subjects: string[]; value: string; onChange: (name: string) => void; hindi: boolean }) {
  const row = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const check = () => setMore(el.scrollWidth > el.clientWidth + 1 && el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    const ro = new ResizeObserver(check);
    ro.observe(el);
    el.addEventListener("scroll", check, { passive: true });
    check();
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", check);
    };
  }, [subjects]);
  return (
    <div className="relative -mx-4 mt-4 sm:mx-0 sm:mt-5">
      <div
        ref={row}
        role="radiogroup"
        aria-label="Subject"
        className="no-scrollbar flex snap-x snap-proximity scroll-px-4 gap-2 overflow-x-auto px-4 pb-1 sm:px-0"
      >
        {["All", ...subjects].map((name) => {
          const on = name === value;
          return (
            <button
              key={name}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(name)}
              className={cx(
                "inline-flex min-h-11 shrink-0 snap-start items-center rounded-full border px-4 text-[0.95rem] font-semibold whitespace-nowrap transition-colors",
                on ? "border-ink bg-ink text-bg" : "border-line bg-surface text-muted hover:border-ink/40 hover:text-ink",
              )}
            >
              <span lang={hindi ? "hi" : undefined}>{hindi ? (name === "All" ? "सभी" : (SUBJECT_HI[name] ?? name)) : name}</span>
            </button>
          );
        })}
      </div>
      {more && <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-14 bg-gradient-to-l from-bg via-bg/80 to-transparent" />}
    </div>
  );
}

function StickyTabs({ sticky, children }: { sticky: boolean; children: React.ReactNode }) {
  const [stuck, setStuck] = useState(false);
  const sentinel = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!sticky || !el) return;
    const root = el.closest("main");
    const io = new IntersectionObserver(([entry]) => setStuck(!entry.isIntersecting), { root, threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [sticky]);
  return (
    <>
      <span ref={sentinel} aria-hidden className="block h-px" />
      <div
        className={cx(
          "-mx-4 px-4 sm:mx-0 sm:px-0",
          sticky && "sticky top-0 z-20 -mt-px border-b bg-bg pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] transition-shadow duration-200 sm:-mx-8 sm:px-8",
          sticky && (stuck ? "border-line shadow-[0_6px_12px_-10px_rgb(60_40_10/0.25)] dark:shadow-[0_6px_12px_-8px_rgb(0_0_0/0.6)]" : "border-transparent"),
        )}
      >
        {children}
      </div>
    </>
  );
}

function gradeOrder(grade: string): number {
  const n = Number(/\d+/.exec(grade)?.[0]);
  return Number.isNaN(n) ? 99 : n;
}

function useLessonReached(book: CatalogItem): number | null {
  const [reached, setReached] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    const position = readContext(book.id)?.position ?? 0;
    void fetchBook(book.id).then((full) => {
      if (cancelled || !full?.chapters?.length) return;
      const at = full.chapters.findIndex((c) => position >= c.firstChunk && position <= c.lastChunk);
      setReached((at < 0 ? full.chapters.length - 1 : at) + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [book.id]);
  return reached;
}

const CONTINUE_SHELL =
  "bookmark-ribbon relative flex min-h-[76px] items-center gap-3 overflow-hidden rounded-card bg-surface py-2.5 pl-3 pr-2.5 shadow-card ring-1 ring-line/70 before:left-auto before:right-5 before:z-10 max-sm:before:hidden sm:min-h-[104px] sm:max-w-xl sm:gap-4 sm:py-3.5 sm:pl-4 sm:pr-4 lg:w-[460px] lg:shrink-0";

function ContinueSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your bookmark" className={CONTINUE_SHELL}>
      <span className="skeleton block aspect-[5/7] w-10 shrink-0 rounded-[3px_6px_6px_3px] sm:w-14" />
      <span className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="skeleton block h-3 w-1/3 rounded-full max-sm:hidden" />
        <span className="skeleton block h-4 w-2/3 rounded-full" />
        <span className="skeleton block h-1.5 w-full rounded-full" />
      </span>
      <span className="skeleton block h-11 w-24 shrink-0 rounded-btn" />
    </div>
  );
}

function ContinueCard({ book, done, lesson: serverLesson, onOpen }: { book: CatalogItem; done?: number; lesson?: number; onOpen: (id: string) => void }) {
  const total = totalLessons(book);
  const title = plainTitle(book);
  const localLesson = useLessonReached(book);
  const lesson = serverLesson ?? localLesson;
  const reached = lesson && total ? Math.min(lesson, total) : null;
  return (
    <section aria-label="Continue reading" className={CONTINUE_SHELL}>
      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-violet-soft/70 to-transparent" />
      <button type="button" onClick={() => onOpen(book.id)} tabIndex={-1} aria-label={`Continue ${title}`} className="relative w-10 shrink-0 sm:w-14">
        <ShelfVolume book={book} eager className="rounded-[3px_6px_6px_3px] [&_.line-clamp-4]:text-[0.55rem] [&_.line-clamp-4]:leading-tight shadow-[inset_3px_0_0_rgb(0_0_0/0.12),0_6px_14px_-6px_rgb(var(--shade)/0.5)]" />
      </button>
      <div className="relative min-w-0 flex-1">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-violet-strong max-sm:hidden">Continue reading</p>
        <p lang={book.lang} className="font-display truncate text-base font-semibold leading-snug text-ink sm:mt-0.5 sm:text-lg">
          {title}
        </p>
        {reached === null || done === undefined ? (
          <span aria-hidden className="skeleton my-1 block h-3.5 w-2/3 rounded-full" />
        ) : (
          <p className="truncate text-sm text-muted">
            Lesson {reached} of {total} · {readText(done)}
          </p>
        )}
        <div
          role="progressbar"
          aria-label={`${title}: ${readText(done ?? 0)}`}
          aria-valuenow={done ?? 0}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-soft"
        >
          <div className="h-full rounded-full bg-violet" style={{ width: `${Math.max(done ?? 0, done ? 3 : 0)}%` }} />
        </div>
      </div>
      <Button icon={<Play size={16} aria-hidden className="max-sm:hidden" />} onClick={() => onOpen(book.id)} aria-label={`Continue ${title}`} className="relative max-sm:px-3.5">
        Continue
      </Button>
    </section>
  );
}
