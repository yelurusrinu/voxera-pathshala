#!/usr/bin/env python3
"""Fetch the Telugu Wikisource books and write data/<id>.txt.

    python3 scripts/fetch-telugu.py [--cache DIR] [--only ID ...] [--offline]

Output format, read by src/lib/book/parse.ts (strategy "markers"):
    "# <title>" starts a chapter, "## <title>" is a section heading,
    blank lines separate paragraphs, lines inside a paragraph are kept (verse).
"""

import argparse
import hashlib
import json
import os
import re
import sys
import tempfile
import time
import unicodedata
from difflib import SequenceMatcher
import urllib.error
import urllib.parse
import urllib.request

EXPORT = "https://ws-export.wmcloud.org/"
UA = {"User-Agent": "VoxeraBookFetcher/1.0"}
DELAY = 5.0
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

_last = [0.0]
OFFLINE = [False]
CACHE = [""]


def get(url: str) -> str:
    key = hashlib.sha1(url.encode()).hexdigest()
    path = os.path.join(CACHE[0], key)
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            return f.read()
    if OFFLINE[0]:
        raise SystemExit(f"not cached (offline): {urllib.parse.unquote(url)}")
    for attempt in range(7):
        wait = DELAY - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=120) as r:
                body = r.read().decode("utf-8")
            break
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504):
                raise
            time.sleep(15 * (attempt + 1))
        except (urllib.error.URLError, TimeoutError):
            time.sleep(15 * (attempt + 1))
    else:
        raise SystemExit(f"giving up on {url}")
    with open(path, "w", encoding="utf-8") as f:
        f.write(body)
    print("fetched", urllib.parse.unquote(url)[:140], file=sys.stderr)
    return body


def export_txt(title: str) -> str:
    return get(EXPORT + "?" + urllib.parse.urlencode({"format": "txt", "lang": "te", "page": title}))


def para_key(p: str) -> str:
    return hashlib.sha1(p.encode()).hexdigest()[:16]


def load_fixes(book_id: str) -> dict:
    path = os.path.join(ROOT, "data", f"{book_id}.fixes.json")
    if not os.path.exists(path):
        return {}
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def apply_fixes(paragraphs: list[str], fixes: dict) -> list[str]:
    """Fixes come from scripts/telugu-gemini.py fix; only accepted ones are applied."""
    out = []
    for p in paragraphs:
        hit = fixes.get(para_key(p))
        out.append(hit["fixed"] if hit and hit.get("status") == "fixed" else p)
    return out


def write(book_id: str, chapters: list[tuple[str, str]]):
    fixes = load_fixes(book_id)
    out = []
    for title, body in chapters:
        body = "\n\n".join(apply_fixes(body.strip().split("\n\n"), fixes))
        out.append(f"# {title}\n\n{body}\n")
    path = os.path.join(ROOT, "data", f"{book_id}.txt")
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(out))
    print(f"{book_id}: {len(chapters)} chapters, {sum(len(b) for _, b in chapters):,} chars -> {path}", file=sys.stderr)


# ---------- Bharata Neeti Kathalu ----------

METER = r"(?:అ|చ|ఉ|వ|క|కం|సీ|తే|ఆ|ఆ\.వె|తే\.గీ|గీ|మ|శా|మత్త|మత్తే|మ\.కో|త|తరళ|స్ర|ద్వి|శ్లో|ఉత్సా|పం|సుగంధి|లయగ్రా|మాలి)\."


def neeti_kathalu():
    raw = export_txt("భారత నీతికథలు")
    raw = unicodedata.normalize("NFC", raw).replace("\r\n", "\n")
    raw = raw.split("ఈ డిజిటల్ విడుదల గురించి")[0]
    raw = re.sub("[﻿​⁠]", "", raw)
    paras = [re.sub(r"\s+", " ", p).strip() for p in re.split(r"\n\s*\n", raw)]
    paras = [p for p in paras if p]

    start = next(i for i, p in enumerate(paras) if p == "రెండవ భాగము.")
    paras = [strip_page_noise(p) for p in paras[start + 1:]]

    kept = dedupe(p for p in paras if p and not re.fullmatch(r"[_\-—*.\s]+|\d+|[౦-౯]+|భారత\s?నీతికథలు\.?|రెండవ భాగము\.?|\d+\s*భారత\s?నీతికథలు|భారత\s?నీతికథలు\s*\d+", p))

    heading = re.compile(r"^(\d{1,2})\. (.+?)\.?$")
    chapters: list[tuple[str, list[str]]] = []
    expected = 1
    for p in kept:
        m = heading.match(p)
        if m and int(m.group(1)) == expected and len(p) < 80:
            title = re.sub(r"\s*[-—–]+\s*", " — ", m.group(2).strip())
            chapters.append((title, []))
            expected += 1
            continue
        if chapters:
            chapters[-1][1].append(p)

    built = []
    for title, ps in chapters:
        for other, _ in chapters:
            ps = [strip_title_header(q, other) for q in ps]
        ps = [q for q in ps if q and not re.fullmatch(r"[\d\s.,:;()-]+", q)]
        built.append((title, "\n\n".join(group_inline_verse(ps))))
    write("bharata-neeti-kathalu", built)


