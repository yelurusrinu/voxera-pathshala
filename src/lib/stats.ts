import { scoped } from "@/lib/profile";

const KEY = "voxera:stats";

export interface Stats {
  days: Record<string, number>;
  finished: Record<string, number>;
}

export function dayKey(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function loadStats(): Stats {
  try {
    const raw = localStorage.getItem(scoped(KEY));
    if (raw) {
      const s = JSON.parse(raw) as Partial<Stats>;
      return { days: s.days ?? {}, finished: s.finished ?? {} };
    }
  } catch {}
  return { days: {}, finished: {} };
}

function save(stats: Stats) {
  try {
    localStorage.setItem(scoped(KEY), JSON.stringify(stats));
  } catch {}
}

export function addListening(seconds: number, at = Date.now()) {
  const stats = loadStats();
  const key = dayKey(at);
  stats.days[key] = (stats.days[key] ?? 0) + seconds;
  save(stats);
}

export function markChapterFinished(bookId: string, chapters: number) {
  const stats = loadStats();
  stats.finished[bookId] = Math.max(stats.finished[bookId] ?? 0, chapters);
  save(stats);
}

export function streak(stats: Stats, now = Date.now()): number {
  let count = 0;
  let day = now;
  if (!stats.days[dayKey(day)]) day -= 86400000;
  while ((stats.days[dayKey(day)] ?? 0) >= 60) {
    count += 1;
    day -= 86400000;
  }
  return count;
}

export function minutesSince(stats: Stats, days: number, now = Date.now()): number {
  let total = 0;
  for (let i = 0; i < days; i++) total += stats.days[dayKey(now - i * 86400000)] ?? 0;
  return Math.round(total / 60);
}
