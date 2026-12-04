import type { ProgressRecord } from "@/lib/learn/client";

export interface ServerFacts {
  finished: Map<string, number>;
  reached: Map<string, number>;
  started: Set<string>;
  records: Map<string, ProgressRecord[]>;
}

export function serverFacts(progress: ProgressRecord[]): ServerFacts {
  const facts: ServerFacts = { finished: new Map(), reached: new Map(), started: new Set(), records: new Map() };
  for (const p of progress) {
    if (p.furthest > 0 || p.finished) facts.started.add(p.bookId);
    facts.records.set(p.bookId, [...(facts.records.get(p.bookId) ?? []), p]);
    if (p.finished) facts.finished.set(p.bookId, (facts.finished.get(p.bookId) ?? 0) + 1);
    facts.reached.set(p.bookId, Math.max(facts.reached.get(p.bookId) ?? 0, p.chapter));
  }
  return facts;
}

export const percentOf = (finished: number, total: number) => (total ? Math.round((Math.min(finished, total) / total) * 100) : 0);

export function partialPercent(records: ProgressRecord[], passages: Map<number, number>, total: number): number {
  if (!total) return 0;
  const sum = records.reduce((n, r) => {
    const count = passages.get(r.chapter);
    return n + (r.finished ? 1 : count ? Math.min(1, r.furthest / count) : 0);
  }, 0);
  return Math.round((Math.min(sum, total) / total) * 1000) / 10;
}

export const readText = (percent: number) => (percent > 0 && percent < 1 ? "Just started" : `${Math.round(percent)}% read`);

let pending: { at: number; run: Promise<unknown> } | null = null;

export function shared<T>(load: () => Promise<T>, ttl = 3000): Promise<T> {
  if (pending && Date.now() - pending.at < ttl) return pending.run as Promise<T>;
  const run = load();
  pending = { at: Date.now(), run };
  return run;
}
