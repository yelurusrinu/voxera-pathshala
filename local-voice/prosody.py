import os
import re
import zlib
from dataclasses import dataclass, replace

import numpy as np

ENABLED = os.environ.get("LOCAL_PROSODY", "on") != "off"


# Tuned to the user's "natural style": plain narration skips WORLD resynthesis entirely (it added a buzz),
# and emotions use about half the earlier pitch and pace shifts.
@dataclass(frozen=True)
class Delivery:
    rate: float = 0.96
    pitch: float = 0.0
    range: float = 1.0
    energy: float = 0.9
    noise: float = 0.667
    ending: str = "fall"
    lift: float = 3.0
    pause_ms: int = 0


@dataclass
class Segment:
    text: str
    delivery: Delivery


NARRATOR = Delivery()

TONES: dict[str, dict] = {
    "whisper": {"rate": 0.93, "pitch": -0.7, "range": 0.85, "energy": 0.6, "noise": 0.6},
    "sad": {"rate": 0.91, "pitch": -1.0, "range": 0.88, "energy": 0.82, "noise": 0.6},
    "excited": {"rate": 1.02, "pitch": 0.7, "range": 1.18, "energy": 1.0, "noise": 0.7},
    "angry": {"rate": 1.01, "pitch": 0.3, "range": 1.12, "energy": 1.05, "noise": 0.68},
    "afraid": {"rate": 1.02, "pitch": 0.5, "range": 1.08, "energy": 0.86, "noise": 0.68},
    "gentle": {"rate": 0.94, "pitch": -0.3, "range": 0.95, "energy": 0.84, "noise": 0.64},
    "urgent": {"rate": 1.02, "pitch": 0.5, "range": 1.12, "energy": 0.98, "noise": 0.68},
}

CUES: dict[str, list[str]] = {
    "whisper": ["whisper", "murmur", "softly", "quietly", "hush", "secret", "under his breath", "under her breath",
                "फुसफुस", "धीरे से", "గుసగుస", "మెల్లగా", "கிசுகிசு", "ಪಿಸುಗುಟ್ಟ"],
    "sad": ["sad", "tears", "wept", "weep", "sorrow", "alone", "lonely", "sighed", "mournful", "grief", "died", "dead",
            "melancholy", "unhappy", "दुख", "रो ", "रोने", "आँसू", "దుఃఖ", "ఏడ్చ", "కన్నీ", "அழு", "ದುಃಖ"],
    "excited": ["exclaimed", "delighted", "hurrah", "wonderful", "laughed", "joy", "shouted", "cried out", "hooray",
                "curious", "marvellous", "astonish", "surprise", "खुश", "वाह", "हैरान", "चौंक", "సంతోష", "ఆశ్చర్య",
                "மகிழ்", "ஆச்சரிய", "ಆಶ್ಚರ್ಯ"],
    "angry": ["angrily", "furious", "roared", "shrieked", "off with", "rage", "temper", "snapped", "गुस्स", "కోప", "கோப"],
    "afraid": ["afraid", "trembling", "frightened", "terrible", "horror", "scream", "fear", "shudder", "dread",
               "डर", "భయ", "பயம்", "ಭಯ"],
    "gentle": ["kindly", "gently", "tenderly", "smiled", "comfort", "प्यार", "ప్రేమ", "அன்பு"],
}

SPEAKER = re.compile(
    r"\b(?:said|says|say|cried|asked|shouted|whispered|replied|exclaimed|muttered|answered|thought|called|roared|screamed)"
    r"\s+(?:the\s+)?([A-Z][a-zA-Z]+)"
    r"|\b(?:the\s+)?([A-Z][a-zA-Z]+)\s+(?:said|says|say|cried|asked|shouted|whispered|replied|exclaimed|muttered|answered)\b"
)
NOT_NAMES = {"She", "He", "It", "They", "I", "You", "We", "The", "And", "But", "Then"}

