import { randomBytes } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export interface UploadEntry {
  id: string;
  title: string;
  author: string;
  language: string;
  lang?: string;
  addedAt: string;
  source: "upload";
  kind?: "story" | "textbook";
  ncert?: string;
  subject?: string;
  grade?: string;
  complete?: boolean;
  chapterFiles?: number[];
  owner?: string;
}

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_ID = 60;

export const uploadsDir = () => path.join(process.cwd(), "data", "uploads");

export function isUploadId(id: unknown): id is string {
  return typeof id === "string" && id.length <= MAX_ID && ID.test(id);
}

export function slugify(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return slug || "book";
}

export function newUploadId(title: string, taken: (id: string) => boolean = () => false): string {
  for (;;) {
    const id = `${slugify(title)}-${randomBytes(3).toString("hex")}`;
    if (!taken(id)) return id;
  }
}

export function uploadFile(id: string, dir = uploadsDir()): string {
  if (!isUploadId(id)) throw new Error("Invalid upload id.");
  return path.join(dir, `${id}.txt`);
}

const indexFile = (dir: string) => path.join(dir, "index.json");

let cached: { dir: string; mtime: number; entries: UploadEntry[] } | null = null;

function valid(e: unknown): e is UploadEntry {
  const r = e as UploadEntry;
  return (
    !!r &&
    isUploadId(r.id) &&
    typeof r.title === "string" &&
    typeof r.author === "string" &&
    typeof r.language === "string" &&
    (r.owner === undefined || typeof r.owner === "string")
  );
}

// NCERT books are shared; anything else is private to its owner, and ownerless uploads are visible to nobody.
export function canSee(entry: UploadEntry, viewer: string | null): boolean {
  if (entry.ncert && !entry.owner) return true;
  return !!viewer && entry.owner === viewer;
}

export function readUploads(dir = uploadsDir()): UploadEntry[] {
  let mtime: number;
  try {
    mtime = statSync(indexFile(dir)).mtimeMs;
  } catch {
    return [];
  }
  if (cached && cached.dir === dir && cached.mtime === mtime) return cached.entries;
  let entries: UploadEntry[] = [];
  try {
    const raw = JSON.parse(readFileSync(indexFile(dir), "utf8")) as unknown;
    entries = Array.isArray(raw) ? raw.filter(valid) : [];
  } catch {
    entries = [];
  }
  cached = { dir, mtime, entries };
  return entries;
}

let queue: Promise<unknown> = Promise.resolve();

function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => {});
  return run;
}

async function writeIndex(dir: string, entries: UploadEntry[]) {
  const tmp = `${indexFile(dir)}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, JSON.stringify(entries, null, 2) + "\n");
  await rename(tmp, indexFile(dir));
  cached = null;
}

export function addUpload(entry: UploadEntry, text: string, dir = uploadsDir()): Promise<UploadEntry> {
  return serial(async () => {
    const file = uploadFile(entry.id, dir);
    await mkdir(dir, { recursive: true });
    await writeFile(file, text);
    try {
      await writeIndex(dir, [...readUploads(dir).filter((e) => e.id !== entry.id), entry]);
    } catch (err) {
      await rm(file, { force: true });
      throw err;
    }
    return entry;
  });
}

export function removeUpload(id: string, dir = uploadsDir()): Promise<boolean> {
  return serial(async () => {
    if (!isUploadId(id)) return false;
    const entries = readUploads(dir);
    if (!entries.some((e) => e.id === id)) return false;
    await writeIndex(dir, entries.filter((e) => e.id !== id));
    await rm(uploadFile(id, dir), { force: true });
    return true;
  });
}
