import ast
import json
import os
import re
from dataclasses import dataclass

INDIC = {"te", "hi", "ta", "kn", "ml", "mr", "bn", "gu", "pa", "or", "ur", "as"}
NAMES = {"en": "English", "te": "Telugu (తెలుగు)", "hi": "Hindi (हिन्दी)", "ta": "Tamil (தமிழ்)",
         "kn": "Kannada (ಕನ್ನಡ)", "ml": "Malayalam (മലയാളം)", "mr": "Marathi (मराठी)", "bn": "Bengali (বাংলা)",
         "gu": "Gujarati (ગુજરાતી)", "pa": "Punjabi (ਪੰਜਾਬੀ)", "or": "Odia (ଓଡ଼ିଆ)", "ur": "Urdu (اردو)",
         "as": "Assamese (অসমীয়া)"}

# One model for every language: switching between qwen3:8b and gemma4:e2b cost ~30 s per language change on 16 GB;
# with gemma4:e2b everywhere the first English reply after Telugu took 6.1 s.
GENERAL_LLM = os.environ.get("LOCAL_LLM", "gemma4:e2b")
INDIC_LLM = os.environ.get("LOCAL_LLM_INDIC", "gemma4:e2b")


@dataclass(frozen=True)
class Route:
    language: str | None
    llm: str
    fast_stt: bool
    text_tools: bool
    language_note: str
    mixed: bool = False


# Measured on gemma4:e2b with the app prompt: plain tool calling started reading 1 time in 4;
# asking for SAY/ACTION lines every turn did it 6 in 6 and declined correctly 3 in 3.
def action_prompt(tools: list[dict], language: str | None) -> str:
    name = NAMES.get(language or "", "the listener's language")
    catalog = "\n".join(
        f"- {t['name']}: {t['description']} Arguments: {', '.join(t.get('parameters', {}).get('properties', {}))}"
        for t in tools
    )
    return f"""

Actions you can take:
{catalog}

Answer in exactly this format, every time:
SAY: <what you speak now, in {name}; may be empty>
ACTION: <one action written as name{{argument:value}}, or none>
- The listener agrees to start or continue reading: SAY only a few words such as "let's begin", never the book's own words, since the passage is spoken for you; then ACTION: read_passage{{from:next}}
- The listener asks anything about the story, a character or an event: SAY one short line in {name} saying you will check the book, then ACTION: search_book{{query:<keywords in the book's language>}}
- You are asked to explain a passage or a part of the story: SAY the explanation itself, in full, in {name}, in your own words; never just say that you will explain, and do not read the passage out first. If you then ask whether to continue, ACTION: offer_choices with two to four short replies in {name}; call read_passage only after the listener agrees.
- You only talk, greet or explain from what was already read: ACTION: none"""


MIXED = {"te": ("Tenglish", "Telugu"), "hi": ("Hinglish", "Hindi")}


def mixed_note(language: str) -> str:
    mix, base = MIXED[language]
    script = NAMES[language].split("(")[1].rstrip(")")
    return (f"\n\nLanguage for this session: {mix}, the way Indian students really talk: everyday {base} mixed with common "
            f"English words such as school terms, science and maths words, numbers and words like exam, doubt, simple and example. "
            f"Write every reply entirely in {base} script ({script}), including the English words, spelled the way they sound "
            f"(for example ఫోటోసింథసిస్, एग्ज़ाम), so the voice says them naturally. Keep sentences short and spoken.")


def route(language: str | None, mixed: bool = False) -> Route:
    indic = language in INDIC
    llm = os.environ.get(f"LOCAL_LLM_{(language or '').upper()}") or (INDIC_LLM if indic else GENERAL_LLM)
    note = ""
    if language and language != "en":
        name = NAMES.get(language, language)
        note = (f"\n\nLanguage for this session: {name}. Every spoken reply must be entirely in {name}, in its own script, "
                f"even when the book, a tool result or an app note is in English. Use no English or other foreign words, "
                f"not even transliterated: translate book and chapter titles by meaning, and write names of people and "
                f"places in {name} script.")
    mixed = mixed and language in MIXED
    if mixed:
        note = mixed_note(language)
    return Route(language, llm, language == "en", llm.startswith("gemma4"), note, mixed)


