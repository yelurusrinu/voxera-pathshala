#!/usr/bin/env python3
"""Offline Gemini passes over the Telugu books.

    python3 scripts/telugu-gemini.py fix        # OCR cleanup of bharata-neeti-kathalu, rewrites data/<id>.txt
    python3 scripts/telugu-gemini.py meanings   # prose meaning per verse -> data/<id>.meanings.json

Results are cached in data/, so reruns only send what is missing; stop on the daily quota and rerun later.
--offline applies the caches without calling the API. Run fix before meanings:
meanings are keyed by the verse text after cleanup. scripts/fetch-telugu.py reapplies the fixes on refetch.
"""

import argparse
import hashlib
import importlib.util
import json
import os
import re
import sys
import threading
import time
import unicodedata
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from difflib import SequenceMatcher

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODEL = "gemini-3.5-flash"
URL = f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent"
DELAY = 4.0
# The key is on the free tier: 20 requests/day (429 "per day", seen 2026-11-24), so batches are large.
# One 8-paragraph proofreading request took ~4 min (2.8k output tokens), hence a few in flight.
WORKERS = 3
MAX_CHANGE = 0.15
MAX_LENGTH_CHANGE = 0.10
VERSE_BOOKS = ["bharata-neeti-kathalu", "arya-katha-nidhi"]
OCR_BOOKS = ["bharata-neeti-kathalu"]

_spec = importlib.util.spec_from_file_location("fetch_telugu", os.path.join(ROOT, "scripts", "fetch-telugu.py"))
fetch_telugu = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(fetch_telugu)
para_key = fetch_telugu.para_key

# Must stay identical to METERS in src/lib/book/sentences.ts.
METERS = "చ|ఉ|వ|క|కం|సీ|తే|గీ|ఆ|మ|శా|త|స్ర|ద్వి|శ్లో|ఉత్సా|పం|మత్త|మత్తే|తరళ|సుగంధి|మాలి|లయగ్రా|ఆ\\.?వె|తే\\.?గీ|మ\\.?కో|మత్తకో|క\\.?ద|గద్య|దం"
METER_LABEL = re.compile(f"^(?:{METERS})\\.$")
MAX_POEM_LINES = 40

usage = {"requests": 0, "prompt": 0, "output": 0, "thoughts": 0}
_last = [0.0]
_lock = threading.Lock()
_out_of_quota = threading.Event()
OFFLINE = [False]


def api_key() -> str:
    with open(os.path.join(ROOT, ".env.local"), encoding="utf-8") as f:
        for line in f:
            m = re.match(r"\s*GEMINI_API_KEY\s*=\s*(.+?)\s*$", line)
            if m:
                return m.group(1).strip("\"'")
    raise SystemExit("GEMINI_API_KEY missing from .env.local")


def gemini(prompt: str, schema: dict) -> list:
    body = json.dumps({
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {
            "responseMimeType": "application/json",
            "responseSchema": schema,
            "temperature": 0.2,
            "thinkingConfig": {"thinkingLevel": "low"},
        },
    }).encode()
    headers = {"content-type": "application/json", "x-goog-api-key": api_key()}
    for attempt in range(6):
        if _out_of_quota.is_set() or OFFLINE[0]:
            raise RuntimeError("no API calls (offline or daily quota used up)")
        with _lock:
            wait = DELAY - (time.time() - _last[0])
            if wait > 0:
                time.sleep(wait)
            _last[0] = time.time()
        try:
            with urllib.request.urlopen(urllib.request.Request(URL, body, headers), timeout=900) as r:
                data = json.loads(r.read())
            meta = data.get("usageMetadata", {})
            with _lock:
                usage["requests"] += 1
                usage["prompt"] += meta.get("promptTokenCount", 0)
                usage["output"] += meta.get("candidatesTokenCount", 0)
                usage["thoughts"] += meta.get("thoughtsTokenCount", 0)
            text = "".join(p.get("text", "") for p in data["candidates"][0]["content"]["parts"])
            return json.loads(text)
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", "replace")
            if e.code == 429 and "per day" in detail:
                _out_of_quota.set()
                raise RuntimeError("daily quota used up")
            if e.code not in (429, 500, 502, 503, 504):
                raise RuntimeError(f"gemini HTTP {e.code}: {detail[:300]}")
            print(f"retrying after HTTP {e.code}", file=sys.stderr)
        except (urllib.error.URLError, TimeoutError, KeyError, json.JSONDecodeError) as e:
            print("retrying after", type(e).__name__, file=sys.stderr)
        time.sleep(20 * (attempt + 1))
    raise RuntimeError("gemini: giving up")


def run_batches(batches_, ask):
    if OFFLINE[0]:
        return
    with ThreadPoolExecutor(WORKERS) as pool:
        futures = {pool.submit(ask, b): b for b in batches_}
        for f in as_completed(futures):
            try:
                yield futures[f], f.result()
            except RuntimeError as e:
                print(f"batch skipped ({e}); rerun to retry it", file=sys.stderr)


