export interface Span {
  start: number;
  end: number;
}

const ABBREVIATION = /\b(Mr|Mrs|Ms|Dr|St|Mt|Jr|Sr|vs|etc|i\.e|e\.g)\.$/i;
const CLOSERS = /[.!?।॥"'”’)\]_]/;
const METERS =
  "చ|ఉ|వ|క|కం|సీ|తే|గీ|ఆ|మ|శా|త|స్ర|ద్వి|శ్లో|ఉత్సా|పం|మత్త|మత్తే|తరళ|సుగంధి|మాలి|లయగ్రా|ఆ\\.?వె|తే\\.?గీ|మ\\.?కో|మత్తకో|క\\.?ద|గద్య|దం";
export const METER_LABEL = new RegExp(`^(?:${METERS})\\.$`);
const LEADING_METER = new RegExp(`^\\s*(?:${METERS})\\.$`);
const TERMINATORS = new Set([".", "!", "?", "।", "॥"]);

export function sentenceSpans(text: string): Span[] {
  const spans: Span[] = [];
  const push = (from: number, to: number) => {
    let s = from;
    while (s < to && /\s/.test(text[s])) s++;
    let e = to;
    while (e > s && /\s/.test(text[e - 1])) e--;
    if (e > s) spans.push({ start: s, end: e });
  };

  let start = 0;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\n") {
      push(start, i);
      i += text[i + 1] === "\n" ? 2 : 1;
      start = i;
      continue;
    }
    if (TERMINATORS.has(ch)) {
      let j = i + 1;
      while (j < text.length && CLOSERS.test(text[j])) j++;
      const atBoundary = j >= text.length || /\s/.test(text[j]);
      const head = text.slice(start, i + 1);
      if (atBoundary && !(ch === "." && (ABBREVIATION.test(head) || LEADING_METER.test(head)))) {
        push(start, j);
        start = j;
      }
      i = j;
      continue;
    }
    i++;
  }
  push(start, text.length);
  return spans;
}

export function spanAt(spans: Span[], position: number): Span | null {
  if (spans.length === 0) return null;
  for (const span of spans) if (position < span.end) return span;
  return spans[spans.length - 1];
}

export function sentenceStartAtOrBefore(text: string, offset: number): number {
  let best = 0;
  for (const span of sentenceSpans(text)) {
    if (span.start <= offset) best = span.start;
    else break;
  }
  return best;
}
