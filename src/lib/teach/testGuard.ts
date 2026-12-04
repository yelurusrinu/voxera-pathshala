export const TEST_HINT_ANSWER =
  "This question is part of your test, so I can't give the answer. Think about the main idea of this lesson, write down what you know, and try one step at a time.";

interface StoredItem {
  q?: unknown;
  a?: unknown;
  answer?: unknown;
  options?: unknown;
  correct?: unknown;
}

export function correctTexts(items: unknown): string[] {
  if (!Array.isArray(items)) return [];
  const out = new Set<string>();
  for (const raw of items as StoredItem[]) {
    if (!raw || typeof raw !== "object") continue;
    const options = Array.isArray(raw.options) ? raw.options.filter((o): o is string => typeof o === "string") : [];
    for (const v of [raw.answer, raw.a]) {
      if (typeof v === "string" && v.trim()) out.add(v.trim());
      if (typeof v === "number" && options[v]) out.add(options[v]);
    }
    if (typeof raw.correct === "number" && options[raw.correct]) out.add(options[raw.correct]);
  }
  return [...out];
}

const norm = (s: string) => ` ${s.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

export function leaksAnswer(text: string, items: unknown): boolean {
  const said = norm(text);
  return correctTexts(items).some((answer) => {
    const want = norm(answer);
    return /^\s(?:\p{N}+|\p{L}{2,}.*)\s$/u.test(want) && said.includes(want);
  });
}

export type AttemptLookup = (userId: string, bookId: string, chapter: number) => Promise<unknown[] | null>;

export const activeTestItems: AttemptLookup = async (userId, bookId, chapter) => {
  const { query } = await import("@/lib/server/db");
  const rows = await query<{ items: unknown }>(
    `select items from test_attempts
      where user_id = $1 and book_id = $2 and status = 'in_progress' and (chapter = $3 or chapter is null)
      order by started_at desc limit 1`,
    [userId, bookId, chapter],
  );
  return rows[0] ? (Array.isArray(rows[0].items) ? rows[0].items : []) : null;
};