STRING = "<|\"|>"
SAY = re.compile(r"(?:^|(?<=\s))\S?AY\s*(?::\s*|(?=\())")
CONTROL = re.compile(r"<unused\d+>?|<\|[^|>\s]*\|>|<\|?[a-z_]+\|>?|<[a-z_]+\||\|[a-z_]+>")
EMOJI = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F]")
# Seen live: gemma4:e2b put the Sinhala "කියලා" inside a Telugu reply.
FOREIGN = re.compile("[\u0D80-\u0DFF\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]+")


SCRIPT_BLOCKS = {"hi": (0x0900, 0x097F), "mr": (0x0900, 0x097F), "bn": (0x0980, 0x09FF), "as": (0x0980, 0x09FF),
                 "pa": (0x0A00, 0x0A7F), "gu": (0x0A80, 0x0AFF), "or": (0x0B00, 0x0B7F), "ta": (0x0B80, 0x0BFF),
                 "te": (0x0C00, 0x0C7F), "kn": (0x0C80, 0x0CFF), "ml": (0x0D00, 0x0D7F)}


def other_indic_scripts(language: str | None) -> re.Pattern | None:
    own = SCRIPT_BLOCKS.get(language or "")
    if not own:
        return None
    ranges = "".join(f"\\u{lo:04X}-\\u{hi:04X}" for lo, hi in sorted(set(SCRIPT_BLOCKS.values())) if (lo, hi) != own)
    return re.compile(f"[{ranges}]+")


LABEL_NAMES = "|".join(sorted({n.split(" ")[0] for n in NAMES.values()}))
# Seen in a live run: "SIn English This part shows…" (a SAY: remnant plus a language label).
LEAD_LABEL = re.compile(r"^\s*(?:S(?=[A-Z][a-z]))?\s*\(?\s*in\s+(?:" + LABEL_NAMES + r")\s*\)?\s*[:,\-–]?\s*", re.IGNORECASE)


# Coupled to server.py's narrate placeholder; gemma4:e2b has repeated it aloud, once as "I read the passage aloud, word for word."
NARRATION_MARKER = re.compile(r"\(?\s*(?:I\s+)?read\s+(?:the\s+)?(?:passage\s+)?(?:above\s+)?aloud,?\s+word\s+for\s+word\.?\s*\)?", re.IGNORECASE)


THEN_JOIN = re.compile(r"^(.{0,60}?(?:check|look(?:ing)? (?:it )?up|search)[^,.]{0,30}),\s*then\s+", re.IGNORECASE)


# The user asked for Telugu sessions to be entirely Telugu; MMS reads Latin words in an English voice, and gemma4:e2b
# still slipped in English and even Spanish ("capítulo") after the app's prompt forbade it.
LATIN_WORD = re.compile(r"[\"'“”‘’]?[A-Za-z\u00C0-\u024F][A-Za-z\u00C0-\u024F'’\-]*[\"'“”‘’]?")
LEFTOVER = re.compile(r"\s+([,.!?।:;])|([,:;])(?=\s*[,.!?।])|^[\s,.:;\-–]+")


def drop_latin(text: str) -> str:
    text = LATIN_WORD.sub("", text)
    text = LEFTOVER.sub(lambda m: m.group(1) or "", text)
    return re.sub(r"\s{2,}", " ", text).strip()


CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")
# Seen live 2026-11-27: gemma4:e2b wrote "$\\text{pH}$" in a Telugu quiz; drop_latin then left "$\\{}$" to be spoken.
LATEX = re.compile(r"\$+\s*(?:\\[a-zA-Z]+\s*)?\{?([^${}]*?)\}?\s*\$+")
SPOKEN_TERMS = {"te": {"pH": "పీహెచ్"}, "hi": {"pH": "पीएच"}}


def scrub(text: str, indic: bool, language: str | None = None, mixed: bool = False) -> str:
    text = CONTROL_CHARS.sub("", text)
    text = NARRATION_MARKER.sub("", LEAD_LABEL.sub("", SAY.sub("", text)))
    text = THEN_JOIN.sub(r"\1. ", text)
    text = EMOJI.sub("", CONTROL.sub("", text)).replace("(", "").replace(")", "")
    text = LATEX.sub(r"\1", text)
    for term, spoken in SPOKEN_TERMS.get(language or "", {}).items():
        text = re.sub(rf"(?<![A-Za-z]){re.escape(term)}(?![A-Za-z])", spoken, text)
    if indic:
        text = FOREIGN.sub("", text)
        if pattern := other_indic_scripts(language):
            text = pattern.sub("", text)
        if language in INDIC and not mixed:
            text = drop_latin(text)
    return re.sub(r"[ \t]{2,}", " ", text).strip()


