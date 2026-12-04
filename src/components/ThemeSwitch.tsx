"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { barButton, barButtonIcon, SegmentedTabs } from "@/components/ui";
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
    <SegmentedTabs
      label="Theme"
      tone="accent"
      fullWidth
      size={compact ? "sm" : "md"}
      value={pref}
      onChange={setPref}
      className={compact ? "mt-3" : "mt-2"}
      options={OPTIONS.map(({ value, label, icon: Icon }) => ({
        value,
        label,
        icon: <Icon size={compact ? 15 : 17} aria-hidden="true" />,
      }))}
    />
  );
}

function subscribeLook(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

function useLook(): "light" | "dark" {
  return useSyncExternalStore(
    subscribeLook,
    () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light"),
    () => "light",
  );
}

export function ThemeCycleButton() {
  const look = useLook();
  const setPref = useTheme()[1];
  const next = look === "dark" ? "light" : "dark";
  const Icon = look === "dark" ? Moon : Sun;
  const label = look === "dark" ? "Dark" : "Light";
  return (
    <button
      type="button"
      onClick={() => setPref(next)}
      aria-label={`Colours: ${label}. Switch to ${next === "dark" ? "Dark" : "Light"}`}
      title={`Switch to ${next === "dark" ? "Dark" : "Light"} colours`}
      className={barButton}
    >
      <Icon size={18} aria-hidden="true" className={barButtonIcon} />
      <span aria-hidden="true" className="max-sm:hidden">{label}</span>
    </button>
  );
}
