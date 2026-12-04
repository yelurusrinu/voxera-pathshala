"use client";

import { Check, Mic, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui";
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
      <div className="rounded-card bg-violet-soft p-4" aria-live="polite">
        <p className="flex items-center gap-2 text-base font-semibold text-violet-strong">
          <span className="size-2.5 animate-pulse rounded-full bg-danger" aria-hidden="true" /> Recording · <span className="tabular-nums">{phase.left}</span> seconds left
        </p>
        <p className="mt-2 text-base text-ink">Read this out loud in your normal voice:</p>
        <p className="mt-1.5 border-l-[3px] border-violet pl-3 font-display text-lg italic leading-snug text-ink">“{PROMPT}”</p>
        <p className="mt-2 text-sm text-muted">Any language is fine. Ask others nearby to stay quiet for a moment.</p>
      </div>
    );
  }

  return (
    <div>
      {profile ? (
        <div className="rounded-card bg-success-soft p-3.5">
          <p className="flex items-center gap-2 text-base font-semibold text-success">
            <Check size={18} aria-hidden="true" /> Voxera knows your voice
          </p>
          <p className="mt-0.5 pl-[26px] text-sm text-muted">Other voices in the room will be ignored.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" size="md" icon={<RotateCcw size={16} />} onClick={() => void learn()}>
              Record again
            </Button>
            <Button variant="ghost" size="md" icon={<Trash2 size={16} />} onClick={forget} className="text-danger hover:bg-danger-soft">
              Forget my voice
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void learn()}
          className="group flex min-h-14 w-full items-center gap-3 rounded-btn py-1 text-left transition-colors"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-violet-soft text-violet-strong transition-colors group-hover:bg-violet group-hover:text-on-accent">
            <Mic size={20} aria-hidden="true" />
          </span>
          <span className="flex flex-col gap-0.5 leading-tight">
            <span className="text-base font-semibold text-ink group-hover:text-violet-strong">Teach Voxera my voice</span>
            <span className="text-sm text-muted">Takes 6 seconds. Stops other voices from interrupting.</span>
          </span>
        </button>
      )}
      {phase.kind === "failed" && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {phase.message}
        </p>
      )}
    </div>
  );
}