def retell_note(language: str | None, guided: bool = True) -> str | None:
    if language in (None, "en"):
        return None
    name = NAMES.get(language, language)
    note = (f"Tell the passage above to the listener in {name}: a faithful, complete retelling in natural spoken {name}, "
            f"keeping names and events. Do not read the English text aloud.")
    if guided:
        return note + (f" Then ask one short check-in question in {name} and stop: "
                       f'ACTION: offer_choices{{options:["<reply>","<reply>"]}} with two to four very short replies in {name}. '
                       f"Do not call read_passage again until the listener answers.")
    return note + " Then continue: ACTION: read_passage{from:next}."


def _value(raw: str):
    raw = raw.strip().strip(",")
    for parse in (json.loads, ast.literal_eval):
        try:
            return parse(raw)
        except (ValueError, SyntaxError):
            pass
    return raw.strip("\"'")


def _brace_args(body: str) -> dict:
    text = body.replace(STRING, '"')
    quoted = re.sub(r'([{,]\s*)([A-Za-z_]\w*)\s*:', r'\1"\2":', text)
    quoted = re.sub(r':\s*([A-Za-z_][\w\-]*)\s*(?=[,}\]])', lambda m: f': {_bare(m.group(1))}', quoted)
    for parse in (json.loads, ast.literal_eval):
        try:
            parsed = parse(quoted)
            return parsed if isinstance(parsed, dict) else {}
        except (ValueError, SyntaxError):
            pass
    pattern = r"""(\w+)\s*:\s*(\[[^\]]*\]|"[^"]*"|'[^']*'|[^,}]+)"""
    return {k: _value(v) for k, v in re.findall(pattern, text)}


def _bare(word: str) -> str:
    return word if word in ("true", "false", "null") or re.fullmatch(r"-?\d+(\.\d+)?", word) else json.dumps(word)


def _with_args(body: str) -> dict:
    return {k: _value(v) for k, v in re.findall(r'(\w+)\s*=\s*("[^"]*"|[^,\s]+)', body.replace(STRING, '"'))}


# Measured 2026-11-21: gemma4:e2b streamed through Ollama 0.40 writes tool calls as text
# ("read_passage{from:next}", "read_passage with from=next"); unfiltered, Voxera speaks them aloud.
class ToolTextFilter:

    def __init__(self, names: list[str]):
        self.canonical = {n.lower(): n for n in names}
        # Without the lookbehind, "refraction: light bends" cut the reply at "refr" (seen live 2026-11-27).
        self.pattern = re.compile(r"\b(" + "|".join(map(re.escape, names)) + r")\b|(?<![^\W\d_])\S?CTION\s*:", re.IGNORECASE) if names else None
        self.longest = max((len(n) for n in names), default=0)
        self.pending = ""
        self.before = ""
        self.tool_text = ""

    def feed(self, piece: str) -> str:
        if self.tool_text:
            self.tool_text += piece
            return ""
        self.pending += piece
        if self.pattern and (match := self.pattern.search(self.before + self.pending, len(self.before))):
            at = match.start() - len(self.before)
            speech, self.tool_text = self.pending[:at], self.pending[at:]
            self.pending = ""
            return speech
        cut = max(0, len(self.pending) - self.longest)
        speech, self.pending = self.pending[:cut], self.pending[cut:]
        if speech:
            self.before = speech[-1]
        return speech

    def finish(self) -> tuple[str, list[dict]]:
        speech, self.pending = self.pending, ""
        return speech, self.calls()

    def calls(self) -> list[dict]:
        if not self.pattern or not self.tool_text:
            return []
        found = []
        text = self.tool_text
        for match in self.pattern.finditer(text):
            if not match.group(1):
                continue
            rest = text[match.end():]
            brace = re.match(r"\s*(\{.*?\})(?=\s*(?:\n|$|[A-Za-z_]))", rest, re.S)
            if brace:
                args = _brace_args(brace.group(1))
            else:
                plain = re.match(r"\s*(?:with\s+)?([^\n]*)", rest)
                args = _with_args(plain.group(1) if plain else "")
            found.append({"function": {"name": self.canonical.get(match.group(1).lower(), match.group(1)), "arguments": args}})
        return found


