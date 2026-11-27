import path from "node:path/posix";
import { decodeEntities, htmlBlocks, type Block } from "./html";
import { UploadError, type UploadChapter } from "./text";
import { readZip, ZipError, type ZipArchive } from "./zip";

export interface EpubBook {
  title?: string;
  author?: string;
  language?: string;
  chapters: UploadChapter[];
}

type Attrs = Record<string, string>;

function attrs(s: string): Attrs {
  const out: Attrs = {};
  for (const m of s.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    out[m[1].toLowerCase()] =decodeEntities(m[2] ?? m[3] ?? "");
  }
  return out;
}

function tags(xml: string, name: string): Attrs[] {
  return [...xml.matchAll(new RegExp(`<(?:\\w+:)?${name}\\b([^>]*)>`, "gi"))].map((m) => attrs(m[1]));
}

function element(xml: string, name: string): string | undefined {
  const m = new RegExp(`<(?:\\w+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${name}>`, "i").exec(xml);
  if (!m) return undefined;
  const text = decodeEntities(m[1].replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
  return text || undefined;
}

function resolve(base: string, href: string): string {
  let target = href.split("#")[0];
  try {
    target = decodeURIComponent(target);
  } catch {}
  return path.normalize(path.join(path.dirname(base), target)).replace(/^\.\//, "");
}

function readText(zip: ZipArchive, name: string): string | null {
  const buf = zip.read(name) ?? zip.read(zip.names.find((n) => n.toLowerCase() === name.toLowerCase()) ?? "");
  return buf ? buf.toString("utf8").replace(/^﻿/, "") : null;
}

function tocLabels(zip: ZipArchive, opfPath: string, manifest: Map<string, Attrs>, tocId?: string): Map<string, string> {
  const labels = new Map<string, string>();
  const add = (file: string, href: string, label: string | undefined) => {
    const key = resolve(file, href);
    if (label && !labels.has(key)) labels.set(key, label);
  };
  const nav = [...manifest.values()].find((i) => (i.properties ?? "").split(/\s+/).includes("nav"));
  if (nav) {
    const file = resolve(opfPath, nav.href);
    const xml = readText(zip, file);
    const toc = xml && (/<nav\b[^>]*epub:type\s*=\s*["']toc["'][^>]*>([\s\S]*?)<\/nav>/i.exec(xml)?.[1] ?? xml);
    if (toc) {
      for (const m of toc.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) add(file, attrs(m[1]).href ?? "", element(`<x>${m[2]}</x>`, "x"));
    }
  }
  const ncx = (tocId && manifest.get(tocId)) || [...manifest.values()].find((i) => i["media-type"] === "application/x-dtbncx+xml");
  if (ncx && labels.size === 0) {
    const file = resolve(opfPath, ncx.href);
    const xml = readText(zip, file) ?? "";
    for (const m of xml.matchAll(/<navPoint\b[^>]*>[\s\S]*?<navLabel>([\s\S]*?)<\/navLabel>[\s\S]*?<content\b([^>]*)>/gi)) {
      add(file, attrs(m[2]).src ?? "", element(m[1], "text"));
    }
  }
  return labels;
}

function splitLevel(docs: Block[][]): number {
  const counts = [0, 0, 0, 0];
  for (const blocks of docs) for (const b of blocks) if (b.level >= 1 && b.level <= 3) counts[b.level]++;
  for (let l = 1; l <= 3; l++) if (counts[l] >= 2) return l;
  return 0;
}

const MIN_ITEM_LETTERS = 80;

export function parseEpub(buf: Buffer): EpubBook {
  let zip: ZipArchive;
  try {
    zip = readZip(buf);
  } catch (err) {
    throw new UploadError(err instanceof ZipError ? `This EPUB could not be opened: ${err.message}` : "This EPUB could not be opened.");
  }
  try {
    return parseArchive(zip);
  } catch (err) {
    if (err instanceof ZipError) throw new UploadError(`This EPUB could not be read: ${err.message}`);
    throw err;
  }
}

function parseArchive(zip: ZipArchive): EpubBook {
  const container = readText(zip, "META-INF/container.xml");
  const opfPath = (container && tags(container, "rootfile")[0]?.["full-path"]) || zip.names.find((n) => n.endsWith(".opf"));
  if (!opfPath) throw new UploadError("This EPUB has no package file (container.xml / .opf).");
  const opf = readText(zip, opfPath);
  if (!opf) throw new UploadError("This EPUB's package file is missing.");

  const metadata = /<(?:\w+:)?metadata\b[\s\S]*?<\/(?:\w+:)?metadata>/i.exec(opf)?.[0] ?? opf;
  const manifest = new Map<string, Attrs>();
  for (const item of tags(opf, "item")) if (item.id && item.href) manifest.set(item.id, item);
  const spineTag = tags(opf, "spine")[0] ?? {};
  const spine = tags(opf, "itemref")
    .filter((r) => r.linear !== "no")
    .map((r) => manifest.get(r.idref ?? ""))
    .filter((i): i is Attrs => !!i && /x?html/i.test(i["media-type"] ?? "html"));
  if (spine.length === 0) throw new UploadError("This EPUB has no readable chapters.");

  const labels = tocLabels(zip, opfPath, manifest, spineTag.toc);
  const docs = spine.map((item) => {
    const file = resolve(opfPath, item.href);
    return { file, blocks: htmlBlocks(readText(zip, file) ?? "") };
  });
  const level = splitLevel(docs.map((d) => d.blocks));

  const chapters: UploadChapter[] = [];
  for (const { file, blocks } of docs) {
    const letters = blocks.reduce((n, b) => n + (b.text.match(/\p{L}/gu)?.length ?? 0), 0);
    if (letters < MIN_ITEM_LETTERS) continue;
    let current: UploadChapter = { title: labels.get(file) ?? "", paragraphs: [] };
    chapters.push(current);
    for (const b of blocks) {
      if (level && b.level >= 1 && b.level <= level) {
        if (current.paragraphs.length === 0) {
          if (!current.title) current.title = b.text;
        } else {
          current = { title: b.text, paragraphs: [] };
          chapters.push(current);
        }
      } else {
        current.paragraphs.push(b.text);
      }
    }
  }
  const kept = chapters.filter((c) => c.paragraphs.length > 0);
  kept.forEach((c, i) => {
    if (!c.title) c.title = `Part ${i + 1}`;
  });

  return {
    title: element(metadata, "title"),
    author: element(metadata, "creator"),
    language: element(metadata, "language"),
    chapters: kept,
  };
}
