export interface MapNode {
  label: string;
  children?: MapNode[];
}

export interface KeyWord {
  term: string;
  meaning: string;
}

export interface QuizItem {
  q: string;
  a: string;
  options?: string[];
  correct?: number;
}

export interface LessonNotes {
  points: string[];
  words: KeyWord[];
  map: MapNode;
  quiz: QuizItem[];
}

export interface NotesFile {
  lessons: LessonNotes[];
}

const text = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null;

function mapNode(v: unknown, depth: number): MapNode | null {
  const o = v as { label?: unknown; children?: unknown } | null;
  const label = text(o?.label, 80);
  if (!label) return null;
  if (depth >= 2 || !Array.isArray(o?.children)) return { label };
  const children = o.children.slice(0, 7).map((c) => mapNode(c, depth + 1)).filter((c): c is MapNode => c !== null);
  return children.length ? { label, children } : { label };
}

export function cleanNotes(v: unknown): LessonNotes | null {
  const o = v as Record<string, unknown> | null;
  if (!o || typeof o !== "object") return null;
  const points = Array.isArray(o.points) ? o.points.map((p) => text(p, 300)).filter((p): p is string => !!p).slice(0, 8) : [];
  const words = Array.isArray(o.words)
    ? o.words
        .map((w) => {
          const term = text((w as KeyWord)?.term, 60);
          const meaning = text((w as KeyWord)?.meaning, 240);
          return term && meaning ? { term, meaning } : null;
        })
        .filter((w): w is KeyWord => w !== null)
        .slice(0, 8)
    : [];
  const quiz = cleanQuiz(o.quiz, 5);
  const map = mapNode(o.map, 0);
  if (!points.length || !map) return null;
  return { points, words, map, quiz };
}

export function cleanQuiz(raw: unknown, max: number): (QuizItem & { chapter?: number })[] {
  return Array.isArray(raw)
    ? raw
        .map((x) => {
          const q = text((x as QuizItem)?.q, 240);
          const a = text((x as QuizItem)?.a, 300);
          if (!q || !a) return null;
          const raw = (x as QuizItem).options;
          const options = Array.isArray(raw) ? raw.map((o) => text(o, 80)).filter((o): o is string => !!o) : [];
          const correct = (x as QuizItem).correct;
          const valid = options.length >= 2 && options.length <= 5 && new Set(options).size === options.length && Number.isInteger(correct) && correct! >= 0 && correct! < options.length;
          const item: QuizItem & { chapter?: number } = valid ? { q, a, options, correct } : { q, a };
          const chapter = Number((x as { chapter?: unknown }).chapter);
          if (Number.isInteger(chapter) && chapter >= 0) item.chapter = chapter;
          return item;
        })
        .filter((x): x is QuizItem & { chapter?: number } => x !== null)
        .slice(0, max)
    : [];
}

function mapLabels(node: MapNode): string[] {
  return [node.label, ...(node.children ?? []).flatMap(mapLabels)];
}

export function notesLines(n: LessonNotes): string[] {
  return [
    ...n.points,
    ...n.words.flatMap((w) => [w.term, w.meaning]),
    ...mapLabels(n.map),
    ...n.quiz.flatMap((x) => [x.q, x.a, ...(x.options ?? [])]),
  ];
}

export function fillNotes(n: LessonNotes, lines: string[]): LessonNotes {
  let i = 0;
  const take = () => lines[i++];
  const fillMap = (node: MapNode): MapNode => {
    const label = take();
    return node.children ? { label, children: node.children.map(fillMap) } : { label };
  };
  return {
    points: n.points.map(take),
    words: n.words.map(() => ({ term: take(), meaning: take() })),
    map: fillMap(n.map),
    quiz: n.quiz.map((x) => {
      const q = take();
      const a = take();
      return x.options ? { q, a, options: x.options.map(take), correct: x.correct } : { q, a };
    }),
  };
}

export function parseNumbered(reply: string, count: number): (string | null)[] {
  const out: (string | null)[] = Array.from({ length: count }, () => null);
  for (const line of reply.split("\n")) {
    const m = /^\s*(\d{1,3})[.)]\s*(.+?)\s*$/.exec(line);
    if (!m) continue;
    const k = Number(m[1]) - 1;
    const text = m[2].replace(/^(?:N|\d{1,3})[.)]\s*/, "").replace(/^"(.*)"$/, "$1").trim();
    if (k >= 0 && k < count && !out[k] && text) out[k] = text.slice(0, 300);
  }
  return out;
}
