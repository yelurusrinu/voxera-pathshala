import { HttpError } from "./httpError";
import { parseBookId } from "./learnRules";

export const NOTE_LIMITS = { perBook: 2000, perUser: 20_000, text: 4000, quote: 1000, lessonMax: 999, pageMax: 100_000, writesPerMinute: 120 };
export const NOTE_TYPES = ["important", "formula", "doubt", "exam", "note"] as const;
export type NoteType = (typeof NOTE_TYPES)[number];

export interface NoteFields {
  lesson: number;
  page: number | null;
  quote: string | null;
  text: string;
  type: NoteType;
}

export interface NoteInput extends NoteFields {
  id: string | null;
  bookId: string;
}

const bad = (message: string) => new HttpError(400, "bad_request", message);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const whole = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;

function asObject(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw bad("Send the note as a JSON object.");
  return body as Record<string, unknown>;
}

const stripControls = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();

function text(v: unknown, max: number, what: string): string {
  if (v === null || v === undefined) return "";
  if (typeof v !== "string") throw bad(`The ${what} must be text.`);
  const s = stripControls(v);
  if (s.length > max) throw bad(`Keep the ${what} under ${max} characters.`);
  return s;
}

function fields(b: Record<string, unknown>, base?: NoteFields): NoteFields {
  const has = (k: string) => base === undefined || k in b;
  const out: NoteFields = base ? { ...base } : { lesson: 0, page: null, quote: null, text: "", type: "note" };
  if (has("lesson")) {
    if (!whole(b.lesson, NOTE_LIMITS.lessonMax)) throw bad("Say which lesson.");
    out.lesson = b.lesson;
  }
  if (has("page")) {
    if (b.page !== null && b.page !== undefined && !whole(b.page, NOTE_LIMITS.pageMax)) throw bad("The page must be a whole number.");
    out.page = (b.page as number | null | undefined) ?? null;
  }
  if (has("quote")) out.quote = text(b.quote, NOTE_LIMITS.quote, "quote") || null;
  if (has("text")) out.text = text(b.text, NOTE_LIMITS.text, "note");
  if (has("type")) {
    const t = b.type ?? "note";
    if (!NOTE_TYPES.includes(t as NoteType)) throw bad("That kind of note is not recognised.");
    out.type = t as NoteType;
  }
  if (!out.text && !out.quote) throw bad("The note is empty.");
  return out;
}

export function parseNoteInput(body: unknown): NoteInput {
  const b = asObject(body);
  return { id: isUuid(b.id) ? b.id.toLowerCase() : null, bookId: parseBookId(b.bookId), ...fields(b) };
}

export function mergeNotePatch(body: unknown, current: NoteFields): NoteFields {
  return fields(asObject(body), current);
}

export interface LegacyNote extends NoteFields {
  bookId: string;
  createdAt: Date;
  updatedAt: Date;
}

const LEGACY_PREFIX = "voxera:mynotes:";

function legacyTime(v: unknown, now: number): Date {
  const t = typeof v === "number" ? v : typeof v === "string" ? Date.parse(v) : NaN;
  return new Date(Number.isFinite(t) && t > 0 && t <= now ? t : now);
}

export function legacyNotes(key: string, value: string, now = Date.now()): LegacyNote[] {
  if (!key.startsWith(LEGACY_PREFIX)) return [];
  let bookId: string;
  let raw: unknown;
  try {
    bookId = parseBookId(key.slice(LEGACY_PREFIX.length));
    raw = JSON.parse(value);
  } catch {
    return [];
  }
  const list = Array.isArray(raw) ? raw : Array.isArray((raw as { notes?: unknown })?.notes) ? (raw as { notes: unknown[] }).notes : [];
  const out: LegacyNote[] = [];
  for (const n of list.slice(0, NOTE_LIMITS.perBook)) {
    if (!n || typeof n !== "object") continue;
    const o = n as Record<string, unknown>;
    const lesson = Number(o.lesson);
    if (!whole(lesson, NOTE_LIMITS.lessonMax)) continue;
    const page = Number(o.page);
    const body = typeof o.text === "string" ? stripControls(o.text).slice(0, NOTE_LIMITS.text) : "";
    const quote = typeof o.quote === "string" ? stripControls(o.quote).slice(0, NOTE_LIMITS.quote) || null : null;
    if (!body && !quote) continue;
    const createdAt = legacyTime(o.createdAt, now);
    out.push({
      bookId,
      lesson,
      page: o.page !== null && o.page !== undefined && whole(page, NOTE_LIMITS.pageMax) ? page : null,
      quote,
      text: body,
      type: NOTE_TYPES.includes(o.type as NoteType) ? (o.type as NoteType) : "note",
      createdAt,
      updatedAt: new Date(Math.max(createdAt.getTime(), legacyTime(o.updatedAt, now).getTime())),
    });
  }
  return out;
}
