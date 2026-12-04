import { useCallback, useEffect, useReducer, useSyncExternalStore } from "react";
import * as api from "@/lib/learn/client";
import { scoped } from "@/lib/profile";

export const NOTE_TYPES = ["important", "formula", "doubt", "exam", "note"] as const;
export type NoteType = (typeof NOTE_TYPES)[number];

export const NOTE_LABEL: Record<NoteType, string> = {
  important: "Important",
  formula: "Formula",
  doubt: "Doubt",
  exam: "Exam point",
  note: "Note",
};

export const MAX_NOTES = 2000;
export const MAX_TEXT = 4000;
export const MAX_QUOTE = 1000;

export interface MyNote {
  id: string;
  bookId: string;
  lesson: number;
  page?: number;
  quote?: string;
  text: string;
  type: NoteType;
  createdAt: number;
  updatedAt: number;
}

export type NoteInput = Pick<MyNote, "bookId" | "lesson" | "text"> & Partial<Pick<MyNote, "id" | "page" | "quote" | "type" | "createdAt">>;

const EMPTY: MyNote[] = [];
const RETRY_MS = 4000;

interface Slot {
  list: MyNote[];
  loaded: boolean;
  loading: boolean;
}

const slots = new Map<string, Slot>();
const listeners = new Set<() => void>();
const errorListeners = new Set<(message: string) => void>();
const pending = new Map<string, Promise<unknown>>();
const serverId = new Map<string, string>();
const deleting = new Set<string>();

const keyOf = (bookId: string) => scoped(`voxera:${bookId}`);
const slotOf = (bookId: string): Slot => {
  const key = keyOf(bookId);
  let slot = slots.get(key);
  if (!slot) slots.set(key, (slot = { list: EMPTY, loaded: false, loading: false }));
  return slot;
};

const sorted = (list: MyNote[]) => [...list].sort((a, b) => b.createdAt - a.createdAt);

export function parseNote(n: api.PersonalNote): MyNote {
  return {
    id: n.id,
    bookId: n.bookId,
    lesson: n.lesson,
    ...(n.page !== null && n.page !== undefined ? { page: n.page } : {}),
    ...(n.quote ? { quote: n.quote } : {}),
    text: n.text,
    type: n.type,
    createdAt: Date.parse(n.createdAt) || 0,
    updatedAt: Date.parse(n.updatedAt) || 0,
  };
}

const retryable = (e: unknown) => !(e instanceof api.ApiError) || e.status >= 500;

async function withRetry<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (!retryable(e)) throw e;
    await new Promise((r) => setTimeout(r, RETRY_MS));
    return run();
  }
}

function emit() {
  for (const fn of listeners) fn();
}

function fail(message: string) {
  for (const fn of errorListeners) fn(message);
}

function setList(bookId: string, list: MyNote[]) {
  slotOf(bookId).list = list;
  emit();
}

function enqueue(id: string, task: () => Promise<void>) {
  const prev = pending.get(id) ?? Promise.resolve();
  const next = prev.then(task, task).finally(() => {
    if (pending.get(id) === next) pending.delete(id);
  });
  pending.set(id, next);
}

function adopt(bookId: string, mine: string, row: MyNote) {
  if (row.id === mine) return;
  serverId.set(mine, row.id);
  setList(bookId, slotOf(bookId).list.map((n) => (n.id === mine ? { ...n, id: row.id } : n)));
}

function load(bookId: string) {
  const slot = slotOf(bookId);
  if (slot.loaded || slot.loading || typeof window === "undefined") return;
  slot.loading = true;
  withRetry(() => api.listNotes(bookId))
    .then((rows) => {
      const fresh = rows.map(parseNote).filter((n) => !deleting.has(n.id));
      const ids = new Set(fresh.map((n) => n.id));
      const local = slot.list.filter((n) => pending.has(n.id) && !ids.has(n.id));
      slot.loaded = true;
      setList(bookId, sorted([...fresh, ...local]));
    })
    .catch(() => {
      slot.loaded = false;
      fail("Could not load your notes. They will show up when you are back online.");
    })
    .finally(() => {
      slot.loading = false;
    });
}

export function listNotes(bookId: string): MyNote[] {
  load(bookId);
  return slotOf(bookId).list;
}

export function allNotes(): MyNote[] {
  const prefix = scoped("voxera:");
  const out: MyNote[] = [];
  for (const [k, slot] of slots) if (k.startsWith(prefix) && (prefix !== "voxera:" || !k.startsWith("voxera:u:"))) out.push(...slot.list);
  return sorted(out);
}