def as_action_turn(say: str, calls: list[dict]) -> str:
    if not calls:
        return f"SAY: {say}\nACTION: none"
    fn = calls[0]["function"]
    args = ",".join(f"{k}:{v}" for k, v in (fn.get("arguments") or {}).items())
    return f"SAY: {say}\nACTION: {fn['name']}{{{args}}}"


def as_text_turns(messages: list[dict]) -> list[dict]:
    out = []
    for m in messages:
        role = m.get("role")
        if role == "tool":
            out.append({"role": "user", "content": f"[Result of {m.get('tool_name', 'the action')}]\n{m.get('content', '')}"})
        elif role == "assistant":
            out.append({"role": "assistant", "content": as_action_turn(m.get("content", "").strip(), m.get("tool_calls") or [])})
        else:
            out.append(m)
    return out


def valid_calls(calls: list[dict], tools: list[dict]) -> list[dict]:
    schemas = {t["name"]: t.get("parameters", {}) for t in tools}
    required = {name: schema.get("required") or [] for name, schema in schemas.items()}
    kept = []
    for call in calls:
        fn = call.get("function", {})
        args = fn["arguments"] = fn.get("arguments") if isinstance(fn.get("arguments"), dict) else {}
        for key in required.get(fn.get("name"), []):
            enum = schemas[fn["name"]].get("properties", {}).get(key, {}).get("enum")
            if args.get(key) in (None, "") and enum:
                args[key] = enum[0]
        if fn.get("name") in required and all(args.get(k) not in (None, "", []) for k in required[fn["name"]]):
            kept.append(call)
    return kept


PLACEHOLDER = re.compile(r"\s*[<\[(]?\s*(reply|short reply|option|ellipsis|\.\.\.|…)\s*[>\])]?\s*", re.IGNORECASE)


def clean_options(options: list, indic: bool, language: str | None = None) -> list[str]:
    out = []
    for option in options:
        text = scrub(str(option), indic, language)
        if text and not PLACEHOLDER.fullmatch(text) and text not in out:
            out.append(text)
    return out


# Coupled to useVoxera.ts: the app's "Read from here / Explain / Simpler" requests start with this marker.
TAPPED_PASSAGE = "[The listener tapped passage"


def tapped_passage_note(text: str, language: str | None) -> str | None:
    if language in (None, "en") or TAPPED_PASSAGE not in text:
        return None
    name = NAMES.get(language, language)
    return (f"Answer that request now, only in {name} and in your own words. Do not read or quote the English text aloud, "
            f"and do not say that you will explain; start the explanation or retelling in {name} straight away.")


def tapped_passage_number(text: str) -> int | None:
    match = re.search(re.escape(TAPPED_PASSAGE) + r"\s+(\d+)", text)
    return int(match.group(1)) if match else None


# After a tap the app's position is the tapped passage, so read_passage from=next returns the one after it;
# gemma4:e2b called that instead of explaining in 2 of 3 Telugu runs, skipping the passage the listener asked about.
def redirect_to_tapped(calls: list[dict], passage: int) -> bool:
    for call in calls:
        fn = call.get("function", {})
        args = fn.get("arguments") or {}
        if fn.get("name") == "read_passage" and args.get("from", "next") == "next":
            fn["arguments"] = {"from": "passage", "passage": passage}
            return True
    return False


# Seen in a live English explain run: "Do you want to continue reading from here?" then read_passage in the same turn.
# Applied only to greetings and replies to a tapped passage: on ordinary turns it dropped real "read on" requests.
def drop_read_after_question(calls: list[dict], last_sentence: str) -> list[dict]:
    if not last_sentence.rstrip(" \"'”’").endswith(("?", "？")):
        return calls
    return [c for c in calls if c.get("function", {}).get("name") != "read_passage"]


LATIN = re.compile(r"[A-Za-z]")


def listener_language(text: str) -> str | None:
    counts = {"en": len(LATIN.findall(text))}
    for code, (lo, hi) in SCRIPT_BLOCKS.items():
        if code in ("mr", "as"):
            continue
        counts[code] = sum(1 for ch in text if lo <= ord(ch) <= hi)
    code, n = max(counts.items(), key=lambda kv: kv[1])
    return code if n >= 2 else None


