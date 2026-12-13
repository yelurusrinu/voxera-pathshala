import { nextStart, type ReadingState } from "../book/tools";

export type Span = { firstChunk: number; lastChunk: number };

export interface ChapterProgress {
  chapterFurthest?: Record<number, number>;
  finishedChapters?: number[];
}

export function chapterAt(chapters: Span[], chunk: number): number {
  return chapters.findIndex((c) => chunk >= c.firstChunk && chunk <= c.lastChunk);
}

export function advanceChapter<S extends ChapterProgress>(state: S, chapters: Span[], chunk: number, finished = false): S {
  const at = chapterAt(chapters, chunk);
  if (at < 0) return state;
  const prev = state.chapterFurthest?.[at] ?? -1;
  const finishes = finished && chunk >= chapters[at].lastChunk && !(state.finishedChapters ?? []).includes(at);
  if (chunk <= prev && !finishes) return state;
  return {
    ...state,
    chapterFurthest: { ...state.chapterFurthest, [at]: Math.max(prev, chunk) },
    finishedChapters: finishes ? [...(state.finishedChapters ?? []), at].sort((a, b) => a - b) : state.finishedChapters,
  };
}

export function finishByReading<S extends ChapterProgress & ReadingState>(state: S, chapters: Span[]): S {
  if (state.lastBlockSize === 0) return state;
  const { chunk, offset } = nextStart(state);
  if (offset !== 0) return state;
  const at = chapters.findIndex((c) => c.lastChunk === chunk - 1);
  if (at < 0 || (state.chapterFurthest?.[at] ?? -1) < chapters[at].lastChunk) return state;
  return advanceChapter(state, chapters, chapters[at].lastChunk, true);
}

export function pdfPageChunk(chapter: Span, page: number, pages: number): number {
  if (pages <= 0 || page <= 0) return -1;
  if (page >= pages) return chapter.lastChunk;
  const passages = chapter.lastChunk - chapter.firstChunk + 1;
  const read = Math.round((page / pages) * passages);
  return read > 0 ? chapter.firstChunk + read - 1 : -1;
}

export function chunkPdfPage(chapter: Span, chunk: number, pages: number): number {
  if (pages <= 0 || chunk < chapter.firstChunk || chunk > chapter.lastChunk) return -1;
  const passages = chapter.lastChunk - chapter.firstChunk + 1;
  return Math.min(pages, Math.max(1, Math.ceil(((chunk - chapter.firstChunk + 0.5) / passages) * pages)));
}

export function chapterRecords(state: ChapterProgress, chapters: Span[]): { index: number; furthest: number; finished: boolean }[] {
  const finished = new Set(state.finishedChapters ?? []);
  return chapters.flatMap((c, index) => {
    const at = state.chapterFurthest?.[index];
    if (at === undefined && !finished.has(index)) return [];
    const furthest = finished.has(index) ? c.lastChunk : Math.min(at ?? c.firstChunk, c.lastChunk);
    return [{ index, furthest: furthest - c.firstChunk + 1, finished: finished.has(index) }];
  });
}
