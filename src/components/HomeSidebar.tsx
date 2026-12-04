"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  BookOpen,
  Bookmark,
  ChartNoAxesColumn,
  HardDriveDownload,
  Library,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings2,
  Users,
  X,
} from "lucide-react";
import type { CatalogItem } from "@/lib/book/types";
import { coverUrl, plainTitle } from "@/components/Bookshelf";
import { AccountLink, LogOutButton } from "@/components/AccountRow";
import { Drawer } from "@/components/Drawer";
import { LanguageMenu } from "@/components/LanguageMenu";
import { Logo, LogoMark } from "@/components/Logo";
import { NcertLibraryDialog, downloadedBooks, useImportBusy } from "@/components/NcertLibrary";
import { ThemeSegmented } from "@/components/ThemeSwitch";
import { IconButton, Spinner, cx } from "@/components/ui";
import type { Provider } from "@/lib/voice/types";

export interface SavedLine {
  bookId: string;
  bookTitle: string;
  lang?: string;
  chunk: number;
  text: string;
  at: number;
}

export interface SidebarData {
  filters?: { value: string; label: string; count: number; lang?: string }[];
  filter?: string;
  recent: { book: CatalogItem; done: number }[];
  saved: SavedLine[];
  listening?: { streak: number; week: number; chapters: number };
}

type Props = SidebarData & {
  language: string;
  engine: Provider;
  onLanguage: (value: string) => void;
  onFilter?: (value: string) => void;
  onOpen: (id: string, chunk?: number) => void;
  books: CatalogItem[];
  onJoinClass?: () => void;
};

type LibraryView = "get" | "mine";

type NavProps = Props & { onSettings: () => void; onLibrary: (view: LibraryView) => void; onNavigate?: () => void };

const SAVED_SHOWN = 3;

function goTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function useLibrary(props: Props) {
  const [view, setView] = useState<LibraryView | null>(null);
  const dialog = view && (
    <NcertLibraryDialog
      key={view}
      view={view}
      books={props.books}
      onClose={() => setView(null)}
      onOpen={(id) => {
        setView(null);
        props.onOpen(id);
      }}
    />
  );
  return [setView, dialog] as const;
}

