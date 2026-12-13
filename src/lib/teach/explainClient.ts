import type { Board } from "@/lib/board/types";
import type { TeachPlan } from "./types";

export interface Explained {
  answer: string;
  board?: Board;
  fallback?: boolean;
}

export async function askExplain(input: { bookId: string; chapter: number; question: string; context?: string; language?: string }): Promise<Explained | { error: string }> {
  try {
    const res = await fetch("/api/teach/explain", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
    const data = (await res.json().catch(() => null)) as (Explained & { error?: string }) | null;
    if (!res.ok || !data?.answer) return { error: data?.error || "The explanation could not be loaded. Please try again." };
    return data;
  } catch {
    return { error: "No connection. Please try again." };
  }
}

const plans = new Map<string, Promise<TeachPlan | null>>();

export function cachedPlan(code: string, lesson: number): Promise<TeachPlan | null> {
  const key = `${code}/${lesson}`;
  let p = plans.get(key);
  if (!p) {
    p = fetch(`/api/teach/${encodeURIComponent(code)}/${lesson}?cached=1`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { plan?: TeachPlan } | null) => d?.plan ?? null)
      .catch(() => null);
    plans.set(key, p);
    void p.then((plan) => {
      if (!plan) setTimeout(() => plans.delete(key), 60_000);
    });
  }
  return p;
}
