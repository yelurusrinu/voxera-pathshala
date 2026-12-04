"use client";

import { Check, ChevronDown, Languages, Search } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useDismiss } from "@/hooks/useDismiss";
import { ENGINES } from "@/lib/engine";
import { engineLanguages, engineSupports } from "@/lib/languageCatalog";
import { findLanguage } from "@/lib/languages";
import type { Provider } from "@/lib/voice/types";

export function LanguageMenu({
  value,
  onChange,
  engine,
  placement = "below",
  compact = false,
  variant = "popover",
}: {
  value: string;
  onChange: (value: string) => void;
  engine: Provider;
  placement?: "above" | "below";
  compact?: boolean;
  variant?: "popover" | "row";
}) {
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState({ left: 0, width: 336 });
  const [query, setQuery] = useState("");
  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
  }, []);
  const rootRef = useDismiss<HTMLDivElement>(open, close);
  const known = findLanguage(value);
  const label = known?.native ?? (value || "Any language");
  const supported = engineSupports(engine, value || null);
  const engineName = ENGINES.find((e) => e.value === engine)?.label ?? engine;

  const languages = useMemo(() => engineLanguages(engine), [engine]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return languages;
    return languages.filter(
      (l) => l.name.toLowerCase().includes(q) || l.native.toLowerCase().includes(q) || l.code.toLowerCase() === q,
    );
  }, [languages, query]);

  const openMenu = () => {
    const root = rootRef.current?.getBoundingClientRect();
    if (root) {
      const width = Math.min(336, window.innerWidth - 32);
      const left = Math.min(Math.max(16, root.right - width), window.innerWidth - 16 - width);
      setPanel({ left: left - root.left, width });
    }
    setOpen(true);
  };

  const choose = (next: string) => {
    onChange(next);
    close();
  };

  const warning = !supported && (
    <p className="mt-2 rounded-btn bg-warn-soft px-3 py-2 text-sm leading-snug text-warn">
      {value} is not available with the current voice. Pick another language, or change the voice in the reader&rsquo;s Settings.
    </p>
  );

  const picker = (
    <>
      <label className="flex min-h-11 items-center gap-2 rounded-btn border border-line bg-bg px-3 transition-colors focus-within:border-violet">
        <Search size={17} aria-hidden="true" className="text-muted" />
        <input
          autoFocus
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search languages"
          aria-label="Search languages"
          className="min-w-0 flex-1 bg-transparent py-2 text-base text-ink outline-none placeholder:text-muted"
        />
      </label>
      <div role="listbox" aria-label="Languages" className="mt-2 min-h-0 flex-1 overflow-y-auto overflow-x-hidden [scrollbar-width:thin]">
        {!query && (
          <Option selected={!value} onClick={() => choose("")}>
            <span>Any language</span>
            <span className="text-sm text-muted">Same as the language you speak</span>
          </Option>
        )}
        {shown.map((l) => (
          <Option key={l.name} selected={known?.value === l.name} onClick={() => choose(l.name)}>
            <span lang={scriptLang(l.native, l.code)}>{l.native}</span>
            {l.native !== l.name && <span className="text-sm text-muted">{l.name}</span>}
          </Option>
        ))}
        {shown.length === 0 && <p className="px-3 py-3 text-sm text-muted">No language matches “{query}”.</p>}
      </div>
    </>
  );

  if (variant === "row") {
    return (
      <div ref={rootRef}>
        <button
          type="button"
          onClick={() => (open ? close() : setOpen(true))}
          aria-expanded={open}
          aria-label={`Explain in: ${label}. ${open ? "Close the list" : "Change"}`}
          className={`flex min-h-12 w-full items-center gap-3 rounded-btn border bg-surface px-3.5 text-left transition-colors hover:border-violet/60 ${
            supported ? "border-line" : "border-warn-line"
          }`}
        >
          <Languages size={19} aria-hidden="true" className={`shrink-0 ${supported ? "text-violet-strong" : "text-warn"}`} />
          <span lang={scriptLang(label, known?.code)} className="min-w-0 flex-1 truncate text-base font-semibold text-ink">
            {label}
          </span>
          <span className="flex items-center gap-1 text-sm font-semibold text-violet-strong">
            {open ? "Done" : "Change"}
            <ChevronDown size={16} aria-hidden="true" className={`transition-transform ${open ? "rotate-180" : ""}`} />
          </span>
        </button>
        {warning}
        {open && <div className="mt-2 flex max-h-80 flex-col rounded-card bg-soft/70 p-2">{picker}</div>}
      </div>
    );
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => (open ? close() : openMenu())}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Explain in: ${label}. Change`}
        title={supported ? "Explain in" : `${engineName} cannot speak ${value}`}
        className={`flex min-h-11 items-center gap-2 rounded-full border bg-surface text-[0.95rem] font-semibold text-ink shadow-[0_1px_2px_rgb(var(--shade)/0.05)] transition-colors hover:border-violet/60 ${
          supported ? "border-line" : "border-warn-line"
        } ${compact ? "max-sm:gap-1 max-sm:px-3" : ""} px-4`}
      >
        <Languages size={18} aria-hidden="true" className={`shrink-0 ${supported ? "text-violet-strong" : "text-warn"}`} />
        <span lang={scriptLang(label, known?.code)} className={`max-w-[9rem] truncate ${compact ? "max-sm:hidden" : ""}`}>{label}</span>
        {compact && known && (
          <span className="text-sm font-semibold uppercase leading-none text-muted sm:hidden">{known.code}</span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Explain in"
          style={panel}
          className={`absolute z-50 flex max-h-[min(70dvh,34rem)] flex-col rounded-card border border-line/80 bg-surface p-3 shadow-pop animate-fade-in ${
            placement === "above" ? "bottom-full mb-2" : "top-full mt-2"
          }`}
        >
          <div className="px-1 pb-3">
            <div className="font-display text-lg font-semibold leading-tight text-ink">Explain in</div>
            <p className="mt-0.5 text-sm leading-snug text-muted">The language your teacher speaks to you.</p>
            {warning}
          </div>
          {picker}
        </div>
      )}
    </div>
  );
}

function Option({ children, selected, onClick }: { children: React.ReactNode; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onClick}
      className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-btn px-3 py-2 text-left text-base transition-colors ${
        selected ? "bg-violet-soft font-semibold text-violet-strong" : "text-ink hover:bg-soft"
      }`}
    >
      <span className="flex min-w-0 flex-col leading-tight">{children}</span>
      {selected && <Check size={18} aria-hidden="true" className="shrink-0" />}
    </button>
  );
}

const scriptLang = (text: string, code?: string) => (code && /[^\u0000-\u024f]/.test(text) ? code : undefined);
