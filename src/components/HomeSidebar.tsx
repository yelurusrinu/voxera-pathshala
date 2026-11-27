"use client";

import {
  BookCheck,
  BookOpen,
  Bookmark,
  Clock,
  Flame,
  Library,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  X,
} from "lucide-react";
import type { CatalogItem } from "@/lib/book/types";
import { LanguageMenu } from "@/components/LanguageMenu";
import { Logo, LogoMark } from "@/components/Logo";
import { ThemeSegmented } from "@/components/ThemeSwitch";
import { UploadBook } from "@/components/UploadBook";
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
  filters: { value: string; label: string; count: number; lang?: string }[];
  filter: string;
  recent: { book: CatalogItem; done: number }[];
  saved: SavedLine[];
  listening: { streak: number; week: number; chapters: number };
}

type Props = SidebarData & {
  language: string;
  engine: Provider;
  onLanguage: (value: string) => void;
  onFilter: (value: string) => void;
  onOpen: (id: string, chunk?: number) => void;
  onAdded: (id: string) => void;
  footer?: React.ReactNode;
};

const SECTIONS = [
  { id: "sb-library", label: "Library", icon: Library },
  { id: "sb-continue", label: "Continue reading", icon: BookOpen },
  { id: "sb-saved", label: "Saved lines", icon: Bookmark },
  { id: "sb-stats", label: "Listening stats", icon: Flame },
  { id: "sb-settings", label: "Settings", icon: Settings2 },
];

export function HomeSidebar({
  collapsed,
  onCollapse,
  ...props
}: Props & { collapsed: boolean; onCollapse: (collapsed: boolean) => void }) {
  if (collapsed) {
    return (
      <aside
        aria-label="Sidebar"
        className="flex h-full w-[68px] shrink-0 flex-col items-center gap-1 border-r border-line bg-surface py-4"
      >
        <LogoMark size={34} className="mb-3" />
        <RailButton label="Expand sidebar" onClick={() => onCollapse(false)}>
          <PanelLeftOpen size={18} />
        </RailButton>
        <div className="my-2 h-px w-8 bg-line" />
        {SECTIONS.map(({ id, label, icon: Icon }) => (
          <RailButton
            key={id}
            label={label}
            onClick={() => {
              onCollapse(false);
              requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" }));
            }}
          >
            <Icon size={18} />
          </RailButton>
        ))}
      </aside>
    );
  }
  return (
    <aside aria-label="Sidebar" className="flex h-full w-[248px] shrink-0 flex-col border-r border-line bg-surface">
      <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-5">
        <Logo tagline={false} />
        <button
          type="button"
          onClick={() => onCollapse(true)}
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
          className="rounded-full p-2 text-muted transition hover:bg-soft hover:text-ink active:scale-95"
        >
          <PanelLeftClose size={17} />
        </button>
      </div>
      <SidebarBody {...props} />
    </aside>
  );
}

export function SidebarDrawerContent({ onClose, ...props }: Props & { onClose: () => void }) {
  return (
    <>
      <div className="flex items-center justify-between gap-2 px-4 pb-2 pt-4">
        <Logo tagline={false} />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close menu"
          className="rounded-full p-2 text-muted transition hover:bg-soft hover:text-ink"
        >
          <X size={18} />
        </button>
      </div>
      <SidebarBody
        {...props}
        onFilter={(value) => {
          props.onFilter(value);
          onClose();
        }}
      />
    </>
  );
}

