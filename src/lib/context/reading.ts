import { nextStart, type ReadingState } from "../book/tools";

export function nextStartsChapter(state: ReadingState, chapters: { firstChunk: number }[]): boolean {
  const { chunk, offset } = nextStart(state);
  return offset === 0 && chapters.some((c) => c.firstChunk === chunk);
}
