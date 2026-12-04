export interface BoardLine {
  id: string;
  kind: "math" | "text" | "chem" | "table" | "label";
  tex?: string;
  text?: string;
  chem?: string;
  table?: { head: string[]; rows: string[][] };
  say?: string;
  why?: string;
  check?: { status: "verified" | "unchecked" | "wrong"; note?: string };
}

export interface Board {
  id: string;
  title: string;
  source: "tutor" | "page" | "plan" | "doubt";
  bookId: string;
  chapter: number;
  lines: BoardLine[];
  tryIt?: { lineIndex: number; prompt: string; answer: string; accept?: string[] };
}

export interface BoardState {
  board: Board | null;
  shown: number;
  speaking: number | null;
  open: boolean;
}
