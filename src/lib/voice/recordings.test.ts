import { describe, expect, it } from "vitest";
import { joinAudio, recordingKey } from "./recordings";

describe("narration recordings", () => {
  it("keys a recording by book, engine, voice, language and passage", () => {
    const key = recordingKey({ bookId: "alice", engine: "local", voice: "indic-parler-tts", language: "Telugu", chunk: 4 });
    expect(key).toBe("alice|local|indic-parler-tts|telugu|4");
    expect(recordingKey({ bookId: "alice", engine: "local", voice: "indic-parler-tts", language: "Hindi", chunk: 4 })).not.toBe(key);
  });

  it("joins audio chunks in order", () => {
    const joined = joinAudio([
      { pcm: new Int16Array([1, 2]), rate: 24000 },
      { pcm: new Int16Array([3]), rate: 24000 },
    ]);
    expect(joined?.rate).toBe(24000);
    expect([...(joined?.pcm ?? [])]).toEqual([1, 2, 3]);
  });

  it("refuses to join chunks at different sample rates or nothing", () => {
    expect(joinAudio([{ pcm: new Int16Array([1]), rate: 24000 }, { pcm: new Int16Array([1]), rate: 16000 }])).toBeNull();
    expect(joinAudio([])).toBeNull();
  });
});
