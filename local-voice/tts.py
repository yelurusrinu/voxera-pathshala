import os
import re
import threading

import numpy as np
import torch

import prosody

BACKEND = os.environ.get("LOCAL_TTS", "parler")
DEVICE = "mps" if torch.backends.mps.is_available() else "cpu"
# Measured on this M2: the MPS cache grew to 1.65 GB after a few sentences; emptying it after each one kept 0.49 GB, same speed.
MAX_VOICES = 3

SCRIPTS = [
    ("te", r"[ఀ-౿]"), ("ta", r"[஀-௿]"), ("kn", r"[ಀ-೿]"),
    ("ml", r"[ഀ-ൿ]"), ("bn", r"[ঀ-৿]"), ("gu", r"[઀-૿]"),
    ("pa", r"[਀-੿]"), ("or", r"[଀-୿]"), ("ur", r"[؀-ۿ]"),
    ("hi", r"[ऀ-ॿ]"),
]
MMS = {"en": "eng", "te": "tel", "hi": "hin", "ta": "tam", "kn": "kan", "ml": "mal", "mr": "mar",
       "bn": "ben", "gu": "guj", "pa": "pan", "or": "ory", "ur": "urd-script_arabic"}


def script_language(text: str, session: str | None) -> str:
    for code, pattern in SCRIPTS:
        if re.search(pattern, text):
            return "mr" if code == "hi" and session == "mr" else code
    return "en"


def to_pcm16(audio: np.ndarray) -> np.ndarray:
    peak = float(np.max(np.abs(audio))) if audio.size else 0.0
    if peak > 1.0:
        audio = audio / peak
    return (np.clip(audio, -1, 1) * 32767).astype(np.int16)


class Synthesizer:
    def __init__(self):
        self.name = BACKEND
        self.lock = threading.Lock()
        self.mms: dict[str, tuple] = {}
        self.planner = prosody.Planner()
        self.descriptions: dict[str, object] = {}

    def load(self):
        if self.name == "parler":
            try:
                self._load_parler()
                return
            except Exception as err:
                print(f"indic-parler-tts unavailable, using mms-tts: {err}", flush=True)
                self.name = "mms"
        # The first synthesis per voice took ~2.2 s versus ~0.3 s afterwards, so each voice is warmed at start.
        for sample, lang in (("Hello.", None), ("నమస్కారం.", "te"), ("नमस्ते।", "hi")):
            self.synthesize(sample, lang)

    def _load_parler(self):
        from parler_tts import ParlerTTSForConditionalGeneration
        from transformers import AutoTokenizer

        repo = "ai4bharat/indic-parler-tts"
        self.model = ParlerTTSForConditionalGeneration.from_pretrained(repo).to(DEVICE)
        self.tokenizer = AutoTokenizer.from_pretrained(repo)
        self.describer = AutoTokenizer.from_pretrained(self.model.config.text_encoder._name_or_path)
        self.rate = self.model.config.sampling_rate

    def _mms(self, lang: str):
        code = MMS.get(lang, "eng")
        if code in self.mms:
            self.mms[code] = self.mms.pop(code)
        else:
            while len(self.mms) >= MAX_VOICES:
                self.mms.pop(next(iter(self.mms)))
            from transformers import AutoTokenizer, VitsModel

            repo = f"facebook/mms-tts-{code}"
            self.mms[code] = (VitsModel.from_pretrained(repo).to(DEVICE), AutoTokenizer.from_pretrained(repo))
        return self.mms[code]

    def synthesize(self, text: str, session_language: str | None) -> tuple[np.ndarray, int]:
        with self.lock, torch.inference_mode():
            parts: list[np.ndarray] = []
            rate = 16000
            for segment in self.planner.plan(text):
                runs = prosody.script_runs(segment.text) if self.name == "mms" else [segment.text]
                for run in runs or [segment.text]:
                    audio, rate = self._render(prosody.Segment(run, segment.delivery), session_language)
                    parts.append(prosody.shape(audio, rate, segment.delivery))
            if DEVICE == "mps":
                torch.mps.empty_cache()
            if not parts:
                return np.zeros(0, dtype=np.int16), rate
            return to_pcm16(np.concatenate(parts)), rate

    def _render(self, segment: prosody.Segment, session_language: str | None) -> tuple[np.ndarray, int]:
        d = segment.delivery
        if self.name == "parler":
            description = self._description(prosody.describe(d))
            prompt = self.tokenizer(segment.text, return_tensors="pt").to(DEVICE)
            audio = self.model.generate(
                input_ids=description.input_ids,
                attention_mask=description.attention_mask,
                prompt_input_ids=prompt.input_ids,
                prompt_attention_mask=prompt.attention_mask,
            )
            return audio.cpu().numpy().squeeze(), self.rate

        model = None
        for lang in dict.fromkeys([script_language(segment.text, session_language), "en"]):
            model, tokenizer = self._mms(lang)
            spoken = segment.text
            if getattr(tokenizer, "is_uroman", False):
                import uroman

                spoken = uroman.Uroman().romanize_string(spoken)
            inputs = tokenizer(spoken, return_tensors="pt")
            # An empty token list arrives as a float tensor and crashes the embedding on MPS.
            if inputs["input_ids"].numel() == 0:
                continue
            inputs = {k: v.long().to(DEVICE) for k, v in inputs.items()}
            model.speaking_rate = d.rate
            model.noise_scale = d.noise
            return model(**inputs).waveform.cpu().numpy().squeeze(), model.config.sampling_rate
        return np.zeros(0), model.config.sampling_rate if model else 16000

    def _description(self, text: str):
        if text not in self.descriptions:
            self.descriptions[text] = self.describer(text, return_tensors="pt").to(DEVICE)
        return self.descriptions[text]
