export interface Piece {
  text: string;
  hit: boolean;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function termsOf(query: string): string[] {
  return [...new Set(query.toLowerCase().split(/\s+/).filter((t) => t.length > 1))];
}

const stem = (t: string) => (t.length > 4 ? t.replace(/(ing|es|ed|e|s)$/, "") : t);

export function snippet(text: string, query: string, width = 200): Piece[] {
  const terms = termsOf(query);
  const flat = text.replace(/\s+/g, " ").trim();
  if (terms.length === 0) return [{ text: flat, hit: false }];
  const source = terms.map((t) => `${escape(stem(t))}\\p{L}*`).join("|");
  const re = new RegExp(`(${source})`, "giu");
  const test = new RegExp(`^(?:${source})$`, "iu");
  const first = flat.search(re);
  let from = 0;
  let to = flat.length;
  if (first >= 0 && flat.length > width) {
    from = Math.max(0, first - Math.floor(width / 3));
    to = Math.min(flat.length, from + width);
    from = Math.max(0, to - width);
    const space = flat.indexOf(" ", from);
    if (from > 0 && space >= 0 && space < first) from = space + 1;
  }
  const body = `${from > 0 ? "… " : ""}${flat.slice(from, to)}${to < flat.length ? " …" : ""}`;
  return body
    .split(re)
    .filter(Boolean)
    .map((part) => ({ text: part, hit: test.test(part) }));
}
