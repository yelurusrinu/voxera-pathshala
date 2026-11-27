import { describe, expect, it } from "vitest";
import { VoiceGate } from "./pcm";
import { analyzeFrame, buildProfile, matchesProfile, type FrameFeatures } from "./voiceProfile";

const RATE = 16000;

function voice(f0: number, amplitude = 0.3, samples = 1280, phase = 0): Int16Array {
  const out = new Int16Array(samples);
  for (let i = 0; i < samples; i++) {
    const t = (i + phase) / RATE;
    const v = Math.sin(2 * Math.PI * f0 * t) + 0.5 * Math.sin(2 * Math.PI * 2 * f0 * t) + 0.25 * Math.sin(2 * Math.PI * 3 * f0 * t);
    out[i] = Math.round((v / 1.75) * amplitude * 0x7fff);
  }
  return out;
}

function noise(amplitude: number, samples = 1280, seed = 7): Int16Array {
  const out = new Int16Array(samples);
  let s = seed;
  for (let i = 0; i < samples; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    out[i] = Math.round(((s / 0x7fffffff) * 2 - 1) * amplitude * 0x7fff);
  }
  return out;
}

describe("pitch analysis", () => {
  it("finds the pitch of a male and a female voice", () => {
    expect(analyzeFrame(voice(120)).f0).toBeGreaterThan(115);
    expect(analyzeFrame(voice(120)).f0).toBeLessThan(125);
    expect(analyzeFrame(voice(220)).f0).toBeGreaterThan(212);
    expect(analyzeFrame(voice(220)).f0).toBeLessThan(228);
  });

  it("reports no pitch for silence or hiss", () => {
    expect(analyzeFrame(new Int16Array(1280)).f0).toBeNull();
    expect(analyzeFrame(noise(0.2)).f0).toBeNull();
  });

  it("builds a profile around the speaker's pitch range and needs enough speech", () => {
    const frames: FrameFeatures[] = [];
    for (let i = 0; i < 40; i++) frames.push(analyzeFrame(voice(110 + (i % 30), 0.3, 1280, i * 37)));
    const profile = buildProfile(frames)!;
    expect(profile.median).toBeGreaterThan(110);
    expect(profile.median).toBeLessThan(140);
    expect(matchesProfile(profile, 125, 0)).toBe(true);
    expect(matchesProfile(profile, 125, null)).toBeNull();
    expect(matchesProfile(profile, 125, profile.timbreLimit + 1)).toBe(false);
    expect(matchesProfile(profile, 230, 0)).toBe(false);
    expect(matchesProfile(profile, null)).toBeNull();
    expect(profile.timbre).toHaveLength(16);
    expect(buildProfile(frames.slice(0, 5))).toBeNull();
  });
});

describe("voice gate with a learned voice", () => {
  const profile = { low: 95, high: 170, median: 125, speechLevel: 0.08, timbre: Array(16).fill(0), timbreLimit: 99 };
  const frame = (pcm: Int16Array) => {
    const f = analyzeFrame(pcm);
    return { rms: f.rms, match: f.f0 === null ? null : matchesProfile(profile, f.f0, 0) };
  };
  const settle = (gate: VoiceGate) => {
    for (let i = 0; i < 30; i++) gate.admit({ rms: 0.002, match: null }, i * 80, "normal", { profile: true });
  };

  it("lets the learned voice through after three matching frames, so a stray match cannot open it", () => {
    const gate = new VoiceGate();
    settle(gate);
    const run = [0, 1, 2].map((i) => gate.admit(frame(voice(125, 0.3, 1280, i * 41)), 3000 + i * 80, "normal", { profile: true }).open);
    expect(run).toEqual([false, false, true]);
  });

  it("keeps out a loud voice at a different pitch, like a TV or another person", () => {
    const gate = new VoiceGate();
    settle(gate);
    const results = Array.from({ length: 15 }, (_, i) =>
      gate.admit(frame(voice(230, 0.3, 1280, i * 53)), 3000 + i * 80, "normal", { profile: true }).open,
    );
    expect(results.some(Boolean)).toBe(false);
  });

  it("needs a sustained match before interrupting while Voxera speaks, so a short sound cannot cut in", () => {
    const gate = new VoiceGate();
    settle(gate);
    const strict = { profile: true, strict: true };
    expect(gate.admit(frame(voice(125)), 3000, "normal", strict).open).toBe(false);
    expect(gate.admit({ rms: 0.002, match: null }, 3080, "normal", strict).open).toBe(false);
    const run = [0, 1, 2, 3].map((i) => gate.admit(frame(voice(125, 0.3, 1280, i * 41)), 3200 + i * 80, "normal", strict).open);
    expect(run).toEqual([false, false, false, true]);
  });

  it("keeps the gate open through consonants once the learned voice is speaking", () => {
    const gate = new VoiceGate();
    settle(gate);
    for (let i = 0; i < 3; i++) gate.admit(frame(voice(125, 0.3, 1280, i * 41)), 3000 + i * 80, "normal", { profile: true });
    expect(gate.admit({ rms: 0.05, match: null }, 3600, "normal", { profile: true }).open).toBe(true);
  });
});
