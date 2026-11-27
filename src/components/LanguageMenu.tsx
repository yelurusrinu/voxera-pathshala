"use client";

import { Check, Languages, Search } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useDismiss } from "@/hooks/useDismiss";
import { ENGINES } from "@/lib/engine";
import { engineLanguages, engineSupports, ENGINE_LANGUAGE_NOTE } from "@/lib/languageCatalog";
import { findLanguage } from "@/lib/languages";
import type { Provider } from "@/lib/voice/types";

export function LanguageMenu({
  value,
  onChange,
  engine,
  placement = "below",
  compact = false,
}: {
  value: string;
  onChange: (value: string) => void;
  engine: Provider;
  placement?: "above" | "below";
  compact?: boolean;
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

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => (open ? close() : openMenu())}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Language: ${label}. Change language`}
        title={supported ? undefined : `${engineName} does not support ${value}`}
        className={`flex items-center gap-2 rounded-full border bg-surface py-2 text-sm text-ink transition hover:border-violet ${
          supported ? "border-line" : "border-warn-line"
        } ${compact ? "max-sm:gap-1 max-sm:px-2.5" : ""} px-3.5`}
      >
        <Languages size={16} className={`shrink-0 ${supported ? "text-violet" : "text-warn"}`} />
        <span className={`max-w-[8rem] truncate ${compact ? "max-sm:hidden" : ""}`}>{label}</span>
        {compact && known && (
          <span className="text-[11px] font-medium uppercase leading-none text-muted sm:hidden">{known.code}</span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Choose a language"
          style={panel}
          className={`absolute z-50 flex max-h-[min(70dvh,34rem)] flex-col rounded-2xl border border-line bg-surface p-2 shadow-pop ${
            placement === "above" ? "bottom-full mb-2" : "top-full mt-2"
          }`}
        >
          <div className="px-2 pb-2 pt-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium text-ink">{engineName}</span>
              <span className="text-xs text-muted">{languages.length} languages</span>
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-muted">{ENGINE_LANGUAGE_NOTE[engine]}</p>
            {!supported && (
              <p className="mt-1.5 rounded-lg bg-warn-soft px-2 py-1 text-[11px] text-warn">
                {value} isn&apos;t available on {engineName}. Pick another language or switch engine in Reading settings.
              </p>
            )}
          </div>
          <label className="mx-1 mb-2 flex items-center gap-2 rounded-full border border-line bg-soft px-3 focus-within:border-violet">
            <Search size={14} className="text-muted" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search languages"
              aria-label="Search languages"
              className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-ink outline-none placeholder:text-muted"
            />
          </label>
          <div role="listbox" aria-label="Languages" className="min-h-0 flex-1 overflow-y-auto">
            {!query && (
              <Option selected={!value} onClick={() => choose("")}>
                <span>Any language</span>
                <span className="text-xs text-muted">Follows the language you speak</span>
              </Option>
            )}
            {shown.map((l) => (
              <Option key={l.code} selected={known?.value === l.name} onClick={() => choose(l.name)}>
                <span>{l.native}</span>
                {l.native !== l.name && <span className="text-xs text-muted">{l.name}</span>}
              </Option>
            ))}
            {shown.length === 0 && <p className="px-3 py-3 text-xs text-muted">No language matches “{query}”.</p>}
          </div>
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
      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition hover:bg-soft ${
        selected ? "bg-violet/10 text-violet" : "text-ink"
      }`}
    >
      <span className="flex min-w-0 flex-col leading-tight">{children}</span>
      {selected && <Check size={14} className="shrink-0" />}
    </button>
  );
}