# Measured: with no session language, gemma4:e2b answered English listeners in Hindi in about 1 run in 5.
def language_hint(messages: list[dict], app_note: str) -> list[dict]:
    for m in reversed(messages):
        content = str(m.get("content") or "")
        if m.get("role") != "user" or content.startswith(("[", app_note)):
            continue
        code = listener_language(content)
        if not code:
            return []
        return [{"role": "user", "content": f"{app_note}\n{_reply_in(code)}"}]
    return [{"role": "user", "content": f"{app_note}\nThe listener has not spoken yet. {_reply_in('en')}"}]


def _reply_in(code: str) -> str:
    if code == "en":
        return ("The listener uses English (Latin letters). Reply only in English: no Hindi or other Indian-language "
                "words, not even in Latin letters, until the listener speaks another language.")
    name = NAMES.get(code, code)
    return f"The listener's last message was in {name}. Reply only in {name}."


# Seen in a live run: two read_passage calls in one turn; the app read two passages and the server narrated
# only the last, so passage 1 was never heard.
def one_call_per_tool(calls: list[dict]) -> list[dict]:
    seen, kept = set(), []
    for call in calls:
        name = call.get("function", {}).get("name")
        if name not in seen:
            seen.add(name)
            kept.append(call)
    return kept


ASKS = re.compile(r"\?\s*$|^\W*(who|what|where|when|why|how|which)\b", re.IGNORECASE)
REQUEST = re.compile(r"^\W*(please\s+)?(can|could|would|will)\s+you\b|^\W*please\b", re.IGNORECASE)
CHECKING = re.compile(r"check|look (it )?up|search|చూస్తా|చెక్|देखत|देखूं|जाँच|பார்க்|ನೋಡ", re.IGNORECASE)


def is_question(text: str) -> bool:
    text = text.strip()
    return bool(ASKS.search(text)) and not REQUEST.search(text)


# Earlier wording ("SAY … that you will check the book, then ACTION …") was spoken as "I will check the book, then The Dodo…".
def question_hint(language: str | None) -> str:
    name = NAMES.get(language or "", "the listener's language")
    return (f"If the listener's last message asks about the story, a character or an event: this turn your SAY line is "
            f"a few words in {name} saying you are looking it up, nothing more, and your ACTION line is "
            f"search_book{{query:<keywords in the book's language>}}. The answer comes in your next turn, after the result. "
            f"Requests to read, continue, repeat or change pace follow the usual rules.")


# Seen in a live run: "I will check the book. The Dodo is one of the animals…" with no search_book call.
def forced_search(spoken: str, question: str) -> list[dict]:
    if not CHECKING.search(spoken):
        return []
    return [{"function": {"name": "search_book", "arguments": {"query": question.strip()[:200], "scope": "read_so_far"}}}]


MAX_SEARCHES = 2


# Seen in a test run: search_book returned nothing about the Dodo and gemma4:e2b searched again 8 times in a row.
def limit_searches(calls: list[dict], searches_so_far: int) -> list[dict]:
    if searches_so_far < MAX_SEARCHES:
        return calls
    return [c for c in calls if c.get("function", {}).get("name") != "search_book"]


def searched_enough_note() -> str:
    return ("You have searched the book enough for this question. Answer now from the results above; "
            "if they do not answer it, say briefly that the part read so far does not say.")


# Seen in a live Telugu run: after "అవును, చదువు" ("yes, read") the model asked "shall we continue?" again and stopped.
AFFIRM = re.compile(
    r"^\W*(yes|yeah|yep|ok|okay|sure|అవును|సరే|हाँ|हां|ठीक है|ஆம்|சரி|ಹೌದು|ಸರಿ|അതെ|ശരി|হ্যাঁ|হো|હા|ਹਾਂ|ହଁ)",
    re.IGNORECASE,
)
READ_REQUEST = re.compile(
    r"\b(continue|go on|keep (going|reading)|read (on|more|next)|start reading|next (part|passage))\b|"
    r"చదువు|చదవండి|కొనసాగించు|మొదలుపెట్టు|पढ़ो|पढ़िए|आगे पढ़|शुरू करो|படி|தொடர்|ಓದು|ಮುಂದುವರಿ|വായിക്കൂ|"
    r"পড়ো|વાંચો|ਪੜ੍ਹ|ପଢ଼",
    re.IGNORECASE,
)


