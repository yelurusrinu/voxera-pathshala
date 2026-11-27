"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { loadTheme, saveTheme, subscribeTheme, type ThemePref } from "@/lib/theme";

function useTheme(): [ThemePref, (pref: ThemePref) => void] {
  const pref = useSyncExternalStore(subscribeTheme, loadTheme, () => "system" as const);
  return [pref, saveTheme];
}

const OPTIONS: { value: ThemePref; label: string; icon: typeof Sun }[] = [
  { value: "system", label: "System", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];

export function ThemeSegmented({ compact = false }: { compact?: boolean }) {
  const [pref, setPref] = useTheme();
  return (
    <div role="radiogroup" aria-label="Theme" className={`grid grid-cols-3 gap-1 rounded-xl bg-soft p-1 ${compact ? "mt-3" : "mt-2"}`}>
      {OPTIONS.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={pref === value}
          onClick={() => setPref(value)}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${compact ? "text-xs" : "text-sm"} ${
            pref === value ? "bg-surface text-violet shadow-raise" : "text-ink/70 hover:text-ink"
          }`}
        >
          <Icon size={14} />
          {label}
        </button>
      ))}
    </div>
  );
}

export function ThemeCycleButton() {
  const [pref, setPref] = useTheme();
  const index = OPTIONS.findIndex((o) => o.value === pref);
  const current = OPTIONS[index] ?? OPTIONS[0];
  const next = OPTIONS[(index + 1) % OPTIONS.length];
  const Icon = current.icon;
  return (
    <button
      type="button"
      onClick={() => setPref(next.value)}
      aria-label={`Theme: ${current.label}. Switch to ${next.label}`}
      title={`Theme: ${current.label} · click for ${next.label}`}
      className="flex size-10 items-center justify-center rounded-full border border-line bg-surface text-ink transition hover:border-violet hover:text-violet active:scale-95"
    >
      <Icon size={17} />
    </button>
  );
}
