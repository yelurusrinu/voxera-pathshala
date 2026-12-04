import { recordTeachDone } from "@/lib/learn/records";
import { scoped } from "@/lib/profile";

export const unitId = (index: number) => String(index);

export const isMathsBook = (code: string) => /^.{2}(mh|gp)\d$/.test(code);

type Done = Record<string, string[]>;

export function addDone(raw: string | null, lesson: number, id: string): string | null {
  let done: Done = {};
  try {
    const parsed = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) done = parsed;
  } catch {}
  const list = Array.isArray(done[lesson]) ? done[lesson] : [];
  if (list.includes(id)) return null;
  return JSON.stringify({ ...done, [lesson]: [...list, id] });
}

export function markTeachDone(bookId: string, lesson: number, id: string): void {
  const key = scoped(`voxera:teach-done:${bookId}`);
  try {
    const next = addDone(localStorage.getItem(key), lesson, id);
    if (!next) return;
    localStorage.setItem(key, next);
    recordTeachDone(bookId, lesson, id);
  } catch {}
}