SENTENCE = re.compile(r"(?<=[.!?।॥…])\s+")
CLAUSE = re.compile(r"(?<=[,;:—])\s+|(?<=[\"“”])\s+(?=\S)")
QUESTION_WORDS = re.compile(
    r"\b(who|what|where|when|why|how|which|कौन|क्या|कहाँ|कब|क्यों|कैसे|ఎవరు|ఏమి|ఎక్కడ|ఎప్పుడు|ఎందుకు|ఎలా|யார்|என்ன|எங்கே|ஏன்)",
    re.IGNORECASE,
)
QUOTE = re.compile(r"[\"“”]")

PAUSE_MS = {",": 160, ";": 260, ":": 260, "—": 220, ".": 420, "।": 420, "॥": 480, "?": 520, "!": 480, "…": 650}


def tone_of(text: str) -> str | None:
    lower = text.lower()
    for tone, words in CUES.items():
        if any(w in lower for w in words):
            return tone
    return None


def speaker_of(text: str) -> str | None:
    for match in SPEAKER.finditer(text):
        name = match.group(1) or match.group(2)
        if name and name not in NOT_NAMES:
            return name
    return None


def voice_offset(speaker: str) -> float:
    return ((zlib.crc32(speaker.lower().encode()) % 9) - 4) * 0.3


def ending_of(text: str) -> tuple[str, int]:
    stripped = text.rstrip(" \"'“”’)]")
    if stripped.endswith("...") or stripped.endswith("…"):
        return "flat", PAUSE_MS["…"]
    last = stripped[-1:] if stripped else ""
    if last == "?":
        return "rise", PAUSE_MS["?"]
    if last == "!":
        return "fall", PAUSE_MS["!"]
    return ("fall" if last in ".।॥" else "flat"), PAUSE_MS.get(last, 120)


class Planner:
    def __init__(self):
        self.in_quote = False
        self.speaker: str | None = None

    def plan(self, text: str) -> list[Segment]:
        if not ENABLED:
            return [Segment(text, Delivery(rate=1.0, pitch=0.0, energy=1.0, noise=0.667, ending="none"))]
        segments: list[Segment] = []
        for sentence in (x for x in SENTENCE.split(text) if x.strip()):
            segments.extend(self._sentence(sentence))
        return segments

    def _sentence(self, sentence: str) -> list[Segment]:
        continuing = self.in_quote
        clauses = []
        for clause in (c for c in CLAUSE.split(sentence) if c.strip()):
            quoted_before = self.in_quote
            marks = len(QUOTE.findall(clause))
            if marks % 2:
                self.in_quote = not self.in_quote
            spoken = QUOTE.sub("", clause).strip()
            if re.search(r"\w", spoken):
                clauses.append((spoken, quoted_before or bool(marks)))

        has_dialogue = any(dialogue for _, dialogue in clauses)
        narration = " ".join(c for c, dialogue in clauses if not dialogue)
        tag_tone = tone_of(narration) if has_dialogue else None
        speaker = (speaker_of(sentence) or (self.speaker if continuing else None)) if has_dialogue else None
        self.speaker = speaker

        out = []
        for spoken, dialogue in clauses:
            delivery = NARRATOR
            if dialogue:
                tone = tone_of(spoken) or tag_tone or ("urgent" if "!" in spoken else None)
            else:
                tone = None if has_dialogue else tone_of(sentence)
            if tone:
                delivery = replace(delivery, **TONES[tone])
            if dialogue:
                delivery = replace(delivery, range=delivery.range * 1.06, energy=delivery.energy * 1.02)
                if speaker:
                    delivery = replace(delivery, pitch=delivery.pitch + voice_offset(speaker))
            ending, pause = ending_of(spoken)
            if dialogue and self.in_quote:
                pause = int(pause * 0.6)
            lift = 1.0 if ending == "rise" and QUESTION_WORDS.search(spoken) else 2.0
            out.append(Segment(spoken, replace(delivery, ending=ending, pause_ms=pause, lift=lift)))
        return out


