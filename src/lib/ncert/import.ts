import { forgetBook } from "@/lib/book/store";
import { findLanguage } from "@/lib/languages";
import { addUpload } from "@/lib/upload/registry";
import { toMarkedText, type UploadChapter } from "@/lib/upload/text";
import { ncertBookId, type NcertBook } from "./catalog";
import { shelfTitle } from "./shelf";
import { bookHeaders, headerCounts, headerTitle, ncertChapter, pageLines } from "./clean";
import { chapterFile, fetchNcert } from "./fetch";

export type ImportEvent =
  | { type: "fetching"; chapter: number }
  | { type: "chapter"; chapter: number; title: string }
  | { type: "skipped"; chapter: number }
  | { type: "done"; id: string; chapters: number; complete: boolean }
  | { type: "error"; message: string };

const REFUSED = "NCERT's website is not sending the book right now. Wait a few minutes and try again.";

async function pdfPages(data: Buffer): Promise<string[]> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  return (await extractText(await getDocumentProxy(new Uint8Array(data)), { mergePages: false })).text;
}

export async function importNcert(book: NcertBook, emit: (e: ImportEvent) => void, signal: AbortSignal): Promise<void> {
  const raw: { n: number; pages: string[][] }[] = [];
  let reached = 0;
  for (let n = 1; n <= book.chapters && !signal.aborted; n++) {
    emit({ type: "fetching", chapter: n });
    let result;
    try {
      result = await fetchNcert(chapterFile(book.code, n), signal);
    } catch {
      if (signal.aborted) break;
      result = { kind: "refused" as const };
    }
    if (result.kind === "refused") break;
    reached = n;
    if (result.kind === "missing") {
      emit({ type: "skipped", chapter: n });
      continue;
    }
    try {
      raw.push({ n, pages: pageLines(await pdfPages(result.data)) });
      emit({ type: "chapter", chapter: n, title: `Chapter ${n}` });
    } catch {
      emit({ type: "skipped", chapter: n });
    }
  }

  const counts = raw.map((r) => headerCounts(r.pages));
  const common = bookHeaders(counts);
  const chapters: UploadChapter[] = [];
  const files: number[] = [];
  raw.forEach((r, i) => {
    const chapter = ncertChapter(r.pages, `Chapter ${r.n}`, { book: common, title: headerTitle(counts[i], common) });
    if (chapter.paragraphs.join("").length < 200) return;
    chapters.push(chapter);
    files.push(r.n);
  });

  const complete = reached === book.chapters;
  if (chapters.length === 0) {
    emit({ type: "error", message: signal.aborted ? "Stopped." : REFUSED });
    return;
  }
  const id = ncertBookId(book.code);
  const language = findLanguage(book.medium);
  const saved = await addUpload(
    {
      id,
      title: shelfTitle(book),
      author: "NCERT",
      language: language?.value ?? book.medium,
      lang: language?.code,
      addedAt: new Date().toISOString(),
      source: "upload",
      kind: "textbook",
      ncert: book.code,
      ...(book.titleHi ? { titleHi: book.titleHi } : {}),
      subject: book.subject,
      grade: `Class ${book.cls}`,
      complete,
      chapterFiles: files,
    },
    toMarkedText(chapters),
  );
  forgetBook(id);
  emit({ type: "done", id, chapters: saved.chapterFiles?.length ?? chapters.length, complete: saved.complete !== false });
}
