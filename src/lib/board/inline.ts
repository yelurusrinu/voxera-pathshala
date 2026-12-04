export interface InlineSegment {
  math: boolean;
  text: string;
}

export function splitInline(text: string): InlineSegment[] {
  return text
    .split(/\$([^$]+)\$/)
    .map((t, i) => ({ math: i % 2 === 1, text: t }))
    .filter((s) => s.text !== "");
}
