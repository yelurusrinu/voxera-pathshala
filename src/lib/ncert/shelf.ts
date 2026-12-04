import type { CatalogItem } from "@/lib/book/types";
import { findLanguage } from "@/lib/languages";
import { findNcertBook, NCERT_BOOKS, ncertBookId, type NcertBook } from "./catalog";

const SUBJECT_COLORS: Record<string, string> = {
  Science: "#2f7a5f",
  Physics: "#2563c9",
  Chemistry: "#b4532a",
  Biology: "#3f8a3a",
  Mathematics: "#2E5E7E",
  "Social Science": "#8C4A2F",
  History: "#a3366f",
  Geography: "#1f8f6b",
  "Political Science": "#7a6a1f",
  Accountancy: "#0f766e",
  "Business Studies": "#9a3412",
  Sociology: "#6B5B2E",
  Psychology: "#be185d",
  Economics: "#b45309",
  English: "#2f6fb4",
  Hindi: "#c2410c",
};

export const shelfTitle = (b: NcertBook) => `${b.medium === "Hindi" && b.titleHi ? b.titleHi : b.title} · Class ${b.cls}`;

export const subjectLang = (book: CatalogItem) => (subjectLabel(book) !== book.subject ? "hi" : undefined);

export function subjectLabel(book: CatalogItem): string | undefined {
  const entry = book.ncert ? findNcertBook(book.ncert) : undefined;
  return entry?.medium === "Hindi" ? entry.subjectHi : book.subject;
}

export function pendingItem(b: NcertBook): CatalogItem {
  const language = findLanguage(b.medium);
  return {
    id: ncertBookId(b.code),
    title: shelfTitle(b),
    author: "NCERT",
    blurb: `The NCERT ${b.subject} textbook for Class ${b.cls}. Tap to download it from ncert.nic.in and start studying.`,
    language: language?.value ?? b.medium,
    lang: language?.code,
    source: "NCERT textbook, ncert.nic.in",
    color: SUBJECT_COLORS[b.subject] ?? "#5E6B78",
    chapters: 0,
    passages: 0,
    kind: "textbook",
    subject: b.subject,
    grade: `Class ${b.cls}`,
    ncert: b.code,
    pending: true,
  };
}

export function ncertShelf(downloaded: CatalogItem[]): CatalogItem[] {
  const have = new Map(downloaded.filter((b) => b.ncert).map((b) => [b.ncert!, b]));
  return NCERT_BOOKS.map((b) => {
    const got = have.get(b.code);
    return got ? { ...got, title: b.medium === "Hindi" ? shelfTitle(b) : got.title, color: SUBJECT_COLORS[b.subject] ?? got.color } : pendingItem(b);
  });
}
