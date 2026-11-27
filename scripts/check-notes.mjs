import { readFileSync } from "node:fs";

const fail = [];
for (const id of process.argv.slice(2)) {
  const lessons = readFileSync(`data/${id}.txt`, "utf8").split("\n").filter((l) => l.startsWith("# ")).length;
  let notes;
  try {
    notes = JSON.parse(readFileSync(`data/${id}.notes.json`, "utf8"));
  } catch (e) {
    fail.push(`${id}: ${e.message}`);
    continue;
  }
  const list = notes.lessons ?? [];
  if (list.length !== lessons) fail.push(`${id}: ${list.length} lessons in notes, ${lessons} in the book`);
  list.forEach((l, i) => {
    const at = `${id} lesson ${i + 1}`;
    if (!Array.isArray(l.points) || l.points.length < 3 || l.points.length > 7) fail.push(`${at}: 3-7 points`);
    if (!Array.isArray(l.words) || l.words.length < 2 || l.words.length > 7) fail.push(`${at}: 2-7 words`);
    for (const w of l.words ?? []) if (!w.term || !w.meaning || w.meaning.length > 240) fail.push(`${at}: bad word ${JSON.stringify(w)}`);
    if (!Array.isArray(l.quiz) || l.quiz.length !== 3) fail.push(`${at}: exactly 3 quiz items`);
    for (const x of l.quiz ?? []) if (!x.q || !x.a || x.q.length > 240 || x.a.length > 300) fail.push(`${at}: bad quiz item`);
    const branches = l.map?.children ?? [];
    if (!l.map?.label || branches.length < 3 || branches.length > 6) fail.push(`${at}: map needs a label and 3-6 branches`);
    for (const b of branches) {
      if (!b.label || b.label.length > 40) fail.push(`${at}: branch label 1-40 chars: ${b.label}`);
      for (const c of b.children ?? []) if (!c.label || c.label.length > 48 || c.children) fail.push(`${at}: leaf 1-48 chars, no deeper: ${c.label}`);
      if ((b.children ?? []).length > 3) fail.push(`${at}: at most 3 leaves per branch`);
    }
    for (const p of l.points ?? []) if (p.length > 300) fail.push(`${at}: point too long`);
  });
}
console.log(fail.length ? fail.join("\n") : "ok");
process.exit(fail.length ? 1 : 0);
