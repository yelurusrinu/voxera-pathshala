export type ThemePref = "system" | "light" | "dark";

export const THEME_KEY = "voxera:theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

// Runs before first paint from layout.tsx; must resolve the preference exactly like applyTheme below.
export const THEME_SCRIPT = `(function(){var k="${THEME_KEY}",q=window.matchMedia("${DARK_QUERY}");function a(){var p;try{p=localStorage.getItem(k)}catch(e){}var d=p==="dark"||(p!=="light"&&q.matches);var r=document.documentElement;r.dataset.theme=d?"dark":"light";r.style.colorScheme=d?"dark":"light"}a();q.addEventListener("change",a)})()`;

const listeners = new Set<() => void>();

export function loadTheme(): ThemePref {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark" || saved === "system") return saved;
  } catch {}
  return "system";
}

export function applyTheme(pref: ThemePref) {
  const dark = pref === "dark" || (pref === "system" && window.matchMedia(DARK_QUERY).matches);
  const root = document.documentElement;
  root.dataset.theme = dark ? "dark" : "light";
  root.style.colorScheme = dark ? "dark" : "light";
}

export function saveTheme(pref: ThemePref) {
  try {
    localStorage.setItem(THEME_KEY, pref);
  } catch {}
  applyTheme(pref);
  listeners.forEach((notify) => notify());
}

export function subscribeTheme(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}
