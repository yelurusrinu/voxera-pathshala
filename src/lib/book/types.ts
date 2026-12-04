export interface VerseMeaning {
  start: number;
  end: number;
  meaning: string;
}

export interface Chunk {
  index: number;
  chapterIndex: number;
  chapterTitle: string;
  paragraphStart: number;
  text: string;
  verses?: VerseMeaning[];
}

export interface Chapter {
  index: number;
  title: string;
  firstChunk: number;
  lastChunk: number;
}

import type { LessonNotes } from "./notes";

export type BookKind = "story" | "textbook";

export interface Book {
  id: string;
  kind?: BookKind;
  title: string;
  author: string;
  source: string;
  language: string;
  lang?: string;
  chapters: Chapter[];
  chunks: Chunk[];
  notes?: (LessonNotes | null)[];
  ncert?: { code: string; chapterFiles: number[] };
}

export interface Passage {
  chunkIndex: number;
  chapterIndex: number;
  chapterTitle: string;
  text: string;
  score?: number;
}

export interface CatalogItem {
  id: string;
  title: string;
  author: string;
  blurb: string;
  language: string;
  lang?: string;
  source?: string;
  color: string;
  chapters: number;
  passages: number;
  uploaded?: boolean;
  kind?: BookKind;
  subject?: string;
  grade?: string;
  ncert?: string;
  partial?: boolean;
  pending?: boolean;
}