let allLoaded = false;

function loadAll() {
  if (allLoaded || typeof window === "undefined") return;
  allLoaded = true;
  withRetry(() => api.listNotes())
    .then((rows) => {
      const byBook = new Map<string, MyNote[]>();
      for (const n of rows.map(parseNote)) if (!deleting.has(n.id)) byBook.set(n.bookId, [...(byBook.get(n.bookId) ?? []), n]);
      for (const [bookId, fresh] of byBook) {
        const slot = slotOf(bookId);
        if (slot.loaded) continue;
        const ids = new Set(fresh.map((n) => n.id));
        slot.loaded = true;
        slot.list = sorted([...fresh, ...slot.list.filter((n) => pending.has(n.id) && !ids.has(n.id))]);
      }
      emit();
    })
    .catch(() => {
      allLoaded = false;
    });
}

export function saveNote(input: NoteInput, now = Date.now()): MyNote | null {
  const text = input.text.trim().slice(0, MAX_TEXT);
  const quote = input.quote?.trim().slice(0, MAX_QUOTE) || undefined;
  if (!text && !quote) return null;
  const before = slotOf(input.bookId).list;
  const old = input.id ? before.find((n) => n.id === input.id) : undefined;
  if (!old && before.length >= MAX_NOTES) return null;
  const note: MyNote = {
    id: old?.id ?? input.id ?? crypto.randomUUID(),
    bookId: input.bookId,
    lesson: input.lesson,
    ...(input.page !== undefined ? { page: input.page } : {}),
    ...(quote ? { quote } : {}),
    text,
    type: input.type ?? old?.type ?? "note",
    createdAt: old?.createdAt ?? input.createdAt ?? now,
    updatedAt: now,
  };
  deleting.delete(note.id);
  setList(input.bookId, sorted([note, ...before.filter((n) => n.id !== note.id)]));
  const rollback = () => {
    setList(input.bookId, sorted(old ? slotOf(input.bookId).list.map((n) => (n.id === note.id ? old : n)) : slotOf(input.bookId).list.filter((n) => n.id !== note.id)));
    fail("Could not save your note. Please try again.");
  };
  enqueue(note.id, async () => {
    try {
      if (old) {
        const sid = serverId.get(note.id) ?? note.id;
        await withRetry(() => api.updateNote(sid, { lesson: note.lesson, page: note.page ?? null, quote: note.quote ?? null, text: note.text, type: note.type }));
      } else {
        const row = await withRetry(() => api.createNote({ id: note.id, bookId: note.bookId, lesson: note.lesson, page: note.page ?? null, quote: note.quote ?? null, text: note.text, type: note.type }));
        adopt(input.bookId, note.id, parseNote(row));
      }
    } catch {
      rollback();
    }
  });
  return note;
}

export function deleteNote(bookId: string, id: string): MyNote | null {
  const before = slotOf(bookId).list;
  const gone = before.find((n) => n.id === id);
  if (!gone) return null;
  deleting.add(id);
  setList(bookId, before.filter((n) => n.id !== id));
  enqueue(id, async () => {
    try {
      const sid = serverId.get(id) ?? id;
      await withRetry(() => api.deleteNote(sid));
    } catch (e) {
      if (e instanceof api.ApiError && e.status === 404) return;
      deleting.delete(id);
      setList(bookId, sorted([gone, ...slotOf(bookId).list.filter((n) => n.id !== id)]));
      fail("Could not delete your note. Please try again.");
    }
  });
  return gone;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function onNoteError(fn: (message: string) => void) {
  errorListeners.add(fn);
  return () => {
    errorListeners.delete(fn);
  };
}

export function useNotes(bookId: string): MyNote[] {
  const snapshot = useCallback(() => listNotes(bookId), [bookId]);
  return useSyncExternalStore(subscribe, snapshot, () => EMPTY);
}

export function useAllNotes(): MyNote[] {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    loadAll();
    return subscribe(bump);
  }, []);
  return allNotes();
}

export function resetNotesCache() {
  allLoaded = false;
  slots.clear();
  serverId.clear();
  deleting.clear();
  emit();
}

export function searchNotes(list: MyNote[], query: string): MyNote[] {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  return list.filter((n) => `${n.text} ${n.quote ?? ""} ${NOTE_LABEL[n.type]}`.toLowerCase().includes(q));
}