export function HomeSidebar({
  collapsed,
  onCollapse,
  ...props
}: Props & { collapsed: boolean; onCollapse: (collapsed: boolean) => void }) {
  const [settings, setSettings] = useState(false);
  const [openLibrary, library] = useLibrary(props);
  const busy = useImportBusy();
  const sheet = (
    <Drawer open={settings} onClose={() => setSettings(false)} label="Settings" title="Settings" side="right">
      <SettingsBody {...props} />
    </Drawer>
  );

  if (collapsed) {
    const reveal = (id: string) => {
      onCollapse(false);
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" }));
    };
    const rail = [
      { label: "My books", icon: Library, run: () => goTo("shelf"), current: true },
      { label: "Downloaded", icon: HardDriveDownload, run: () => openLibrary("mine") },
      { label: "Continue", icon: BookOpen, run: () => reveal("sb-continue") },
      { label: "Saved", icon: Bookmark, run: () => reveal("sb-saved") },
      { label: "Progress", icon: ChartNoAxesColumn, run: () => goTo("my-progress") },
    ];
    return (
      <aside aria-label="Menu" className="flex h-full w-[84px] shrink-0 flex-col items-center border-r border-line/70 bg-surface/70 py-4">
        <LogoMark size={36} />
        <IconButton label="Show menu" icon={<PanelLeftOpen size={20} />} onClick={() => onCollapse(false)} className="mt-3" />
        <nav aria-label="Menu" className="mt-4 flex flex-col items-center gap-1">
          {rail.map(({ label, icon: Icon, run, current }) => (
            <button
              key={label}
              type="button"
              onClick={run}
              aria-current={current ? "page" : undefined}
              className={cx(
                "flex w-[72px] flex-col items-center gap-1 rounded-btn py-2.5 transition-colors",
                current ? "bg-violet-soft text-violet-strong" : "text-muted hover:bg-soft hover:text-ink",
              )}
            >
              <Icon size={20} aria-hidden="true" />
              <span className={cx("text-xs leading-none", current ? "font-semibold" : "font-medium")}>{label}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => openLibrary("get")}
            aria-haspopup="dialog"
            className="mt-2 flex w-[72px] flex-col items-center gap-1 rounded-btn py-2.5 text-violet-strong transition-colors hover:bg-violet-soft/60"
          >
            {busy ? <Spinner size={20} /> : <Plus size={20} aria-hidden="true" />}
            <span className="text-xs font-semibold leading-none">Get books</span>
          </button>
        </nav>
        <div className="mt-auto flex flex-col items-center gap-1">
          {props.onJoinClass && (
            <button
              type="button"
              onClick={props.onJoinClass}
              aria-haspopup="dialog"
              className="flex w-[72px] flex-col items-center gap-1 rounded-btn py-2.5 text-muted transition-colors hover:bg-soft hover:text-ink"
            >
              <Users size={20} aria-hidden="true" />
              <span className="text-xs font-medium leading-none">Join class</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSettings(true)}
            aria-haspopup="dialog"
            className="flex w-[72px] flex-col items-center gap-1 rounded-btn py-2.5 text-muted transition-colors hover:bg-soft hover:text-ink"
          >
            <Settings2 size={20} aria-hidden="true" />
            <span className="text-xs font-medium leading-none">Settings</span>
          </button>
          <AccountLink rail />
          <LogOutButton rail />
        </div>
        {sheet}
        {library}
      </aside>
    );
  }

  return (
    <aside aria-label="Menu" className="flex h-full w-[272px] shrink-0 flex-col border-r border-line/70 bg-surface/70">
      <div className="flex items-center justify-between gap-1 pb-1 pl-5 pr-2 pt-5">
        <Logo tagline={false} size={30} />
        <IconButton label="Hide menu" icon={<PanelLeftClose size={20} />} onClick={() => onCollapse(true)} />
      </div>
      <SidebarNav {...props} onSettings={() => setSettings(true)} onLibrary={openLibrary} />
      {sheet}
      {library}
    </aside>
  );
}

export function SidebarDrawerContent({ onClose, ...props }: Props & { onClose: () => void }) {
  const [view, setView] = useState<"menu" | "settings">("menu");
  const [library, setLibrary] = useState<LibraryView | null>(null);
  const [leaving, setLeaving] = useState(false);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  useEffect(() => {
    if (!leaving) return;
    const layer = anchorRef.current?.closest<HTMLElement>("[role='dialog']")?.parentElement;
    if (!layer) return;
    layer.style.transition = "opacity 180ms ease-out";
    layer.style.opacity = "0";
    layer.inert = true;
    return () => {
      layer.style.transition = "";
      layer.style.opacity = "";
      layer.inert = false;
    };
  }, [leaving]);

  // Catalog unmounts this with the drawer, so the dialog stays mounted here while the drawer fades out and goes inert.
  const openLibrary = (next: LibraryView) => {
    setLeaving(true);
    timerRef.current = window.setTimeout(() => setLibrary(next), 180);
  };
  const libraryDialog =
    library &&
    createPortal(
      <NcertLibraryDialog
        key={library}
        view={library}
        books={props.books}
        onClose={onClose}
        onOpen={(id) => {
          onClose();
          props.onOpen(id);
        }}
      />,
      document.body,
    );

  if (view === "settings") {
    return (
      <>
        <div className="flex min-h-16 shrink-0 items-center gap-2 border-b border-line/80 px-2 py-3">
          <IconButton autoFocus label="Back to menu" icon={<ArrowLeft size={20} />} onClick={() => setView("menu")} />
          <h2 className="font-display min-w-0 flex-1 truncate text-xl font-semibold text-ink">Settings</h2>
          <IconButton label="Close menu" icon={<X size={20} />} onClick={onClose} />
        </div>
        <SettingsBody {...props} />
      </>
    );
  }

  return (
    <>
      <div className="flex items-center justify-between gap-1 pb-1 pl-5 pr-2 pt-4">
        <Logo tagline={false} size={30} />
        <IconButton label="Close menu" icon={<X size={20} />} onClick={onClose} />
      </div>
      <SidebarNav
        {...props}
        onSettings={() => setView("settings")}
        onLibrary={openLibrary}
        onNavigate={onClose}
        onOpen={(id, chunk) => {
          onClose();
          props.onOpen(id, chunk);
        }}
      />
      <span ref={anchorRef} hidden />
      {libraryDialog}
    </>
  );
}

function SidebarNav({ recent, saved, onFilter, onOpen, books, onSettings, onLibrary, onNavigate, onJoinClass }: NavProps) {
  const [allSaved, setAllSaved] = useState(false);
  const busy = useImportBusy();
  const savedShown = allSaved ? saved : saved.slice(0, SAVED_SHOWN);
  const onDevice = useMemo(() => downloadedBooks(books).length, [books]);
  const jump = (id: string) => {
    onNavigate?.();
    requestAnimationFrame(() => goTo(id));
  };

  return (
    <>
      <nav aria-label="Menu" className="min-h-0 flex-1 overflow-y-auto px-3 pb-6 [scrollbar-width:thin]">
        <ul className="mt-3 flex flex-col gap-0.5">
          <li>
            <NavRow
              icon={Library}
              label="My books"
              current
              onClick={() => {
                onFilter?.("all");
                jump("shelf");
              }}
            />
          </li>
          <li>
            <NavRow
              icon={HardDriveDownload}
              label="Downloaded"
              count={onDevice}
              countLabel={onDevice === 1 ? "1 book on this device" : `${onDevice} books on this device`}
              onClick={() => onLibrary("mine")}
              dialog
            />
          </li>
          <li>
            <NavRow icon={ChartNoAxesColumn} label="My progress" onClick={() => jump("my-progress")} />
          </li>
        </ul>
        <button
          type="button"
          onClick={() => onLibrary("get")}
          aria-haspopup="dialog"
          className="mt-1 flex min-h-11 w-full items-center gap-3 rounded-btn px-3 text-left text-[0.95rem] font-semibold text-violet-strong transition-colors hover:bg-violet-soft/60"
        >
          {busy ? <Spinner size={19} /> : <Plus size={19} aria-hidden="true" className="shrink-0" />}
          {busy ? "Downloading books…" : "Get NCERT books"}
        </button>

        <Section id="sb-continue" title="Continue reading">
          {recent.length === 0 ? (
            <Empty>Books you open will show here.</Empty>
          ) : (
            <ul className="flex flex-col gap-0.5">
              {recent.map(({ book, done }) => (
                <li key={book.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(book.id)}
                    className="group flex w-full items-center gap-3 rounded-btn px-3 py-2 text-left transition-colors hover:bg-soft"
                  >
                    <Thumb book={book} />
                    <span className="min-w-0 flex-1">
                      <span lang={book.lang} className="line-clamp-2 text-[0.95rem] font-semibold leading-snug text-ink">
                        {plainTitle(book)}
                      </span>
                      <span className="mt-1 flex items-center gap-2 text-sm text-muted">
                        {done > 0 && (
                          <span
                            role="progressbar"
                            aria-label={`${plainTitle(book)}: ${done}% read`}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={done}
                            className="block h-1 w-12 shrink-0 overflow-hidden rounded-full bg-line/70"
                          >
                            <span className="block h-full rounded-full bg-violet" style={{ width: `${Math.max(done, 4)}%` }} />
                          </span>
                        )}
                        <span className="truncate tabular-nums">
                          {done > 0 ? `${done}% read` : "Not started yet"}
                          {book.grade ? ` · ${book.grade}` : ""}
                        </span>
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section id="sb-saved" title="Saved lines" count={saved.length || undefined}>
          {saved.length === 0 ? (
            <Empty>While reading, tap a line and choose Save line.</Empty>
          ) : (
            <>
              <ul className="flex flex-col gap-0.5">
                {savedShown.map((line) => (
                  <li key={`${line.bookId}:${line.chunk}:${line.at}`}>
                    <button
                      type="button"
                      onClick={() => onOpen(line.bookId, line.chunk)}
                      className="w-full rounded-btn px-3 py-2 text-left transition-colors hover:bg-soft"
                    >
                      <span lang={line.lang} className="block border-l-2 border-violet/50 pl-2.5">
                        <span className="line-clamp-2 text-[0.95rem] leading-snug text-ink">{line.text}</span>
                        <span className="mt-0.5 block truncate text-sm text-muted">{line.bookTitle}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {saved.length > SAVED_SHOWN && (
                <button
                  type="button"
                  onClick={() => setAllSaved((v) => !v)}
                  aria-expanded={allSaved}
                  className="mt-0.5 min-h-11 w-full rounded-btn px-3 text-left text-sm font-semibold text-violet-strong transition-colors hover:bg-soft"
                >
                  {allSaved ? "Show fewer" : `Show all ${saved.length}`}
                </button>
              )}
            </>
          )}
        </Section>
      </nav>

      <div className="shrink-0 border-t border-line/70 p-2">
        <AccountLink />
        {onJoinClass && (
          <button
            type="button"
            onClick={() => {
              onNavigate?.();
              onJoinClass();
            }}
            aria-haspopup="dialog"
            className="flex min-h-11 w-full items-center gap-3 rounded-btn px-3 text-left text-[0.95rem] font-medium text-muted transition-colors hover:bg-soft hover:text-ink"
          >
            <Users size={19} aria-hidden="true" className="shrink-0" />
            Join a class
          </button>
        )}
        <button
          type="button"
          onClick={onSettings}
          aria-haspopup="dialog"
          className="flex min-h-11 w-full items-center gap-3 rounded-btn px-3 text-left text-[0.95rem] font-medium text-muted transition-colors hover:bg-soft hover:text-ink"
        >
          <Settings2 size={19} aria-hidden="true" className="shrink-0" />
          Settings
        </button>
        <LogOutButton />
      </div>
    </>
  );
}

function SettingsBody({ language, engine, onLanguage }: Props) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-8 [scrollbar-width:thin]">
      <SettingsGroup title="Explain in" hint="The language your teacher speaks to you.">
        <LanguageMenu value={language} onChange={onLanguage} engine={engine} variant="row" />
      </SettingsGroup>
      <SettingsGroup title="Colours" hint="Light for daytime, dark for night reading.">
        <ThemeSegmented />
      </SettingsGroup>
    </div>
  );
}

function SettingsGroup({ title, hint, children }: { title?: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-line/70 py-5 last:border-b-0">
      {title && <h3 className="font-display text-lg font-semibold leading-tight text-ink">{title}</h3>}
      {hint && <p className="mt-0.5 text-sm text-muted">{hint}</p>}
      <div className={cx(title && "mt-3")}>{children}</div>
    </section>
  );
}

function NavRow({
  icon: Icon,
  label,
  count,
  countLabel,
  current = false,
  dialog = false,
  onClick,
}: {
  icon: typeof Library;
  label: string;
  count?: number;
  countLabel?: string;
  current?: boolean;
  dialog?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={current ? "page" : undefined}
      aria-haspopup={dialog ? "dialog" : undefined}
      className={cx(
        "group flex min-h-11 w-full items-center gap-3 rounded-btn px-3 text-left text-[0.95rem] transition-colors",
        current ? "bg-violet-soft font-semibold text-ink" : "font-medium text-ink hover:bg-soft",
      )}
    >
      <Icon
        size={19}
        aria-hidden="true"
        className={cx("shrink-0 transition-colors", current ? "text-violet-strong" : "text-muted group-hover:text-violet-strong")}
      />
      <span className="flex-1">{label}</span>
      {count !== undefined && (
        <span title={countLabel} className="rounded-full bg-soft px-2 py-0.5 text-xs font-semibold tabular-nums text-muted">
          <span aria-hidden="true">{count}</span>
          <span className="sr-only">{countLabel}</span>
        </span>
      )}
    </button>
  );
}

function Thumb({ book }: { book: CatalogItem }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="flex h-[38px] w-7 shrink-0 items-center justify-center transition-transform group-hover:-translate-y-0.5">
      {book.ncert && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={coverUrl(book.ncert)}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setFailed(true)}
          className="max-h-full max-w-full rounded-[4px] object-contain shadow-[0_1px_2px_rgb(var(--shade)/0.25),0_4px_8px_-4px_rgb(var(--shade)/0.45)]"
        />
      ) : (
        <span aria-hidden="true" className="block h-full w-full rounded-[4px]" style={{ background: book.color }} />
      )}
    </span>
  );
}

function Section({ id, title, count, children }: { id: string; title: string; count?: number; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="mt-7 scroll-mt-3">
      <h2 id={`${id}-title`} className="font-display mb-2 flex items-baseline gap-2 px-3 text-base font-semibold text-ink">
        {title}
        {count !== undefined && <span className="font-sans text-sm font-medium tabular-nums text-muted">{count}</span>}
      </h2>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-3 text-sm leading-relaxed text-muted">{children}</p>;
}
