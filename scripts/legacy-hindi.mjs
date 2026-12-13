// NCERT's Hindi PDFs use Kruti Dev / Walkman-Chanakya fonts; their extracted text is Latin letters, not Devanagari.
import { existsSync, readFileSync } from "node:fs";

const PAIRS = [
  ["ñ", "॰"], ["Q+Z", "QZ+"], ["sas", "sa"], ["aa", "a"], [")Z", "र्द्ध"], ["ZZ", "Z"], ["‘", "\""], ["’", "\""], ["“", "'"], ["”k", "ज"], ["”", "'"],
  ["å", "०"], ["ƒ", "१"], ["„", "२"], ["…", "३"], ["†", "४"], ["‡", "५"], ["ˆ", "६"], ["‰", "७"], ["Š", "८"], ["‹", "९"],
  ["¶+", "फ़्"], ["d+", "क़"], ["[+k", "ख़"], ["[+", "ख़्"], ["x+", "ग़"], ["T+", "ज़्"], ["t+", "ज़"], ["M+", "ड़"], ["<+", "ढ़"], ["Q+", "फ़"], [";+", "य़"], ["j+", "ऱ"], ["u+", "ऩ"],
  ["mQ", "ऊ"], ["iQ", "फ"], ["Ùk", "त्त"], ["Ù", "त्त्"], ["ä", "क्त"], ["–", "दृ"], ["—", "कृ"], ["é", "न्न"], ["™", "न्न्"], ["=kk", "=k"], ["f=k", "f="],
  ["à", "ह्न"], ["á", "ह्य"], ["â", "हृ"], ["ã", "ह्म"], ["ºz", "ह्र"], ["º", "ह्"], ["í", "द्द"], ["{k", "क्ष"], ["{", "क्ष्"], ["=", "त्र"], ["«", "त्र्"],
  ["Nî", "छ्य"], ["Vî", "ट्य"], ["Bî", "ठ्य"], ["Mî", "ड्य"], ["<î", "ढ्य"], ["|", "द्य"], ["K", "ज्ञ"], ["}", "द्व"], ["J", "श्र"], ["Vª", "ट्र"], ["Mª", "ड्र"], ["<ª", "ढ्र"], ["Nª", "छ्र"],
  ["Ø", "क्र"], ["Ý", "फ्र"], ["nzZ", "र्द्र"], ["æ", "द्र"], ["ç", "प्र"], ["Á", "प्र"], ["xz", "ग्र"], ["#", "रु"], [":", "रू"], ["¼", "द्ध"],
  ["v‚", "ऑ"], ["vks", "ओ"], ["vkS", "औ"], ["vk", "आ"], ["v", "अ"], ["b±", "ईं"], ["Ã", "ई"], ["bZ", "ई"], ["b", "इ"], ["m", "उ"], ["Å", "ऊ"], [",s", "ऐ"], [",", "ए"], ["_", "ऋ"],
  ["ô", "क्क"], ["d", "क"], ["Dk", "क"], ["D", "क्"], ["[k", "ख"], ["[", "ख्"], ["x", "ग"], ["Xk", "ग"], ["X", "ग्"], ["Ä", "घ"], ["?k", "घ"], ["?", "घ्"], ["³", "ङ"],
  ["pkS", "चै"], ["p", "च"], ["Pk", "च"], ["P", "च्"], ["N", "छ"], ["t", "ज"], ["Tk", "ज"], ["T", "ज्"], [">", "झ"], ["÷", "झ्"], ["¥", "ञ"],
  ["ê", "ट्ट"], ["ë", "ट्ठ"], ["V", "ट"], ["B", "ठ"], ["ì", "ड्ड"], ["ï", "ड्ढ"], ["M", "ड"], ["<", "ढ"], [".k", "ण"], [".", "ण्"],
  ["r", "त"], ["Rk", "त"], ["R", "त्"], ["Fk", "थ"], ["F", "थ्"], [")", "द्ध"], ["n", "द"], ["èk", "ध"], ["/", "ध"], ["è", "ध्"], ["u", "न"], ["Uk", "न"], ["U", "न्"],
  ["i", "प"], ["Ik", "प"], ["I", "प्"], ["Q", "फ"], ["¶", "फ्"], ["c", "ब"], ["Ck", "ब"], ["C", "ब्"], ["Hk", "भ"], ["H", "भ्"], ["e", "म"], ["Ek", "म"], ["E", "म्"],
  [";", "य"], ["¸", "य्"], ["j", "र"], ["y", "ल"], ["Yk", "ल"], ["Y", "ल्"], ["G", "ळ"], ["o", "व"], ["Ok", "व"], ["O", "व्"],
  ["'k", "श"], ["'", "श्"], ["\"k", "ष"], ["\"", "ष्"], ["l", "स"], ["Lk", "स"], ["L", "स्"], ["g", "ह"], ["È", "ीं"], ["z", "्र"],
  ["Ì", "द्द"], ["Í", "ट्ट"], ["Î", "ट्ठ"], ["Ï", "ड्ड"], ["Ñ", "कृ"], ["Ò", "भ"], ["Ó", "्य"], ["Ô", "ड्ढ"], ["Ö", "झ्"], ["Ük", "श"], ["Ü", "श्"],
  ["‚", "ॉ"], ["ks", "ो"], ["kS", "ौ"], ["k", "ा"], ["h", "ी"], ["q", "ु"], ["w", "ू"], ["`", "ृ"], ["s", "े"], ["S", "ै"], ["a", "ं"], ["¡", "ँ"], ["%", "ः"], ["W", "ॅ"],
  ["•", "ऽ"], ["·", "ऽ"], ["~", "्"], ["+", "़"], ["\\", "?"], ["^", "‘"], ["*", "’"], ["Þ", "“"], ["ß", "”"], ["¾", "="], ["A", "।"], ["-", "."], ["&", "-"], ["Œ", "॰"], ["]", ","], ["@", "/"],
];
const TIDY = [["ँा", "ाँ"], ["्ा", ""], ["ाे", "ो"], ["ाै", "ौ"], ["अो", "ओ"], ["अा", "आ"], ["आै", "औ"], ["ॅा", "ॉ"], ["ाॅ", "ॉ"], ["््", "्"]];
const MATRAS = new Set([..."ािीुूृेैोौंःँॅ"]);
const CONSONANT = /[\u0915-\u0939\u0958-\u095F]/;

