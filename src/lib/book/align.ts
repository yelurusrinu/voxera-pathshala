export interface TimedPiece {
  at: number;
  text: string;
}

export interface BookWord {
  start: number;
  end: number;
  norm: string;
}

export interface TimedWord {
  norm: string;
  time: number;
}

const WORD = /[\p{L}\p{M}\p{N}‌‍]+(?:['’][\p{L}\p{M}]+)*/gu;
const LOOKAHEAD = 8;

export function normalizeWord(word: string): string {
  return word.toLowerCase().normalize("NFKC").replace(/['’\u200C\u200D\u0C01]/g, "");
}

export function bookWords(text: string, from = 0): BookWord[] {
  const out: BookWord[] = [];
  for (const m of text.slice(from).matchAll(WORD)) {
    const start = from + (m.index ?? 0);
    out.push({ start, end: start + m[0].length, norm: normalizeWord(m[0]) });
  }
  return out;
}

const NON_ASCII_END = /[^\x00-\x7F]$/;
const NON_ASCII_START = /^[^\x00-\x7F]/;

export function spokenWords(pieces: TimedPiece[], charsPerSecond: number): TimedWord[] {
  const out: TimedWord[] = [];
  let joinable = false;
  pieces.forEach((piece, i) => {
    const length = Math.max(1, piece.text.length);
    const nextAt = pieces[i + 1]?.at;
    const span = nextAt !== undefined && nextAt > piece.at ? nextAt - piece.at : length / charsPerSecond;
    const matches = [...piece.text.matchAll(WORD)];
    for (const m of matches) {
      const norm = normalizeWord(m[0]);
      if (m.index === 0 && joinable && NON_ASCII_START.test(m[0])) out[out.length - 1].norm += norm;
      else out.push({ norm, time: piece.at + (span * (m.index ?? 0)) / length });
    }
    const last = matches.at(-1);
    joinable = !!last && (last.index ?? 0) + last[0].length === piece.text.length && NON_ASCII_END.test(last[0]);
  });
  return out;
}

function clusters(word: string): string[] {
  const out: string[] = [];
  for (const ch of word) {
    if (out.length && (/\p{M}/u.test(ch) || out[out.length - 1].endsWith("్"))) out[out.length - 1] += ch;
    else out.push(ch);
  }
  return out;
}

function editDistance(a: string[], b: string[], limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

function same(a: string, b: string): boolean {
  if (a === b) return true;
  if (!/[^\x00-\x7F]/.test(a) || !/[^\x00-\x7F]/.test(b)) {
    return a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a));
  }
  const ca = clusters(a);
  const cb = clusters(b);
  const shorter = Math.min(ca.length, cb.length);
  if (shorter >= 3 && (a.startsWith(b) || b.startsWith(a))) return true;
  if (shorter < 4) return false;
  const limit = shorter >= 8 ? 2 : 1;
  return editDistance(ca, cb, limit) <= limit;
}

export function alignWords(spoken: TimedWord[], book: BookWord[]): { time: number; word: number }[] {
  const mapped: { time: number; word: number }[] = [];
  let cursor = 0;
  for (const word of spoken) {
    for (let j = cursor; j < Math.min(book.length, cursor + LOOKAHEAD); j++) {
      if (same(word.norm, book[j].norm)) {
        mapped.push({ time: word.time, word: j });
        cursor = j + 1;
        break;
      }
    }
  }
  return mapped;
}

export function wordAt(mapped: { time: number; word: number }[], played: number): number | null {
  let found: number | null = null;
  for (const m of mapped) {
    if (m.time <= played) found = m.word;
    else break;
  }
  return found;
}
