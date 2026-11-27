import type { Span } from "./sentences";

export interface Segment {
  text: string;
  sentence: boolean;
  word: boolean;
  from: boolean;
}

export interface SegmentRanges {
  sentence?: Span | null;
  word?: Span | null;
  from?: Span | null;
}

const KINDS = ["sentence", "word", "from"] as const;

export function segmentItem(text: string, offset: number, ranges: SegmentRanges): Segment[] {
  const end = offset + text.length;
  const cuts = new Set([0, text.length]);
  for (const kind of KINDS) {
    const r = ranges[kind];
    if (!r || r.end <= offset || r.start >= end || r.end <= r.start) continue;
    cuts.add(Math.max(r.start, offset) - offset);
    cuts.add(Math.min(r.end, end) - offset);
  }
  const points = [...cuts].sort((a, b) => a - b);
  const inside = (r: Span | null | undefined, at: number) => !!r && at >= r.start && at < r.end;

  const segments: Segment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const at = offset + points[i];
    const seg: Segment = {
      text: text.slice(points[i], points[i + 1]),
      sentence: inside(ranges.sentence, at),
      word: inside(ranges.word, at),
      from: inside(ranges.from, at),
    };
    const prev = segments[segments.length - 1];
    if (prev && KINDS.every((k) => prev[k] === seg[k])) prev.text += seg.text;
    else segments.push(seg);
  }
  return segments.length ? segments : [{ text, sentence: false, word: false, from: false }];
}