def load_json(path: str) -> dict:
    if not os.path.exists(path):
        return {}
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def save_json(path: str, data: dict):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(dict(sorted(data.items())), f, ensure_ascii=False, indent=1)
        f.write("\n")
    os.replace(tmp, path)


def batches(items: list, max_items: int, max_chars: int, size=len):
    buf, n = [], 0
    for it in items:
        if buf and (len(buf) >= max_items or n + size(it) > max_chars):
            yield buf
            buf, n = [], 0
        buf.append(it)
        n += size(it)
    if buf:
        yield buf


def book_blocks(book_id: str) -> list[str]:
    with open(os.path.join(ROOT, "data", f"{book_id}.txt"), encoding="utf-8") as f:
        return f.read().split("\n\n")


# ---------- OCR cleanup ----------

FIX_PROMPT = """You are proofreading Telugu text produced by unproofread OCR (Telugu Wikisource) of an old book written in classical (grānthika) Telugu prose.

Fix ONLY obvious OCR errors:
- words broken by a stray space or a line-break hyphen (rejoin them),
- stray symbols or marks that are not part of the text,
- characters or conjuncts misrecognised by OCR into a non-word (restore the evident intended word),
- fragments duplicated by the page-join.

Do NOT modernise spelling or grammar. Keep archaic forms exactly (ఁ arasunna is correct: never turn it into ఠ or drop it; ఱ, -ంబు, -ము, sandhi joins such as నొకనాఁడు). Do not reword, paraphrase, reorder, add or remove sentences. Keep punctuation and quotation marks unless clearly stray. Keep every line break of a paragraph exactly. If a paragraph has no obvious OCR error return it unchanged.

Return a JSON array with one object per input paragraph: {"id": <same id>, "text": <corrected paragraph>}.

Paragraphs:
"""

FIX_SCHEMA = {
    "type": "ARRAY",
    "items": {
        "type": "OBJECT",
        "properties": {"id": {"type": "STRING"}, "text": {"type": "STRING"}},
        "required": ["id", "text"],
    },
}


def change_ratio(a: str, b: str) -> float:
    ops = SequenceMatcher(None, a, b, autojunk=False).get_opcodes()
    changed = sum(max(i2 - i1, j2 - j1) for tag, i1, i2, j1, j2 in ops if tag != "equal")
    return changed / max(1, len(a))


def keep_arasunna(original: str, fixed: str) -> str:
    """Gemini rewrote ఁ as ఠ in real runs (బడయఁగల్గెను -> బడయఠగల్గెను); edits that drop a ఁ are undone."""
    out = []
    for tag, i1, i2, j1, j2 in SequenceMatcher(None, original, fixed, autojunk=False).get_opcodes():
        a, b = original[i1:i2], fixed[j1:j2]
        out.append(a if tag == "equal" or a.count("ఁ") > b.count("ఁ") else b)
    return "".join(out)


def rebuild_clean(cache: dict):
    for k in [k for k, e in cache.items() if e["status"] == "clean"]:
        del cache[k]
    for e in list(cache.values()):
        if e["status"] == "fixed":
            cache.setdefault(para_key(e["fixed"]), {"status": "clean"})


def judge(original: str, fixed: str) -> dict:
    fixed = keep_arasunna(original, unicodedata.normalize("NFC", fixed).strip())
    if fixed == original:
        return {"status": "same"}
    change = change_ratio(original, fixed)
    length = abs(len(fixed) - len(original)) / max(1, len(original))
    entry = {"original": original, "fixed": fixed, "change": round(change, 4)}
    if change > MAX_CHANGE or length > MAX_LENGTH_CHANGE or fixed.count("\n") != original.count("\n"):
        return {"status": "rejected", **entry}
    return {"status": "fixed", **entry}


def fix(book_id: str):
    path = os.path.join(ROOT, "data", f"{book_id}.fixes.json")
    cache = load_json(path)
    for k, e in list(cache.items()):
        if "original" in e:
            cache[k] = judge(e["original"], e["fixed"])
    rebuild_clean(cache)
    blocks = book_blocks(book_id)
    todo = [b.rstrip("\n") for b in blocks if not b.startswith("# ") and len(b.strip()) >= 20]
    todo = [b for b in dict.fromkeys(todo) if para_key(b) not in cache]
    print(f"{book_id}: {len(todo)} paragraphs to proofread", file=sys.stderr)
    def ask(batch):
        prompt = FIX_PROMPT + "\n\n".join(f"[id {i}]\n{p}" for i, p in enumerate(batch))
        return {str(r.get("id")): r.get("text", "") for r in gemini(prompt, FIX_SCHEMA)}

    for batch, got in run_batches(list(batches(todo, 16, 12000)), ask):
        for i, p in enumerate(batch):
            if str(i) in got:
                cache[para_key(p)] = judge(p, got[str(i)])
        rebuild_clean(cache)
        save_json(path, cache)
        print(f"  {len(batch)} done; usage {usage}", file=sys.stderr)

    applied = fetch_telugu.apply_fixes([b.rstrip("\n") for b in blocks], cache)
    text = "\n\n".join(applied) + "\n"
    with open(os.path.join(ROOT, "data", f"{book_id}.txt"), "w", encoding="utf-8") as f:
        f.write(text)
    stats = {s: sum(1 for e in cache.values() if e["status"] == s) for s in ("same", "fixed", "rejected")}
    changed = sum(1 for a, b in zip(blocks, applied) if a.rstrip("\n") != b)
    print(f"{book_id}: proofread {stats}; {changed} paragraphs changed in this write", file=sys.stderr)


