import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import https from "node:https";
import path from "node:path";
import tls from "node:tls";
import { ISRG_ROOT_YE } from "./ca";

export type FetchResult = { kind: "ok"; data: Buffer } | { kind: "missing" } | { kind: "refused" };

// On 2 Dec 2026 ncert.nic.in began answering every PDF URL with its HTML home page (HTTP 200) after
// ~100 requests in a minute. One request at a time, 3 s apart, stays well under that.
const GAP_MS = 3000;
const BASE = "https://ncert.nic.in/textbook/pdf/";

export const ncertCacheDir = () => path.join(process.cwd(), "data", "ncert");

const isPdf = (data: Buffer) => data.subarray(0, 5).toString("latin1") === "%PDF-";
const isJpeg = (data: Buffer) => data.length > 3 && data[0] === 0xff && data[1] === 0xd8;
const isPng = (data: Buffer) => data.subarray(0, 4).toString("hex") === "89504e47";
const isImage = (data: Buffer) => isJpeg(data) || isPng(data);
export const imageType = (data: Buffer) => (isPng(data) ? "image/png" : "image/jpeg");

export const chapterFile = (code: string, n: number) => `${code}${String(n).padStart(2, "0")}.pdf`;
export const coverFile = (code: string) => `${code}cc.jpg`;

let queue: Promise<unknown> = Promise.resolve();
let lastRequest = 0;

function paced<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const wait = lastRequest + GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    try {
      return await task();
    } finally {
      lastRequest = Date.now();
    }
  });
  queue = run.catch(() => {});
  return run;
}

const agent = new https.Agent({ ca: [...tls.rootCertificates, ISRG_ROOT_YE.trim()], keepAlive: true, maxSockets: 1 });

function get(url: string, signal: AbortSignal): Promise<{ status: number; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { agent, signal, headers: { "User-Agent": "VoxeraPathshala/0.1 (textbook reader)" } }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (d: Buffer) => parts.push(d));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(parts) }));
      res.on("error", reject);
    });
    req.on("error", reject);
  });
}

export function readCached(name: string): Promise<Buffer | null> {
  return readFile(path.join(ncertCacheDir(), name)).catch(() => null);
}

export async function fetchNcert(name: string, signal?: AbortSignal): Promise<FetchResult> {
  const valid = name.endsWith(".pdf") ? isPdf : isImage;
  const cached = await readCached(name);
  if (cached && valid(cached)) return { kind: "ok", data: cached };

  return paced(async () => {
    signal?.throwIfAborted();
    const timeout = AbortSignal.timeout(90_000);
    const res = await get(BASE + name, signal ? AbortSignal.any([signal, timeout]) : timeout);
    if (res.status === 404) return { kind: "missing" };
    const data = res.body;
    if (res.status < 200 || res.status >= 300 || !valid(data)) return { kind: "refused" };
    const file = path.join(ncertCacheDir(), name);
    await mkdir(ncertCacheDir(), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await writeFile(tmp, data);
    await rename(tmp, file);
    return { kind: "ok", data };
  });
}