# "Continue reading please" is a request whatever came before; a bare "yes" only counts as one after an offer.
def forced_read(listener: str, previous_assistant: str) -> list[dict]:
    text = listener.strip()
    if len(text) > 80:
        return []
    offered = previous_assistant.rstrip(" \"'”’").endswith(("?", "？"))
    if READ_REQUEST.search(text) or (offered and AFFIRM.search(text)):
        return [{"function": {"name": "read_passage", "arguments": {"from": "next"}}}]
    return []


READ_OFFER = re.compile(r"\b(read|reading|begin|start|continue)\b|" + READ_REQUEST.pattern, re.IGNORECASE)
HOLD_BACK = re.compile(r"\b(not|don'?t|do not|stop|wait|no|later|before|why|what|explain|chapter|page|passage|from|again|slower|faster)\b|\d|వద్దు|ఆగు|मत|रुको|नहीं|வேண்டாம்|ಬೇಡ", re.IGNORECASE)


# Skips the LLM (measured ~5.5 s: 3.7 s first token + 1.7 s writing the ACTION line) only when reading is unambiguous.
def direct_read(listener: str, previous_assistant: str) -> list[dict]:
    text = listener.strip()
    if len(text) > 60 or HOLD_BACK.search(text) or is_question(text):
        return []
    offered = previous_assistant.rstrip(" \"'”’").endswith(("?", "？")) and READ_OFFER.search(previous_assistant)
    if READ_REQUEST.search(text) or (offered and AFFIRM.search(text)):
        return [{"function": {"name": "read_passage", "arguments": {"from": "next"}}}]
    return []



def _matches(pattern: str | None, text: str) -> bool:
    try:
        return bool(pattern) and re.search(pattern, text, re.IGNORECASE) is not None
    except re.error:
        return False


def armed_note(notes: list[dict], text: str) -> tuple[dict | None, list[dict]]:
    """Returns the note to attach to this listener turn and the notes still armed after it.
    A note whose "unless" pattern matches stays armed, and its "otherwise" text (if any) is attached instead."""
    for i, note in enumerate(notes):
        when = note.get("when")
        if when and not _matches(when, text):
            continue
        if _matches(note.get("unless"), text):
            return ({"text": note["otherwise"]} if note.get("otherwise") else None), notes
        return note, [n for n in notes if n.get("when")] if not when else notes[:i] + notes[i + 1:]
    return None, notes


def grade_prompt(question: str, correct: str, answer: str) -> str:
    known = f"A correct answer is: {correct}\n" if correct else ""
    return (f"A teacher asked a student: {question}\n{known}The student said: {answer}\n"
            "The student may answer in any language or mix of languages, and in their own words; numbers may be said as words "
            "in any language (ఏడు, सात and seven all mean 7). Judge only the meaning: if the main idea is right, it is right, "
            "even without the example or every detail of the correct answer. "
            "Is the student's answer right? Reply with one word: right, partly or wrong.")


GRADES = {"right": "understood", "partly": "partly", "wrong": "revise"}


def verdict_note(result: str | None, correct: str) -> str:
    """Keep the wording identical to verdictNote in src/lib/study.ts (tapped answers use that one)."""
    if result is None:
        known = f" The correct answer and reason: {correct}" if correct else ""
        return f"Begin your reply by saying kindly whether the answer is right; if it is not, say it is almost there.{known}"
    if result == "understood":
        reason = f", then give the reason in one sentence: {correct}" if correct else ""
        return f"The app checked the answer: it is right. Begin your reply with one short, warm sentence saying it is right{reason}."
    part = "partly right" if result == "partly" else "not right yet"
    fix = f"say the correct answer and the reason: {correct}" if correct else "explain the right answer in one or two sentences."
    return f"The app checked the answer: it is {part}. Begin your reply by saying kindly that it is almost there, then {fix}"


def parse_grade(reply: str) -> str | None:
    word = re.search(r"\b(right|partly|wrong)\b", reply.lower())
    return GRADES[word.group(1)] if word else None


# Seen live 2026-11-27: in a Telugu revision gemma4:e2b repeated one sentence for 63 s until num_ctx ran out.
class LoopGuard:
    def __init__(self, max_repeats: int = 2):
        self.seen: set[str] = set()
        self.repeats = 0
        self.max_repeats = max_repeats

    def check(self, sentence: str) -> str:
        key = re.sub(r"[^\w\u0900-\u0DFF]+", " ", sentence.lower()).strip()
        if not key or key not in self.seen:
            self.seen.add(key)
            return "speak"
        self.repeats += 1
        return "stop" if self.repeats >= self.max_repeats else "skip"