# ---------- Verse meanings ----------

def verse_key(text: str) -> str:
    """Must match verseKey in src/lib/book/meanings.ts."""
    letters = re.sub(r"[^ఀ-౿]", "", unicodedata.normalize("NFC", text))
    return hashlib.sha1(letters.encode()).hexdigest()[:16]


def split_poems(block: str) -> list[str]:
    """Mirrors verseParagraphs in src/lib/book/parse.ts: a line opening with a meter label starts a new poem."""
    out: list[list[str]] = []
    for line in block.split("\n"):
        line = line.strip()
        if not line:
            continue
        if not out or METER_LABEL.match(line.split(" ")[0]) or len(out[-1]) >= MAX_POEM_LINES:
            out.append([line])
        else:
            out[-1].append(line)
    return ["\n".join(p) for p in out]


def is_verse(p: str) -> bool:
    return "\n" in p or bool(METER_LABEL.match(p.split(" ")[0]))


def verses_with_context(book_id: str) -> list[dict]:
    items, chapter, prose = [], "", []
    blocks = [b.strip() for b in book_blocks(book_id)]
    for i, b in enumerate(blocks):
        if b.startswith("# "):
            chapter = b[2:]
            continue
        poems = split_poems(b) if "\n" in b or is_verse(b) else []
        if not any(is_verse(p) for p in poems):
            prose.append(b)
            continue
        after = next((x for x in blocks[i + 1:] if not x.startswith("# ") and "\n" not in x), "")
        for p in poems:
            if is_verse(p):
                items.append({"verse": p, "chapter": chapter, "before": " ".join(prose[-1:])[-500:], "after": after[:300]})
    return items


MEANING_PROMPT = """These verses (పద్యములు) are embedded in a Telugu prose story book. For each verse write its తాత్పర్యము: a faithful prose meaning in plain, modern, spoken Telugu, 1 to 4 sentences, as a storyteller would say it aloud in the flow of the story.

- Keep to what the verse says; use the surrounding prose only to understand who is speaking or who is meant.
- No commentary, no word-by-word gloss, no meter names, no phrases like "ఈ పద్యంలో" or "కవి చెప్పుచున్నాడు".
- Write in Telugu script only.

Return a JSON array with one object per verse: {"id": <same id>, "meaning": <Telugu prose meaning>}.

Verses:
"""

MEANING_SCHEMA = {
    "type": "ARRAY",
    "items": {
        "type": "OBJECT",
        "properties": {"id": {"type": "STRING"}, "meaning": {"type": "STRING"}},
        "required": ["id", "meaning"],
    },
}


def meanings(book_id: str):
    path = os.path.join(ROOT, "data", f"{book_id}.meanings.json")
    cache = load_json(path)
    items = verses_with_context(book_id)
    current = {verse_key(it["verse"]) for it in items}
    stale = [k for k in cache if k not in current]
    for k in stale:
        del cache[k]
    save_json(path, cache)
    todo = list({verse_key(it["verse"]): it for it in items if verse_key(it["verse"]) not in cache}.values())
    print(f"{book_id}: {len(items)} verses, {len(todo)} need a meaning, {len(stale)} stale dropped", file=sys.stderr)
    def ask(batch):
        parts = [
            f"[id {i}] (chapter: {it['chapter']})\n"
            f"prose before: …{it['before']}\n"
            f"VERSE:\n{it['verse']}\n"
            f"prose after: {it['after']}…"
            for i, it in enumerate(batch)
        ]
        return {str(r.get("id")): r.get("meaning", "").strip() for r in gemini(MEANING_PROMPT + "\n\n".join(parts), MEANING_SCHEMA)}

    sized = batches(todo, 40, 24000, size=lambda it: len(it["verse"]) + len(it["before"]) + len(it["after"]))
    for batch, got in run_batches(list(sized), ask):
        for i, it in enumerate(batch):
            m = got.get(str(i))
            if m:
                cache[verse_key(it["verse"])] = {"verse": it["verse"], "meaning": unicodedata.normalize("NFC", m)}
        save_json(path, cache)
        print(f"  {len(batch)} done; usage {usage}", file=sys.stderr)
    missing = sum(1 for it in items if verse_key(it["verse"]) not in cache)
    print(f"{book_id}: {len(items) - missing}/{len(items)} verses have a meaning", file=sys.stderr)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("task", choices=["fix", "meanings"])
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--offline", action="store_true", help="no API calls: apply/prune from the caches only")
    args = ap.parse_args()
    OFFLINE[0] = args.offline
    books = OCR_BOOKS if args.task == "fix" else VERSE_BOOKS
    for book_id in args.only or books:
        (fix if args.task == "fix" else meanings)(book_id)
    print(f"gemini usage: {usage}", file=sys.stderr)


if __name__ == "__main__":
    main()
