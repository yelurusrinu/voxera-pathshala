import { describe, expect, it } from "vitest";
import { detectScript, nextLanguage } from "./detectLanguage";
import { base64ToPcm16, bytesToBase64, downsampleToPcm16, rmsOf, VoiceGate, PlaybackClock } from "./pcm";

describe("language detection", () => {
  it("recognises Indian and other scripts", () => {
    expect(detectScript("అవును, తెలుగులో వివరించు")).toEqual({ kind: "language", language: "Telugu" });
    expect(detectScript("हाँ, हिंदी में समझाओ")).toEqual({ kind: "language", language: "Hindi" });
    expect(detectScript("ஆம், தமிழில் விளக்கு")).toEqual({ kind: "language", language: "Tamil" });
    expect(detectScript("はい、日本語で説明して")).toEqual({ kind: "language", language: "Japanese" });
    expect(detectScript("Yes, please start reading")).toEqual({ kind: "latin" });
    expect(detectScript("…")).toEqual({ kind: "unknown" });
  });

  it("switches when the listener changes script", () => {
    expect(nextLanguage("ఆ కుందేలు ఎవరు?", null)).toBe("Telugu");
    expect(nextLanguage("यह खरगोश कौन है?", "Telugu")).toBe("Hindi");
  });

  it("does not change when nothing changed", () => {
    expect(nextLanguage("ఇంకా చెప్పు", "Telugu")).toBeUndefined();
    expect(nextLanguage("पुढे सांग", "Marathi")).toBeUndefined();
    expect(nextLanguage("What happens next in the story?", "English")).toBeUndefined();
    expect(nextLanguage("What happens next in the story?", null)).toBeUndefined();
  });

  it("ignores a short English interjection in a Telugu conversation", () => {
    expect(nextLanguage("okay continue", "Telugu")).toBeUndefined();
    expect(nextLanguage("ok", "Telugu")).toBeUndefined();
  });

  it("returns to following the speaker after a full English sentence", () => {
    expect(nextLanguage("Can you explain that part to me again", "Telugu")).toBeNull();
  });

  it("treats a mostly-Telugu sentence with English words as Telugu", () => {
    expect(nextLanguage("ఆ rabbit ఎక్కడికి వెళ్ళింది", "English")).toBe("Telugu");
  });
});

describe("pcm helpers", () => {
  it("downsamples 48 kHz to 16 kHz by averaging", () => {
    const input = new Float32Array(48000).fill(0.5);
    const out = downsampleToPcm16(input, 48000);
    expect(out.length).toBe(16000);
    expect(out[100]).toBe(Math.floor(0.5 * 0x7fff));
  });

  it("clips out-of-range samples", () => {
    const out = downsampleToPcm16(new Float32Array([2, 2, 2, -2, -2, -2]), 48000);
    expect([...out]).toEqual([0x7fff, -0x8000]);
  });

  it("round-trips PCM through base64", () => {
    const pcm = new Int16Array([0, 1, -1, 32767, -32768, 1234]);
    expect([...base64ToPcm16(bytesToBase64(new Uint8Array(pcm.buffer)))]).toEqual([...pcm]);
  });
});

describe("playback clock", () => {
  it("counts queued audio and how much of it has played", () => {
    const clock = new PlaybackClock();
    clock.schedule(10, 1);
    clock.schedule(10, 1);
    clock.schedule(10, 2);
    expect(clock.read(10, true)).toEqual({ scheduled: 4, played: 0 });
    expect(clock.read(11.53, true).played).toBeCloseTo(1.5);
    expect(clock.read(20, false)).toEqual({ scheduled: 4, played: 4 });
  });

  it("drops scheduled to played when flushed mid-way", () => {
    const clock = new PlaybackClock();
    clock.schedule(0, 2);
    clock.schedule(0, 2);
    clock.flush(1.03, true);
    const after = clock.read(1.03, false);
    expect(after.played).toBeCloseTo(1);
    expect(after.scheduled).toBe(after.played);

    clock.schedule(5, 1);
    expect(clock.read(5, true).scheduled).toBeCloseTo(2);
    expect(clock.read(5.53, true).played).toBeCloseTo(1.5);
  });

  it("never reports more played than scheduled, and played never goes back", () => {
    const clock = new PlaybackClock();
    let last = 0;
    for (let t = 0; t < 6; t += 0.25) {
      if (t < 3) clock.schedule(t, 0.2);
      if (t === 2) clock.flush(t, true);
      const { scheduled, played } = clock.read(t, true);
      expect(played).toBeGreaterThanOrEqual(last);
      expect(played).toBeLessThanOrEqual(scheduled);
      expect(played).toBeGreaterThanOrEqual(0);
      last = played;
    }
  });
});

describe("voice gate", () => {
  const run = (gate: VoiceGate, levels: number[], level: "normal" | "strong" = "normal", start = 0) =>
    levels.map((rms, i) => gate.admit(rms, start + i * 80, level).open);

  it("passes close speech after a quiet room", () => {
    const gate = new VoiceGate();
    run(gate, Array(30).fill(0.002));
    expect(run(gate, [0.08, 0.1, 0.09], "normal", 3000)).toEqual([true, true, true]);
  });

  it("keeps out background talk that is only a little above the room's noise", () => {
    const gate = new VoiceGate();
    run(gate, Array(50).fill(0.004));
    expect(run(gate, Array(20).fill(0.006), "normal", 5000).some(Boolean)).toBe(false);
  });

  it("adapts to a noisy room so steady noise is not treated as speech", () => {
    const gate = new VoiceGate();
    const result = run(gate, Array(200).fill(0.015));
    expect(result.slice(-50).some(Boolean)).toBe(false);
    expect(run(gate, [0.12], "normal", 20000)).toEqual([true]);
  });

  it("holds open briefly through the gaps between words", () => {
    const gate = new VoiceGate();
    run(gate, Array(30).fill(0.002));
    expect(run(gate, [0.1, 0.003, 0.003, 0.003, 0.1], "normal", 3000)).toEqual([true, true, true, true, true]);
    const closes = run(gate, Array(12).fill(0.002), "normal", 3400);
    expect(closes.at(-1)).toBe(false);
  });

  it("is stricter in strong mode and passes everything when off", () => {
    const strong = new VoiceGate();
    run(strong, Array(30).fill(0.002), "strong");
    expect(run(strong, Array(5).fill(0.012), "strong", 3000).some(Boolean)).toBe(false);
    expect(new VoiceGate().admit(0, 0, "off").open).toBe(true);
  });

  it("measures loudness", () => {
    expect(rmsOf(new Int16Array([0, 0]))).toBe(0);
    expect(rmsOf(new Int16Array([16384, -16384]))).toBeCloseTo(0.5, 5);
  });
});