function reorder(s) {
  let out = s;
  let at = out.indexOf("f");
  while (at !== -1) {
    let end = at + 2;
    if (out[at + 1] === "ॆ") {
      out = out.slice(0, at) + out.slice(at + 2);
      out = out.slice(0, at + 1) + "िॆ" + out.slice(at + 1);
    } else if (!CONSONANT.test(out[at + 1] ?? "")) {
      out = out.slice(0, at) + "ि" + out.slice(at + 1);
    } else {
      while (out[end] === "़") end++;
      while (out[end] === "्" && CONSONANT.test(out[end + 1] ?? "")) end += 2;
      out = out.slice(0, at) + out.slice(at + 1, end) + "ि" + out.slice(end);
    }
    at = out.indexOf("f");
  }
  at = out.indexOf("Z");
  while (at !== -1) {
    let start = at - 1;
    while (start > 0 && MATRAS.has(out[start])) start--;
    while (start > 1 && out[start - 1] === "्") start -= 2;
    out = out.slice(0, start) + "र्" + out.slice(start, at) + out.slice(at + 1);
    at = out.indexOf("Z", start + 2);
  }
  return out;
}

function convertRun(run) {
  let s = run
    .replace(/±/g, "Zं")
    .replace(/Æ/g, "र्f")
    .replace(/o([qwsSa¡`]*)Q/g, "d$1")
    .replace(/¯/g, "fॆ");
  for (const [from, to] of PAIRS) s = s.split(from).join(to);
  s = reorder(s);
  for (const [from, to] of TIDY) s = s.split(from).join(to);
  return s.replace(/िॆ/g, "िं");
}

const DICT = existsSync("/usr/share/dict/words")
  ? new Set(readFileSync("/usr/share/dict/words", "utf8").split("\n").filter((w) => w.length >= 3).map((w) => w.toLowerCase()))
  : new Set();
const isEnglish = (word) => /^[A-Za-z]{3,}$/.test(word) && /^[A-Z]?[a-z]+$|^[A-Z]+$/.test(word) && DICT.has(word.toLowerCase()) && !/^(?:esa|dks|vkSj|gSa|Fkk|Fks|Hkh)$/.test(word);

export function legacyToUnicode(text) {
  return text.replace(/[^\s()]+/g, (token) => {
    if (/^[0-9.,:;()\-–—%]+$/.test(token) || /[ऀ-ॿ]/.test(token)) return token;
    const bare = token.replace(/^[("'“‘]+|[)"'”’.,;:!?]+$/g, "");
    if (isEnglish(bare)) return token;
    return convertRun(token);
  });
}

export const devanagariShare = (text) => {
  const deva = (text.match(/[ऀ-ॿ]/g) ?? []).length;
  const letters = (text.match(/[A-Za-zऀ-ॿ]/g) ?? []).length;
  return letters ? deva / letters : 0;
};

if (process.argv[1]?.endsWith("legacy-hindi.mjs") && process.argv[2] === "--apply") {
  const pg = (await import("pg")).default;
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined });
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("create table if not exists chapters_legacy_backup as select book_id, number, title, text from chapters where false");
    const { rows } = await client.query(
      "select ch.book_id, ch.number, ch.title, ch.text from chapters ch join books b on b.id = ch.book_id where b.medium = 'Hindi'",
    );
    const books = new Set();
    let changed = 0;
    for (const r of rows) {
      if (devanagariShare(r.text) >= 0.5) continue;
      const text = legacyToUnicode(r.text);
      const title = r.title && devanagariShare(r.title) < 0.5 ? legacyToUnicode(r.title) : r.title;
      if (devanagariShare(text) < 0.5) continue;
      await client.query(
        "insert into chapters_legacy_backup (book_id, number, title, text) select $1, $2, $3, $4 where not exists (select 1 from chapters_legacy_backup where book_id = $1 and number = $2)",
        [r.book_id, r.number, r.title, r.text],
      );
      await client.query("update chapters set text = $3, title = $4 where book_id = $1 and number = $2", [r.book_id, r.number, text, title]);
      books.add(r.book_id);
      changed++;
    }
    if (books.size) await client.query("update books set updated_at = now() where id = any($1)", [[...books]]);
    await client.query("commit");
    console.log(`converted ${changed} chapters in ${books.size} books`);
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}
