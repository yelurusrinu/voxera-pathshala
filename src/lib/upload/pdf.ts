import { HEADING_PATTERNS, txtChapters, UploadError, type TxtMeta, type UploadChapter } from "./text";

const SENTENCE_END = /[.?!:।॥”"')]$/;
const isHeading = (line: string) => HEADING_PATTERNS.slice(1).some((p) => p.test(line));
const isPageNumber = (line: string) => /^(?:page\s*)?[\d౦-౯०-९]{1,4}$/i.test(line);

export function pdfLines(pages: string[]): string[] {
  const counts = new Map<string, number>();
  const pageLines = pages.map((page) => page.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean));
  const edges = (lines: string[]) => new Set([...lines.slice(0, 2), ...lines.slice(-2)]);
  for (const lines of pageLines) for (const l of edges(lines)) counts.set(l, (counts.get(l) ?? 0) + 1);
  const repeated = (l: string) => pages.length >= 4 && l.length < 80 && (counts.get(l) ?? 0) >= pages.length / 2 && !isHeading(l);

  const out: string[] = [];
  let para = "";
  let lastHeading = "";
  const flush = () => {
    if (para) out.push(para, "");
    para = "";
  };
  for (const lines of pageLines) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (isPageNumber(line) || repeated(line)) continue;
      if (isHeading(line)) {
        if (line === lastHeading) continue;
        lastHeading = line;
        flush();
        const rest = lines[i + 1];
        const wrapped = rest && rest.length < 60 && /^\p{Ll}/u.test(rest) && !/[.?!]$/.test(line);
        out.push(wrapped ? `${line} ${rest}` : line, "");
        if (wrapped) i++;
        continue;
      }
      para = para ? (para.endsWith("-") ? para.slice(0, -1) + line : `${para} ${line}`) : line;
      if (SENTENCE_END.test(line) && (line.length < 60 || para.length > 1500)) flush();
    }
    if (para && SENTENCE_END.test(para)) flush();
  }
  flush();
  return out;
}

export async function readPdf(data: Buffer): Promise<{ chapters: UploadChapter[]; meta: TxtMeta }> {
  const { extractText, getDocumentProxy, getMeta } = await import("unpdf");
  let pages: string[];
  let meta: TxtMeta = {};
  try {
    const doc = await getDocumentProxy(new Uint8Array(data));
    pages = (await extractText(doc, { mergePages: false })).text;
    const info = (await getMeta(doc).catch(() => null))?.info as { Title?: string; Author?: string } | undefined;
    const title = info?.Title && !/\.\w{2,5}$/.test(info.Title) ? info.Title : undefined;
    meta = { title, author: info?.Author || undefined };
  } catch {
    throw new UploadError("This PDF could not be opened.");
  }
  const lines = pdfLines(pages);
  if (lines.join("").replace(/\s/g, "").length < 100) {
    throw new UploadError("This PDF has no readable text. It may be a scanned book; try a PDF with selectable text.");
  }
  return { chapters: txtChapters(lines.join("\n")), meta };
}
