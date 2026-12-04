import type { Doubt } from "@/lib/learn/client";

const sameQuestion = (d: Doubt) => `${d.bookId}:${d.chapter}:${d.question.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()}`;

export function groupDoubts(list: Doubt[]): { doubt: Doubt; count: number }[] {
  const groups = new Map<string, { doubt: Doubt; count: number }>();
  for (const d of [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    const key = sameQuestion(d);
    const hit = groups.get(key);
    if (!hit) groups.set(key, { doubt: d, count: 1 });
    else {
      hit.count += 1;
      if (!hit.doubt.answer && d.answer) hit.doubt = { ...hit.doubt, answer: d.answer };
    }
  }
  return [...groups.values()];
}
