#!/usr/bin/env node
// Usage: node scripts/import-ncert.mjs [--base http://localhost:3211] [--only jesc1,jemh1]
import { readFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const base = opt("base", "http://localhost:3211");
const only = opt("only", "")?.split(",").filter(Boolean);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

const codes = [...readFileSync(path.join(root, "src/lib/ncert/catalog.ts"), "utf8").matchAll(/book\("([a-z0-9]+)"/g)].map((m) => m[1]);
const wanted = only?.length ? codes.filter((c) => only.includes(c)) : codes;

function complete() {
  try {
    const entries = JSON.parse(readFileSync(path.join(root, "data/uploads/index.json"), "utf8"));
    return new Set(entries.filter((e) => e.ncert && e.complete).map((e) => e.ncert));
  } catch {
    return new Set();
  }
}

function importToken() {
  if (process.env.IMPORT_TOKEN) return process.env.IMPORT_TOKEN;
  try {
    const line = readFileSync(path.join(root, ".env.local"), "utf8")
      .split("\n")
      .find((l) => l.startsWith("IMPORT_TOKEN="));
    return line ? line.slice("IMPORT_TOKEN=".length).trim().replace(/^["']|["']$/g, "") : "";
  } catch {
    return "";
  }
}

const token = importToken();
if (!token) {
  console.error("Set IMPORT_TOKEN (16+ characters) in .env.local, restart the app, then run this again.");
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function importBook(code) {
  const res = await fetch(`${base}/api/ncert/import`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: base, "x-import-token": token },
    body: JSON.stringify({ code }),
  });
  if (!res.ok || !res.body) return { ok: false, message: `HTTP ${res.status}` };
  let last = null;
  let buffer = "";
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) if (line.trim()) last = JSON.parse(line);
  }
  if (last?.type === "done") return { ok: true, complete: last.complete, chapters: last.chapters };
  return { ok: false, message: last?.message ?? "no result" };
}

const done = complete();
const todo = wanted.filter((c) => !done.has(c));
console.log(`${wanted.length} books, ${wanted.length - todo.length} already complete, ${todo.length} to import`);

const failed = [];
for (const [i, code] of todo.entries()) {
  let result;
  const waits = [120_000, 300_000, 600_000];
  for (let attempt = 0; attempt <= waits.length; attempt++) {
    result = await importBook(code).catch((e) => ({ ok: false, message: e.message }));
    if (result.ok && result.complete) break;
    if (attempt < waits.length) await sleep(waits[attempt]);
  }
  const status = result.ok ? `${result.chapters} chapters${result.complete ? "" : ", partial"}` : `failed: ${result.message}`;
  console.log(`[${i + 1}/${todo.length}] ${code}: ${status}`);
  if (!result.ok || !result.complete) failed.push(code);
  await sleep(5_000);
}
console.log(failed.length ? `Not complete: ${failed.join(",")}` : "All books complete.");
