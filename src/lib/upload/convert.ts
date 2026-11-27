import { findLanguage } from "@/lib/languages";
import { normalizeText } from "@/lib/book/parse";
import { detectScript } from "@/lib/voice/detectLanguage";
import { parseEpub } from "./epub";
import { decodeText, letterCount, looksBinary, parseTxt, toMarkedText, UploadError, type TxtMeta, type UploadChapter } from "./text";

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
export const MAX_TEXT_CHARS = 12_000_000;
const MIN_LETTERS = 100;

export type UploadFormat = "txt" | "epub" | "pdf";

export interface UploadInput {
  data: Buffer;
  filename: string;
  title?: string;
  author?: string;
  language?: string;
  pdf?: { chapters: UploadChapter[]; meta: TxtMeta };
}

export interface Converted {
  format: UploadFormat;
  title: string;
  author: string;
  language: string;
  lang?: string;
  text: string;
  chapters: number;
}

export function detectFormat(data: Buffer, filename: string): UploadFormat | null {
  const ext = filename.toLowerCase().split(".").pop();
  const zip = data.length >= 4 && data.readUInt32LE(0) === 0x04034b50;
  if (ext === "epub") return zip ? "epub" : null;
  if (ext === "pdf") return data.subarray(0, 5).toString("latin1") === "%PDF-" ? "pdf" : null;
  if (ext === "txt" || ext === "text") return zip ? null : "txt";
  return null;
}

export function resolveLanguage(given: string | undefined, sample: string): { language: string; lang?: string } {
  const pick = (v: string | undefined) => (v ? findLanguage(v) ?? findLanguage(v.split(/[-_]/)[0]) : undefined);
  const known = pick(given);
  if (known) return { language: known.value, lang: known.code };
  const detected = detectScript(sample.slice(0, 20000));
  const name = detected.kind === "language" ? detected.language : "English";
  const found = findLanguage(name);
  return { language: found?.value ?? name, lang: found?.code };
}

const clean = (s: string | undefined, max: number) => (s ?? "").normalize("NFC").replace(/\s+/g, " ").trim().slice(0, max);

export function convertUpload(input: UploadInput): Converted {
  if (input.data.length === 0) throw new UploadError("The file is empty.");
  if (input.data.length > MAX_UPLOAD_BYTES) throw new UploadError("The file is larger than 15 MB.");
  const format = detectFormat(input.data, input.filename);
  if (!format) throw new UploadError("Only .txt, .epub and .pdf files are supported.");
  const givenLanguage = clean(input.language, 40);
  if (givenLanguage && !findLanguage(givenLanguage)) throw new UploadError(`Unknown language: ${givenLanguage}`);

  let chapters: UploadChapter[];
  let meta: { title?: string; author?: string; language?: string };
  if (format === "pdf") {
    if (!input.pdf) throw new UploadError("The PDF could not be read.");
    ({ chapters, meta } = input.pdf);
  } else if (format === "epub") {
    const book = parseEpub(input.data);
    chapters = book.chapters.map((c) => ({
      title: normalizeText(c.title),
      paragraphs: c.paragraphs.map(normalizeText),
    }));
    meta = book;
  } else {
    const raw = decodeText(input.data);
    if (looksBinary(raw)) throw new UploadError("This doesn't look like a plain-text file.");
    ({ chapters, meta } = parseTxt(raw));
  }

  const text = toMarkedText(chapters);
  if (letterCount(text) < MIN_LETTERS) throw new UploadError("The file has too little readable text.");
  if (text.length > MAX_TEXT_CHARS) throw new UploadError("The book is too long.");

  const sample = chapters.flatMap((c) => c.paragraphs).join(" ").slice(0, 20000);
  const { language, lang } = resolveLanguage(givenLanguage || clean(meta.language, 40) || undefined, sample);
  const fallbackTitle = input.filename.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");

  return {
    format,
    title: clean(input.title, 160) || clean(meta.title, 160) || clean(fallbackTitle, 160) || "Untitled book",
    author: clean(input.author, 120) || clean(meta.author, 120) || "Unknown author",
    language,
    lang,
    text,
    chapters: text.match(/^# /gm)?.length ?? 0,
  };
}
