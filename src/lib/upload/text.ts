import { normalizeText, stripGutenbergBoilerplate } from "@/lib/book/parse";

export interface UploadChapter {
  title: string;
  paragraphs: string[];
}

export class UploadError extends Error {}

export function decodeText(buf: Buffer): string {
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder("utf-16le").decode(buf.subarray(2));
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder("utf-16be").decode(buf.subarray(2));
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
}

export function looksBinary(text: string): boolean {
  const sample = text.slice(0, 20000);
  let bad = 0;
  for (const ch of sample) {
    const c = ch.charCodeAt(0);
    if (c === 0 || c === 0xfffd || (c < 32 && c !== 9 && c !== 10 && c !== 13 && c !== 12)) bad++;
  }
  return bad > sample.length * 0.01;
}

export function letterCount(s: string): number {
  return s.match(/\p{L}/gu)?.length ?? 0;
}

export const HEADING_PATTERNS: RegExp[] = [
  /^#{1,2}\s+\S.{0,80}$/,
  /^(?:chapter|letter)\s+(?:[ivxlcdm]+|\d+|[a-z]+(?:-[a-z]+)?)\b\.?(?:\s*[:.—–-]?\s+\S.{0,70})?$/i,
  /^(?:lesson|unit)\s+(?:[ivxlcdm]+|\d+)\b\.?(?:\s*[:.—–-]?\s+\S.{0,70})?$/i,
  /^(?:పాఠం|పాఠము|पाठ)\s*[-:.]?\s*[\d౦-౯०-९]+.{0,60}$/,
  /^(?:part|book)\s+(?:[ivxlcdm]+|\d+|[a-z]+(?:-[a-z]+)?)\b\.?(?:\s*[:.—–-]?\s+\S.{0,70})?$/i,
  /^[IVXLC]+\.\s+[A-Z][A-Z’'",.!?: -]+$/,
  /^[IVXLCDM]+\.?$/,
  /^\d{1,3}\.?$/,
  /^(?:అధ్యాయము|అధ్యాయం|అధ్యాయ|अध्याय|प्रकरण|அத்தியாயம்|ಅಧ್ಯಾಯ|അദ്ധ്യായം)\s*[-:.]?\s*[\d౦-౯०-९]*.{0,60}$/,
];

const MIN_CHAPTER_LETTERS = 200;
const MIN_PRELUDE_LETTERS = 300;
const FALLBACK_CHAPTER_CHARS = 12000;

export function paragraphsOf(lines: string[]): string[] {
  const text = lines.join("\n");
  let blocks = text.split(/\n\s*\n/);
  const lineCount = lines.filter((l) => l.trim()).length;
  if (blocks.length < lineCount / 50) blocks = text.split("\n");
  return blocks
    .map((b) => b.replace(/\s+/g, " ").trim())
    .filter((p) => p.length > 0 && !/^[\s*.·…_—–-]+$/.test(p) && !/^\[?\d+\]?$/.test(p));
}

function titleCase(s: string): string {
  if (s !== s.toUpperCase() || !/\p{Lu}{4}/u.test(s)) return s;
  return s
    .toLowerCase()
    .replace(/(^|[\s"“(-])(\p{L})/gu, (_, pre: string, ch: string) => pre + ch.toUpperCase())
    .replace(/^((?:chapter|part|book|letter)\s+)([ivxlcdm]+)\b/i, (_, label: string, num: string) => label + num.toUpperCase())
    .replace(/^([ivxlcdm]+)\./i, (_, num: string) => `${num.toUpperCase()}.`);
}

function headingTitle(line: string): string {
  return titleCase(line.replace(/^#+\s*/, "").replace(/_([^_]+)_/g, "$1").replace(/\.$/, "").trim());
}

interface Split {
  chapters: UploadChapter[];
  real: number;
}

function splitWith(lines: string[], pattern: RegExp): Split {
  const candidates: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t.length > 0 && t.length <= 90 && pattern.test(t) && (i === 0 || !lines[i - 1].trim())) candidates.push(i);
  }
  const prelude: string[] = lines.slice(0, candidates[0] ?? lines.length);
  const chapters: UploadChapter[] = [];
  let real = 0;
  candidates.forEach((at, k) => {
    const end = candidates[k + 1] ?? lines.length;
    let bodyStart = at + 1;
    let title = headingTitle(lines[at]);
    const next = lines.slice(at + 1, at + 3).findIndex((l) => l.trim());
    if (next >= 0 && title.length <= 24) {
      const idx = at + 1 + next;
      const sub = lines[idx].trim();
      if (idx < end && sub.length <= 80 && !(lines[idx + 1] ?? "").trim() && !/[,;]$/.test(sub)) {
        title = `${title}: ${headingTitle(sub)}`;
        bodyStart = idx + 1;
      }
    }
    const body = lines.slice(bodyStart, end);
    const prose = body.filter((l) => !pattern.test(l.trim()));
    if (letterCount(prose.join(" ")) >= MIN_CHAPTER_LETTERS) {
      real++;
      chapters.push({ title, paragraphs: paragraphsOf(body) });
    } else if (chapters.length) {
      chapters[chapters.length - 1].paragraphs.push(...paragraphsOf(body));
    } else {
      prelude.push("", ...prose);
    }
  });
  const contents = prelude.findIndex((l) => /^(?:table of )?contents\.?$/i.test(l.trim()));
  if (contents >= 0) {
    const long = (l: string | undefined) => (l ?? "").trim().length > 55;
    const resume = prelude.findIndex((l, i) => i > contents && long(l) && long(prelude[i + 1]) && long(prelude[i + 2]));
    prelude.splice(contents, (resume < 0 ? prelude.length : resume) - contents);
  }
  if (letterCount(prelude.join(" ")) >= MIN_PRELUDE_LETTERS) chapters.unshift({ title: "Opening", paragraphs: paragraphsOf(prelude) });
  return { chapters, real };
}

export function fixedChapters(paragraphs: string[], size = FALLBACK_CHAPTER_CHARS): UploadChapter[] {
  const total = paragraphs.reduce((n, p) => n + p.length, 0);
  if (total <= size * 1.5) return [{ title: "Full text", paragraphs }];
  const out: UploadChapter[] = [];
  let cur: string[] = [];
  let len = 0;
  for (const p of paragraphs) {
    cur.push(p);
    len += p.length;
    if (len >= size) {
      out.push({ title: `Part ${out.length + 1}`, paragraphs: cur });
      cur = [];
      len = 0;
    }
  }
  if (cur.length) {
    if (len < size / 4 && out.length) out[out.length - 1].paragraphs.push(...cur);
    else out.push({ title: `Part ${out.length + 1}`, paragraphs: cur });
  }
  return out;
}

export function txtChapters(body: string): UploadChapter[] {
  const lines = body.split("\n");
  let best: Split | null = null;
  for (const pattern of HEADING_PATTERNS) {
    const split = splitWith(lines, pattern);
    if (split.real >= 2 && (!best || split.real > best.real)) best = split;
  }
  return best ? best.chapters : fixedChapters(paragraphsOf(lines));
}

export interface TxtMeta {
  title?: string;
  author?: string;
  language?: string;
}

export function gutenbergMeta(raw: string): TxtMeta {
  const head = normalizeText(raw.slice(0, 6000));
  const field = (name: string) => new RegExp(`^${name}:\\s*(.+)$`, "m").exec(head)?.[1].trim();
  return { title: field("Title"), author: field("Author"), language: field("Language") };
}

function bylineMeta(body: string): TxtMeta {
  const lines = body.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 40);
  const at = lines.findIndex((l, i) => i > 0 && /^by\s+\S.{0,80}$/i.test(l));
  if (at < 0 || lines[at - 1].length > 120) return {};
  return { title: lines[at - 1], author: lines[at].replace(/^by\s+/i, "") };
}

export function parseTxt(raw: string): { chapters: UploadChapter[]; meta: TxtMeta } {
  const body = stripGutenbergBoilerplate(raw);
  const meta = gutenbergMeta(raw);
  if (!meta.title && !meta.author) Object.assign(meta, bylineMeta(body));
  return { chapters: txtChapters(body), meta };
}

function cleanTitle(s: string): string {
  return s.replace(/\s+/g, " ").replace(/^#+\s*/, "").trim().slice(0, 120);
}

export function toMarkedText(chapters: UploadChapter[]): string {
  const parts: string[] = [];
  for (const c of chapters) {
    const paragraphs = c.paragraphs.map((p) => p.replace(/\s+/g, " ").replace(/^#+\s*/, "").trim()).filter(Boolean);
    if (!paragraphs.length) continue;
    parts.push(`# ${cleanTitle(c.title) || "Untitled"}`, "", ...paragraphs.flatMap((p) => [p, ""]));
  }
  return parts.join("\n");
}
