export interface Block {
  level: number;
  text: string;
}

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  laquo: "«",
  raquo: "»",
  shy: "",
  copy: "©",
  eacute: "é",
  egrave: "è",
  aacute: "á",
  agrave: "à",
  ccedil: "ç",
  uuml: "ü",
  ouml: "ö",
  auml: "ä",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    }
    return NAMED[body.toLowerCase()] ?? m;
  });
}

const BLOCK = new Set([
  "p", "div", "section", "article", "blockquote", "li", "ul", "ol", "dd", "dt", "pre", "tr", "table",
  "figcaption", "header", "footer", "aside", "hr", "br", "h1", "h2", "h3", "h4", "h5", "h6",
]);
const SKIP = new Set(["script", "style", "sup", "head", "title", "svg", "math"]);

export function htmlBlocks(html: string): Block[] {
  const src = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<\?[\s\S]*?\?>|<![^>]*>/g, "")
    .replace(/<(?=[^a-zA-Z/])/g, "&lt;");
  const blocks: Block[] = [];
  let buf = "";
  let heading = 0;
  let skip = 0;
  const flush = (level: number) => {
    const text = decodeEntities(buf).replace(/\s+/g, " ").trim();
    if (text) blocks.push({ level, text });
    buf = "";
  };

  const token = /<(\/?)([a-zA-Z][\w:-]*)[^>]*?(\/?)>|([^<]+)/g;
  for (let m; (m = token.exec(src)); ) {
    if (m[4] !== undefined) {
      if (!skip) buf += m[4];
      continue;
    }
    const closing = m[1] === "/";
    const tag = m[2].toLowerCase().replace(/^\w+:/, "");
    const selfClosing = m[3] === "/";
    if (SKIP.has(tag)) {
      if (!selfClosing) skip = Math.max(0, skip + (closing ? -1 : 1));
      continue;
    }
    if (skip || !BLOCK.has(tag)) continue;
    const h = /^h([1-6])$/.exec(tag);
    if (h) {
      if (!closing) {
        flush(heading);
        heading = Number(h[1]);
      } else {
        flush(heading);
        heading = 0;
      }
    } else if (tag === "br" && heading) {
      buf += " ";
    } else {
      flush(heading);
    }
  }
  flush(heading);
  return blocks;
}