function SidebarBody({
  filters,
  filter,
  recent,
  saved,
  listening,
  language,
  engine,
  onLanguage,
  onFilter,
  onOpen,
  onAdded,
  footer,
}: Props) {
  return (
    <>
      <nav aria-label="Library navigation" className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 [scrollbar-width:thin]">
        <Section id="sb-library" title="Library">
          <ul className="flex flex-col gap-0.5">
            {filters.map((f) => (
              <li key={f.value}>
                <button
                  type="button"
                  aria-pressed={filter === f.value}
                  onClick={() => {
                    onFilter(f.value);
                    document.getElementById("shelf")?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition ${
                    filter === f.value ? "bg-violet/10 text-violet" : "text-ink hover:bg-soft"
                  }`}
                >
                  <Library size={15} className={filter === f.value ? "text-violet" : "text-muted"} />
                  <span lang={f.lang} className="min-w-0 flex-1 truncate">
                    {f.label}
                  </span>
                  <span className="text-xs text-muted">{f.count}</span>
                </button>
              </li>
            ))}
          </ul>
          <UploadBook variant="button" onAdded={onAdded} className="mt-2 w-full justify-center" />
        </Section>

        <Section id="sb-continue" title="Continue reading">
          {recent.length === 0 ? (
            <Empty>Books you open will appear here.</Empty>
          ) : (
            <ul className="flex flex-col gap-0.5">
              {recent.map(({ book, done }) => (
                <li key={book.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(book.id)}
                    className="group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition hover:bg-soft"
                  >
                    <span
                      aria-hidden
                      className="h-9 w-6 shrink-0 rounded-[2px_4px_4px_2px] shadow-raise"
                      style={{ background: `linear-gradient(160deg, color-mix(in oklab, ${book.color} 80%, white), ${book.color})` }}
                    />
                    <span className="min-w-0 flex-1">
                      <span lang={book.lang} className="block truncate text-sm text-ink group-hover:text-violet">
                        {book.title}
                      </span>
                      <span className="mt-1.5 flex items-center gap-2">
                        <span className="h-1 flex-1 overflow-hidden rounded-full bg-line">
                          <span className="block h-full rounded-full bg-violet" style={{ width: `${Math.max(done, 3)}%` }} />
                        </span>
                        <span className="text-[10px] text-muted">{done}%</span>
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section id="sb-saved" title={saved.length ? `Saved lines · ${saved.length}` : "Saved lines"}>
          {saved.length === 0 ? (
            <Empty>Tap a paragraph and choose Save, or say “remember this line”.</Empty>
          ) : (
            <ul className="flex flex-col gap-0.5">
              {saved.slice(0, 8).map((line) => (
                <li key={`${line.bookId}:${line.chunk}:${line.at}`}>
                  <button
                    type="button"
                    onClick={() => onOpen(line.bookId, line.chunk)}
                    className="w-full rounded-xl px-3 py-2 text-left transition hover:bg-soft"
                  >
                    <p lang={line.lang} className="line-clamp-2 font-serif text-[13px] leading-snug text-ink/85">
                      &ldquo;{line.text}&rdquo;
                    </p>
                    <p lang={line.lang} className="mt-0.5 truncate text-[11px] text-cite-ink">
                      {line.bookTitle}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section id="sb-stats" title="Your listening">
          <ul className="flex flex-col gap-1.5 px-3 text-sm text-muted">
            <Stat icon={Flame} value={listening.streak} label="day streak" />
            <Stat icon={Clock} value={listening.week} label={listening.week === 1 ? "minute this week" : "minutes this week"} />
            <Stat
              icon={BookCheck}
              value={listening.chapters}
              label={listening.chapters === 1 ? "chapter finished" : "chapters finished"}
            />
          </ul>
        </Section>
      </nav>

      <div id="sb-settings" className="border-t border-line px-4 pb-4 pt-3">
        <div className="mb-2 text-[10px] font-medium uppercase tracking-[0.18em] text-muted">Settings</div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted">Explain in</span>
          <LanguageMenu value={language} onChange={onLanguage} engine={engine} placement="above" />
        </div>
        <ThemeSegmented compact />
        <div data-slot="profiles" className="empty:hidden mt-3">
          {footer}
        </div>
      </div>
    </>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-label={title} className="mt-5 scroll-mt-2">
      <h2 className="mb-1.5 px-3 text-[10px] font-medium uppercase tracking-[0.18em] text-muted">{title}</h2>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-3 text-xs leading-relaxed text-muted">{children}</p>;
}

function Stat({ icon: Icon, value, label }: { icon: typeof Flame; value: number; label: string }) {
  return (
    <li className="flex items-center gap-2.5">
      <Icon size={14} className="text-violet" />
      <span>
        <span className="font-medium text-ink">{value}</span> {label}
      </span>
    </li>
  );
}

function RailButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex size-10 items-center justify-center rounded-xl text-ink/75 transition hover:bg-soft hover:text-violet active:scale-95"
    >
      {children}
    </button>
  );
}
