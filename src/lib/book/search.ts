import type { Chunk, Passage } from "./types";

const STOPWORDS = new Set(
  "a an and are as at be but by did do does for from had has have he her his how i in is it its me my of on or she so that the their them then there they this to was we were what when where which who why will with you your about tell said say".split(
    " ",
  ),
);

const TELUGU_STOPWORDS = new Set(
  "మరియు మఱియు కూడా కూడ అని అనే అది ఇది అవి ఇవి ఒక ఒకటి వారు వాడు ఆమె అతను అతడు నేను నీవు నువ్వు మీరు మేము మనం తాను కాని కానీ లేదా ఏమి ఏమిటి ఎవరు ఎక్కడ ఎప్పుడు ఎందుకు ఎలా ఏది గురించి చెప్పు చెప్పండి చెప్పెను ఉంది ఉన్నది ఉన్నాడు ఉండెను అయిన యొక్క నుండి అంటే అట్లు ఇట్లు అప్పుడు అంత ఇంక యీ".split(
    " ",
  ),
);
const TELUGU_SUFFIXES = [
  "యొక్క", "నుండి", "గురించి", "కొరకు", "కోసం", "యందు", "అందు", "వలన", "చేత", "తోడ", "లోని", "నకు", "నికి",
  "యును", "ంబులు", "ంబున", "మున", "ములు", "ంబు", "లో", "తో", "చే", "కై", "పై", "కు", "కి", "యు", "యే", "ము", "ం", "లు", "ల", "డు", "డి", "ని", "ను",
].sort((a, b) => b.length - a.length);
const SHORT_VOWEL_OR_CONSONANT = /[\u0C15-\u0C39\u0C3F\u0C41]$/;

const K1 = 1.4;
const B = 0.75;

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[\u200C\u200D\u0C01]/g, "")
    .replace(/[’']s(?![\p{L}\p{N}])/gu, "")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t) && !TELUGU_STOPWORDS.has(t))
    .map(stem);
}

function aksharas(t: string): number {
  return t.replace(/\u0C4D[\u0C15-\u0C39]/g, "").replace(/\p{M}/gu, "").length;
}

export function teluguStem(word: string): string {
  let t = word;
  for (let round = 0; round < 3; round++) {
    const suffix = TELUGU_SUFFIXES.find((s) => {
      if (!t.endsWith(s)) return false;
      const rest = t.slice(0, -s.length);
      if (s === "లు" && !SHORT_VOWEL_OR_CONSONANT.test(rest)) return false;
      if (s === "ల" && !rest.endsWith("\u0C41")) return false;
      return aksharas(rest) >= 2 && !rest.endsWith("\u0C4D");
    });
    if (!suffix) break;
    t = t.slice(0, -suffix.length);
  }
  return t;
}

function stem(t: string): string {
  if (/^[\u0C00-\u0C7F]+$/.test(t)) return teluguStem(t);
  if (!/^[a-z]+$/.test(t)) return t;
  if (t.length > 5 && t.endsWith("ing")) return t.slice(0, -3);
  if (t.length > 4 && t.endsWith("ed")) return t.slice(0, -2);
  if (t.length > 3 && t.endsWith("es")) return t.slice(0, -2);
  if (t.length > 3 && t.endsWith("s") && !t.endsWith("ss")) return t.slice(0, -1);
  return t;
}

export interface SearchIndex {
  chunks: Chunk[];
  termFreqs: Map<string, number>[];
  docFreq: Map<string, number>;
  lengths: number[];
  avgLength: number;
}

export function buildIndex(chunks: Chunk[]): SearchIndex {
  const termFreqs: Map<string, number>[] = [];
  const docFreq = new Map<string, number>();
  const lengths: number[] = [];

  for (const chunk of chunks) {
    const tokens = tokenize(chunk.text);
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    for (const t of tf.keys()) docFreq.set(t, (docFreq.get(t) ?? 0) + 1);
    termFreqs.push(tf);
    lengths.push(tokens.length);
  }

  const total = lengths.reduce((a, b) => a + b, 0);
  return { chunks, termFreqs, docFreq, lengths, avgLength: total / Math.max(1, chunks.length) };
}

export interface SearchOptions {
  limit?: number;
  maxChunkIndex?: number;
  chapterIndex?: number;
}

export function search(index: SearchIndex, query: string, opts: SearchOptions = {}): Passage[] {
  const { limit = 4, maxChunkIndex, chapterIndex } = opts;
  const terms = [...new Set(tokenize(query))];
  if (terms.length === 0) return [];

  const n = index.chunks.length;
  const scored: Passage[] = [];

  for (let i = 0; i < n; i++) {
    const chunk = index.chunks[i];
    if (maxChunkIndex !== undefined && chunk.index > maxChunkIndex) continue;
    if (chapterIndex !== undefined && chunk.chapterIndex !== chapterIndex) continue;

    let score = 0;
    for (const term of terms) {
      const tf = index.termFreqs[i].get(term);
      if (!tf) continue;
      const df = index.docFreq.get(term) ?? 0;
      const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
      const norm = tf + K1 * (1 - B + (B * index.lengths[i]) / index.avgLength);
      score += (idf * tf * (K1 + 1)) / norm;
    }
    if (score > 0) {
      scored.push({
        chunkIndex: chunk.index,
        chapterIndex: chunk.chapterIndex,
        chapterTitle: chunk.chapterTitle,
        text: chunk.text,
        score: Number(score.toFixed(3)),
      });
    }
  }

  return scored.sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, limit);
}
