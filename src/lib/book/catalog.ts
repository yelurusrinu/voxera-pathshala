import type { BookKind } from "./types";

export interface CatalogEntry {
  id: string;
  kind?: BookKind;
  subject?: string;
  grade?: string;
  title: string;
  author: string;
  blurb: string;
  language: string;
  color: string;
  file: string;
  source: string;
  sourceUrl: string;
  heading?: RegExp;
  markers?: boolean;
  verse?: boolean;
  start?: RegExp;
  end?: RegExp;
  maxChunkChars?: number;
  uploaded?: boolean;
  ncert?: string;
  partial?: boolean;
  chapterFiles?: number[];
}

export const CATALOG: CatalogEntry[] = [];
