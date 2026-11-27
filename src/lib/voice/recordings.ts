export interface RecordedPiece {
  offset: number;
  text: string;
}

export interface Recording {
  key: string;
  pcm: Int16Array;
  rate: number;
  pieces: RecordedPiece[];
  duration: number;
  savedAt: number;
}

export interface RecordingIdentity {
  bookId: string;
  engine: string;
  voice: string;
  language: string;
  chunk: number;
}

const DB = "voxera";
const STORE = "recordings";
const MAX_RECORDINGS = 400;

export function recordingKey(id: RecordingIdentity): string {
  return [id.bookId, id.engine, id.voice, id.language.toLowerCase(), id.chunk].join("|");
}

export function joinAudio(chunks: { pcm: Int16Array; rate: number }[]): { pcm: Int16Array; rate: number } | null {
  if (chunks.length === 0) return null;
  const rate = chunks[0].rate;
  if (chunks.some((c) => c.rate !== rate)) return null;
  const pcm = new Int16Array(chunks.reduce((n, c) => n + c.pcm.length, 0));
  let at = 0;
  for (const c of chunks) {
    pcm.set(c.pcm, at);
    at += c.pcm.length;
  }
  return { pcm, rate };
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "key" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  try {
    const db = await open();
    return await new Promise<T | null>((resolve) => {
      const req = run(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function loadRecording(key: string): Promise<Recording | null> {
  return withStore<Recording>("readonly", (s) => s.get(key) as IDBRequest<Recording>);
}

export async function saveRecording(recording: Recording): Promise<void> {
  await withStore("readwrite", (s) => s.put(recording));
  const keys = await withStore<IDBValidKey[]>("readonly", (s) => s.getAllKeys());
  if (keys && keys.length > MAX_RECORDINGS) {
    const all = await withStore<Recording[]>("readonly", (s) => s.getAll() as IDBRequest<Recording[]>);
    const oldest = (all ?? []).sort((a, b) => a.savedAt - b.savedAt).slice(0, keys.length - MAX_RECORDINGS);
    for (const r of oldest) await withStore("readwrite", (s) => s.delete(r.key));
  }
}

export async function countRecordings(): Promise<number> {
  return (await withStore<number>("readonly", (s) => s.count())) ?? 0;
}

export async function clearRecordings(): Promise<void> {
  await withStore("readwrite", (s) => s.clear());
}
