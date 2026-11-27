"use client";

import { Mic, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { downsampleToPcm16, setVoiceProfile } from "@/lib/voice/pcm";
import { analyzeFrame, buildProfile, loadProfile, saveProfile, type FrameFeatures, type VoiceProfile } from "@/lib/voice/voiceProfile";

const RECORD_MS = 6000;
const FRAME_MS = 80;
const PROMPT =
  "Hello Voxera, this is my voice. Please listen to me and ignore the other voices around me.";

type Phase = { kind: "idle" } | { kind: "recording"; left: number } | { kind: "failed"; message: string };

async function recordFrames(onTick: (left: number) => void): Promise<FrameFeatures[]> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  const ctx = new AudioContext();
  try {
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buffer = new Float32Array(analyser.fftSize);
    const frameSamples = Math.round((ctx.sampleRate * FRAME_MS) / 1000);
    const frames: FrameFeatures[] = [];
    const started = performance.now();
    await new Promise<void>((resolve) => {
      const id = setInterval(() => {
        analyser.getFloatTimeDomainData(buffer);
        frames.push(analyzeFrame(downsampleToPcm16(buffer.slice(-frameSamples), ctx.sampleRate)));
        const left = RECORD_MS - (performance.now() - started);
        onTick(Math.max(0, Math.ceil(left / 1000)));
        if (left <= 0) {
          clearInterval(id);
          resolve();
        }
      }, FRAME_MS);
    });
    return frames;
  } finally {
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close().catch(() => {});
  }
}

export function VoiceEnroll() {
  const [profile, setProfile] = useState<VoiceProfile | null>(loadProfile);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });

  const learn = async () => {
    setPhase({ kind: "recording", left: RECORD_MS / 1000 });
    try {
      const frames = await recordFrames((left) => setPhase({ kind: "recording", left }));
      const learned = buildProfile(frames);
      if (!learned) {
        setPhase({ kind: "failed", message: "I couldn't hear enough of your voice. Try again a little closer to the microphone." });
        return;
      }
      saveProfile(learned);
      setVoiceProfile(learned);
      setProfile(learned);
      setPhase({ kind: "idle" });
    } catch {
      setPhase({ kind: "failed", message: "Microphone access was blocked. Allow it and try again." });
    }
  };

  const forget = () => {
    saveProfile(null);
    setVoiceProfile(null);
    setProfile(null);
  };

  if (phase.kind === "recording") {
    return (
      <div className="mt-3 rounded-xl border border-violet/40 bg-violet/[0.06] p-3" aria-live="polite">
        <div className="flex items-center gap-2 text-xs font-medium text-violet">
          <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" /> Listening to your voice · {phase.left}s
        </div>
        <p className="mt-2 font-serif text-sm leading-snug text-ink">Read this aloud in your normal voice:</p>
        <p className="mt-1 font-serif text-sm italic leading-snug text-ink/80">“{PROMPT}”</p>
        <p className="mt-1.5 text-[11px] text-muted">Any language is fine. Keep other people quiet for these few seconds.</p>
      </div>
    );
  }

  return (
    <div className="mt-3">
      {profile ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-line px-3 py-2">
          <span className="flex flex-col leading-tight">
            <span className="text-sm text-ink">Your voice is learned</span>
            <span className="text-xs text-muted">Around {Math.round(profile.median)} Hz · other voices are ignored</span>
          </span>
          <span className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void learn()}
              aria-label="Learn my voice again"
              title="Learn again"
              className="rounded-full p-1.5 text-muted transition hover:bg-soft hover:text-ink"
            >
              <RotateCcw size={14} />
            </button>
            <button
              type="button"
              onClick={forget}
              aria-label="Forget my voice"
              title="Forget my voice"
              className="rounded-full p-1.5 text-muted transition hover:bg-danger-soft hover:text-danger"
            >
              <Trash2 size={14} />
            </button>
          </span>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void learn()}
          className="flex w-full items-center gap-2.5 rounded-xl border border-dashed border-violet/50 px-3 py-2.5 text-left text-sm text-violet transition hover:bg-violet/[0.06]"
        >
          <Mic size={16} />
          <span className="flex flex-col leading-tight">
            Teach Voxera my voice
            <span className="text-xs text-muted">6 seconds · so background voices can&apos;t interrupt</span>
          </span>
        </button>
      )}
      {phase.kind === "failed" && <p className="mt-1.5 text-xs text-danger">{phase.message}</p>}
    </div>
  );
}
