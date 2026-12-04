import { loadBook } from "@/lib/book/store";

const TTL = 10 * 60_000;
const known = new Map<string, { max: number; at: number }>();

export async function bookChapters(bookId: string, viewer: string): Promise<number | null> {
  const key = `${bookId}@${viewer}`;
  const hit = known.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.max;
  const loaded = await loadBook(bookId, viewer).catch(() => null);
  if (!loaded) return null;
  const files = loaded.book.ncert?.chapterFiles;
  const max = files?.length ? Math.max(...files) : loaded.book.chapters.length;
  if (known.size > 5000) known.clear();
  known.set(key, { max, at: Date.now() });
  return max;
}