def shape(audio: np.ndarray, rate: int, d: Delivery) -> np.ndarray:
    if audio.size == 0:
        return audio
    audio = audio.astype(np.float64)
    if ENABLED and (d.pitch != 0 or d.range != 1 or d.ending == "rise"):
        audio = _contour(audio, rate, d)
    audio = _soften(audio, rate)
    target = 0.075 * d.energy
    level = float(np.sqrt(np.mean(audio**2))) or 1.0
    audio = audio * (target / level)
    peak = float(np.max(np.abs(audio)))
    if peak > 0.95:
        audio *= 0.95 / peak
    fade = min(len(audio) // 4, int(rate * 0.012))
    if fade:
        ramp = np.linspace(0, 1, fade)
        audio[:fade] *= ramp
        audio[-fade:] *= ramp[::-1]
    return np.concatenate([audio, np.zeros(int(rate * d.pause_ms / 1000))]).astype(np.float32)


def _contour(audio: np.ndarray, rate: int, d: Delivery) -> np.ndarray:
    import pyworld as pw

    f0, t = pw.dio(audio, rate, frame_period=5.0)
    f0 = pw.stonemask(audio, f0, t, rate)
    sp = pw.cheaptrick(audio, f0, t, rate)
    ap = pw.d4c(audio, f0, t, rate)

    voiced = f0 > 0
    if not voiced.any():
        return audio
    log_f0 = np.log(np.where(voiced, f0, 1.0))
    centre = float(np.median(log_f0[voiced]))
    log_f0 = centre + (log_f0 - centre) * d.range

    semitones = np.full(len(f0), d.pitch)
    tail = min(len(f0), int(0.4 / 0.005))
    voiced_idx = np.flatnonzero(voiced)
    if tail and voiced_idx.size:
        end = voiced_idx[-1] + 1
        start = max(0, end - tail)
        ramp = np.linspace(0, 1, end - start) ** 1.5
        if d.ending == "rise":
            semitones[start:end] += d.lift * ramp
        elif d.ending == "fall":
            semitones[start:end] -= 1.5 * ramp
    shaped = np.where(voiced, np.exp(log_f0) * 2 ** (semitones / 12), 0.0)
    return pw.synthesize(shaped, sp, ap, rate, frame_period=5.0)


def _soften(audio: np.ndarray, rate: int, cutoff: float = 5500.0) -> np.ndarray:
    from scipy.signal import lfilter

    cutoff = min(cutoff, rate * 0.36)
    alpha = float(np.exp(-2 * np.pi * cutoff / rate))
    return 0.6 * lfilter([1 - alpha], [1, -alpha], audio) + 0.4 * audio


def describe(d: Delivery) -> str:
    pitch = "a low" if d.pitch <= -1.5 else "a slightly low" if d.pitch < 0 else "a slightly high" if d.pitch >= 1 else "a moderate"
    pace = "slowly" if d.rate < 0.9 else "quickly" if d.rate > 1.03 else "at a calm, measured pace"
    feel = "very expressive and animated" if d.range >= 1.3 else "expressive" if d.range >= 1.0 else "gentle and subdued"
    volume = "almost in a whisper" if d.energy < 0.6 else "softly" if d.energy < 0.9 else "clearly"
    return (f"A calm, natural storyteller with {pitch} pitch speaks {volume} and {pace}, in a relaxed conversational way; "
            f"the delivery is {feel}, never theatrical. Very clear, close-sounding audio with no background noise.")


LATIN_TOKEN = re.compile(r"[A-Za-z]")


# MMS has one voice per language, so a Tenglish sentence is spoken run by run: English words by the English voice.
def script_runs(text: str) -> list[str]:
    runs: list[tuple[bool, list[str]]] = []
    for token in text.split():
        latin = bool(LATIN_TOKEN.search(token))
        if runs and runs[-1][0] == latin:
            runs[-1][1].append(token)
        else:
            runs.append((latin, [token]))
    return [" ".join(tokens) for _, tokens in runs]
