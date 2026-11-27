import numpy as np

RATE = 16000


class SpeechDetector:
    # Measured on mic clips: 200 ms padding kept the first Telugu word, which the 30 ms default clipped.
    def __init__(self, pad_ms: int = 200, gap_s: float = 0.25):
        self.pad_ms = pad_ms
        self.gap = int(RATE * gap_s)
        self.model = None

    def load(self):
        from silero_vad import load_silero_vad

        self.model = load_silero_vad()

    def speech_only(self, pcm: np.ndarray) -> np.ndarray:
        if self.model is None:
            self.load()
        import torch
        from silero_vad import get_speech_timestamps

        audio = pcm.astype(np.float32) / 32768.0
        spans = get_speech_timestamps(torch.from_numpy(audio), self.model, sampling_rate=RATE, speech_pad_ms=self.pad_ms)
        if not spans:
            return pcm[:0]
        silence = np.zeros(self.gap, dtype=pcm.dtype)
        parts = []
        for span in spans:
            parts += [pcm[span["start"]:span["end"]], silence]
        return np.concatenate(parts[:-1])


class SpeechStream:
    WINDOW = 512

    def __init__(self):
        from silero_vad import load_silero_vad

        self.model = load_silero_vad()
        self.rest = np.zeros(0, dtype=np.float32)

    def reset(self):
        self.model.reset_states()
        self.rest = self.rest[:0]

    def probability(self, pcm: np.ndarray) -> float:
        import torch

        audio = np.concatenate([self.rest, pcm.astype(np.float32) / 32768.0])
        usable = len(audio) // self.WINDOW * self.WINDOW
        self.rest = audio[usable:]
        best = 0.0
        with torch.no_grad():
            for i in range(0, usable, self.WINDOW):
                best = max(best, float(self.model(torch.from_numpy(audio[i:i + self.WINDOW]), RATE)))
        return best