def export_paragraphs(title: str) -> list[str]:
    raw = unicodedata.normalize("NFC", export_txt(title)).replace("\r\n", "\n")
    raw = raw.split("ఈ డిజిటల్ విడుదల గురించి")[0]
    raw = re.sub("[\ufeff\u200b\u2060]", "", raw)
    paras = [re.sub(r"\s+", " ", p).strip() for p in re.split(r"\n\s*\n", raw)]
    return [p for p in paras if p]


def dedupe(paras) -> list[str]:
    """ws-export repeats text around page boundaries: drop repeats, keep the longer of prefix pairs."""
    kept: list[str] = []
    for p in paras:
        window = kept[-40:]
        if len(p) >= 12 and any(p in k for k in window):
            continue
        for k in window:
            if len(k) >= 12 and p.startswith(k) and k != p:
                kept.remove(k)
                break
        kept.append(p)
    return kept


RUNNING_HEADER = re.compile(
    r"(?:\S{0,4}\s+)?[-–—\s]*భారత\S{0,2}\s?\.?\s?(?:నీతి\s?)?క\s?[థధ]\s?\S{0,3}[-–—\s]*రెండవ భాగము\s*[.,]?(?:\s*[-–—.]+(?=\s))*"
)


def strip_page_noise(p: str) -> str:
    p = RUNNING_HEADER.sub(" ", p)
    p = re.sub(r"[A-Za-z]+", "", p)
    p = re.sub(r"\s*_{3,}\s*$", "", p)
    p = re.sub(r"^(?:[-–—]\s*)+", "", p)
    return re.sub(r"\s+", " ", p).strip()


def strip_title_header(p: str, title: str) -> str:
    target = title.replace(" — ", " - ")
    words = p.split(" ")
    i = 0
    while i < len(words):
        if not re.fullmatch(r"-+", words[i]):
            i += 1
            continue
        best = (0.0, 0, 0)
        for left in (1, 2, 3):
            for right in (1, 2, 3):
                lo, hi = i - left, i + 1 + right
                if lo < 0 or hi > len(words):
                    continue
                cand = " ".join(words[lo:i]) + " - " + " ".join(words[i + 1:hi])
                cand = re.sub(r"^[(\d)]+\s*|[.,:;\d]+$", "", cand)
                score = SequenceMatcher(None, cand, target).ratio()
                if score > best[0]:
                    best = (score, lo, hi)
        if best[0] >= 0.6:
            del words[best[1]:best[2]]
            i = best[1]
        else:
            i += 1
    return re.sub(r"\s+", " ", " ".join(words)).strip(" -")


def group_inline_verse(paras: list[str]) -> list[str]:
    out: list[str] = []
    verse: list[str] | None = None
    for p in paras:
        if re.match(METER + r"\s", p) and len(p) < 120:
            if verse:
                out.append("\n".join(verse))
            verse = [p]
            continue
        if verse is not None and len(p) < 70 and len(verse) < 12 and not re.search(r"[.!?]\s*$|।$", p.rstrip("”\"'")):
            verse.append(p)
            continue
        if verse is not None and len(p) < 70 and len(verse) < 12 and len(verse) % 4 != 0:
            verse.append(p)
            out.append("\n".join(verse))
            verse = None
            continue
        if verse:
            out.append("\n".join(verse))
            verse = None
        out.append(p)
    if verse:
        out.append("\n".join(verse))
    return out


# ---------- Arya Katha Nidhi ----------

PARTS = ["ప్రథమ", "రెండవ", "మూడవ", "నాలుగవ", "ఐదవ", "ఆఱవ", "ఏడవ", "ఎనిమిదవ"]


def arya_katha_nidhi():
    paras = export_paragraphs("ఆర్యకథానిధి (తితిదే 2024)")
    start = [i for i, p in enumerate(paras) if p == "ప్రథమ భాగము"][1]
    paras = [p for p in paras[start:] if not re.fullmatch(r"↑.*|[★☆\s]+|\d+\. [^=]{1,40} = .*|\d+|ఆర్యకథానిధి", p)]
    chapters: list[tuple[str, list[str]]] = []
    part = 0
    expected = 1
    for p in dedupe(paras):
        if part < len(PARTS) and p.replace("ఆరవ", "ఆఱవ") == f"{PARTS[part]} భాగము":
            part += 1
            expected = 1
            continue
        if re.fullmatch(r"\S+ భాగము", p):
            continue
        m = re.match(r"^(\d{1,2})\. (.{2,90})$", p)
        if m and expected <= int(m.group(1)) <= expected + 1 and "=" not in p:
            chapters.append((m.group(2).strip().rstrip("."), []))
            expected = int(m.group(1)) + 1
            continue
        if chapters:
            chapters[-1][1].append(p)
    write("arya-katha-nidhi", [(t, "\n\n".join(group_inline_verse(ps))) for t, ps in chapters])


BOOKS = {"bharata-neeti-kathalu": neeti_kathalu, "arya-katha-nidhi": arya_katha_nidhi}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default=os.path.join(tempfile.gettempdir(), "voxera-wikisource"))
    ap.add_argument("--only", nargs="*", choices=list(BOOKS))
    ap.add_argument("--offline", action="store_true")
    args = ap.parse_args()
    os.makedirs(args.cache, exist_ok=True)
    CACHE[0] = args.cache
    OFFLINE[0] = args.offline
    for book_id in args.only or BOOKS:
        BOOKS[book_id]()


if __name__ == "__main__":
    main()
