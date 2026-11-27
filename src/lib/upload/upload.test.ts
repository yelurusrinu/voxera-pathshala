import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { parseBook } from "@/lib/book/parse";
import { convertUpload } from "./convert";
import { parseEpub } from "./epub";
import { htmlBlocks } from "./html";
import { addUpload, isUploadId, newUploadId, readUploads, removeUpload, slugify, uploadFile } from "./registry";
import { decodeText, parseTxt } from "./text";
import { readZip } from "./zip";

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function makeZip(files: [string, string, boolean?][]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content, store] of files) {
    const raw = Buffer.from(content, "utf8");
    const data = store ? raw : deflateRawSync(raw);
    const nameBuf = Buffer.from(name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(store ? 0 : 8, 8);
    local.writeUInt32LE(crc32(raw), 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(store ? 0 : 8, 10);
    central.writeUInt32LE(crc32(raw), 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

const para = (n: number, word: string) => Array.from({ length: n }, (_, i) => `${word} sentence number ${i} keeps the story moving along.`).join(" ");

function xhtml(body: string) {
  return `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title><style>p{}</style></head><body>${body}</body></html>`;
}

function tinyEpub(): Buffer {
  return makeZip([
    ["mimetype", "application/epub+zip", true],
    [
      "META-INF/container.xml",
      `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
    ],
    [
      "OEBPS/content.opf",
      `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>The Lantern &amp; the Lake</dc:title><dc:creator>Ada Vale</dc:creator><dc:language>en-GB</dc:language></metadata>
      <manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="cover" href="text/cover.xhtml" media-type="application/xhtml+xml"/><item id="c1" href="text/ch%201.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/><item id="css" href="style.css" media-type="text/css"/></manifest>
      <spine><itemref idref="cover"/><itemref idref="nav" linear="no"/><itemref idref="c1"/><itemref idref="c2"/></spine></package>`,
    ],
    [
      "OEBPS/nav.xhtml",
      xhtml(`<nav epub:type="toc"><ol><li><a href="text/ch%201.xhtml">The First Night</a></li><li><a href="text/ch2.xhtml#start">The Second Night</a></li></ol></nav>`),
    ],
    ["OEBPS/text/cover.xhtml", xhtml(`<p>Cover</p>`)],
    ["OEBPS/text/ch 1.xhtml", xhtml(`<h2>Chapter One</h2><p>${para(4, "Lantern")}</p><p>The heron said &ldquo;hello&rdquo;<sup>1</sup>.</p>`)],
    [
      "OEBPS/text/ch2.xhtml",
      xhtml(`<h2 id="start">Chapter Two</h2><p>${para(3, "Lake")}</p><h2>Chapter Three</h2><p>${para(3, "Shore")}</p>`),
    ],
  ]);
}

describe("readZip", () => {
  it("reads stored and deflated entries via the central directory", () => {
    const zip = readZip(makeZip([["a.txt", "plain", true], ["dir/b.txt", "deflated ".repeat(50)]]));
    expect(zip.names).toEqual(["a.txt", "dir/b.txt"]);
    expect(zip.read("a.txt")?.toString()).toBe("plain");
    expect(zip.read("dir/b.txt")?.toString()).toBe("deflated ".repeat(50));
    expect(zip.read("missing")).toBeNull();
  });

  it("rejects non-zips and entries that inflate past the limit", () => {
    expect(() => readZip(Buffer.from("not a zip at all, sorry"))).toThrow(/zip/);
    const bomb = readZip(makeZip([["big.txt", "x".repeat(100_000)]]), { maxEntryBytes: 1000 });
    expect(() => bomb.read("big.txt")).toThrow();
  });
});

describe("htmlBlocks", () => {
  it("separates headings from paragraphs and drops script/style/sup", () => {
    const blocks = htmlBlocks(xhtml(`<h1>Title <em>here</em></h1><p>One&nbsp;two<br/>three</p><script>bad()</script><div>Four<sup>2</sup></div>`));
    expect(blocks).toEqual([
      { level: 1, text: "Title here" },
      { level: 0, text: "One two" },
      { level: 0, text: "three" },
      { level: 0, text: "Four" },
    ]);
  });
});

describe("parseEpub", () => {
  it("follows container.xml → OPF spine, uses the nav labels and splits on repeated headings", () => {
    const book = parseEpub(tinyEpub());
    expect(book.title).toBe("The Lantern & the Lake");
    expect(book.author).toBe("Ada Vale");
    expect(book.language).toBe("en-GB");
    expect(book.chapters.map((c) => c.title)).toEqual(["The First Night", "The Second Night", "Chapter Three"]);
    expect(book.chapters[0].paragraphs[1]).toBe("The heron said “hello”.");
  });

  it("converts to marked text the book parser reads back", () => {
    const out = convertUpload({ data: tinyEpub(), filename: "lantern.epub" });
    expect(out).toMatchObject({ format: "epub", title: "The Lantern & the Lake", language: "English", lang: "en", chapters: 3 });
    const book = parseBook(out.text, { id: "x", title: out.title, author: out.author, source: "", language: out.language }, { markers: true });
    expect(book.chapters.map((c) => c.title)).toEqual(["The First Night", "The Second Night", "Chapter Three"]);
    expect(book.chunks.some((c) => c.text.includes("Shore sentence number 2"))).toBe(true);
  });

  it("rejects a zip that is not an epub", () => {
    expect(() => convertUpload({ data: makeZip([["a.txt", "hello"]]), filename: "x.epub" })).toThrow(/package file/);
  });
});

const GUTENBERG = `The Project Gutenberg eBook of A Small Test

Title: A Small Test
Author: Jane Example
Language: English

*** START OF THE PROJECT GUTENBERG EBOOK A SMALL TEST ***

A SMALL TEST

Contents

CHAPTER I. The Start
CHAPTER II. The Middle

CHAPTER I.
THE START

${para(6, "Alpha")}
continues on a wrapped line.

${para(3, "Beta")}

CHAPTER II.
The Middle

${para(6, "Gamma")}

*** END OF THE PROJECT GUTENBERG EBOOK A SMALL TEST ***

License text that must not appear.
`;

describe("parseTxt", () => {
  it("detects chapter headings, skips the contents list and strips Gutenberg boilerplate", () => {
    const { chapters, meta } = parseTxt(GUTENBERG);
    expect(meta).toEqual({ title: "A Small Test", author: "Jane Example", language: "English" });
    expect(chapters.map((c) => c.title)).toEqual(["Chapter I: The Start", "Chapter II: The Middle"]);
    expect(chapters[0].paragraphs).toHaveLength(2);
    expect(chapters[0].paragraphs[0]).toMatch(/moving along\. continues on a wrapped line\.$/);
    expect(JSON.stringify(chapters)).not.toContain("License");
  });

  it("falls back to fixed-size parts when there are no headings", () => {
    const body = Array.from({ length: 120 }, (_, i) => `${para(4, `Word${i}`)}`).join("\n\n");
    const { chapters } = parseTxt(body);
    expect(chapters.length).toBeGreaterThan(1);
    expect(chapters[0].title).toBe("Part 1");
    expect(chapters.flatMap((c) => c.paragraphs)).toHaveLength(120);
  });

  it("keeps a short headingless text as one chapter", () => {
    expect(parseTxt(para(10, "Short")).chapters.map((c) => c.title)).toEqual(["Full text"]);
  });

  it("detects Telugu from the script and decodes UTF-16", () => {
    const telugu = "అనగనగా ఒక రాజు ఉండేవాడు. ఆ రాజుకు ఏడుగురు కొడుకులు. ".repeat(20);
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(telugu, "utf16le")]);
    expect(decodeText(utf16)).toBe(telugu);
    const out = convertUpload({ data: utf16, filename: "katha.txt" });
    expect(out).toMatchObject({ language: "Telugu", lang: "te", title: "katha", author: "Unknown author" });
  });

  it("validates format, emptiness and language", () => {
    expect(() => convertUpload({ data: Buffer.from("hi"), filename: "x.pdf" })).toThrow(/Only .txt, .epub and .pdf/);
    expect(() => convertUpload({ data: Buffer.alloc(0), filename: "x.txt" })).toThrow(/empty/);
    expect(() => convertUpload({ data: Buffer.from("tiny"), filename: "x.txt" })).toThrow(/too little/);
    expect(() => convertUpload({ data: Buffer.from(para(5, "x")), filename: "x.txt", language: "Klingonese" })).toThrow(/Unknown language/);
    expect(convertUpload({ data: Buffer.from(para(5, "x")), filename: "x.txt", language: "fr" }).language).toBe("French");
  });
});

describe("upload ids", () => {
  it("slugs titles to safe ascii with a random suffix", () => {
    expect(slugify("Ça, c'est «Bon»!")).toBe("ca-c-est-bon");
    expect(slugify("../../etc/passwd")).toBe("etc-passwd");
    expect(slugify("భారత నీతికథలు")).toBe("book");
    const id = newUploadId("The Time Machine");
    expect(id).toMatch(/^the-time-machine-[0-9a-f]{6}$/);
    expect(isUploadId(id)).toBe(true);
  });

  it("refuses anything path-like", () => {
    for (const bad of ["../x", "a/b", "A", "a..b", "", "-a", "a-", "x".repeat(61), "a\\b", "a.txt"]) {
      expect(isUploadId(bad)).toBe(false);
      expect(() => uploadFile(bad, "/tmp")).toThrow();
    }
  });
});

describe("registry", () => {
  let dir = "";
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("adds and removes entries with their text files", async () => {
    dir = mkdtempSync(path.join(tmpdir(), "voxera-uploads-"));
    const entry = { id: "a-book-abc123", title: "A Book", author: "Me", language: "English", lang: "en", addedAt: "2026-01-01T00:00:00.000Z", source: "upload" as const };
    await addUpload(entry, "# One\n\nText", dir);
    await addUpload({ ...entry, id: "b-book-def456" }, "# Two\n\nText", dir);
    expect(readUploads(dir).map((e) => e.id)).toEqual(["a-book-abc123", "b-book-def456"]);
    expect(readFileSync(path.join(dir, "a-book-abc123.txt"), "utf8")).toBe("# One\n\nText");

    expect(await removeUpload("a-book-abc123", dir)).toBe(true);
    expect(await removeUpload("a-book-abc123", dir)).toBe(false);
    expect(await removeUpload("../index", dir)).toBe(false);
    expect(readUploads(dir).map((e) => e.id)).toEqual(["b-book-def456"]);
    expect(existsSync(path.join(dir, "a-book-abc123.txt"))).toBe(false);
    expect(JSON.parse(readFileSync(path.join(dir, "index.json"), "utf8"))).toHaveLength(1);
  });

  it("returns nothing for a missing or corrupt index", () => {
    dir = mkdtempSync(path.join(tmpdir(), "voxera-uploads-"));
    expect(readUploads(dir)).toEqual([]);
  });
});
