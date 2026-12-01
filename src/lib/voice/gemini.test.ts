import { afterEach, describe, expect, it, vi } from "vitest";
import { GeminiTransport, isSpeech } from "./gemini";
import type { VoiceHandlers } from "./types";

afterEach(() => {
  vi.unstubAllGlobals();
});

function rig() {
  vi.stubGlobal("WebSocket", { OPEN: 1 });
  const events: string[] = [];
  const handlers = new Proxy({} as VoiceHandlers, {
    get: (_t, key: string) => (...args: unknown[]) => events.push(`${key}${key === "resumed" ? `:${args[0]}` : ""}`),
  });
  const transport = new GeminiTransport({ provider: "gemini", token: "t", model: "m", voice: "v" }, handlers, {
    instructions: "",
    languageCode: null,
    tools: [],
    mint: async () => ({ provider: "gemini", token: "t2", model: "m", voice: "v" }),
  });
  const player = {
    isPlaying: false,
    enqueue: vi.fn(() => {
      player.isPlaying = true;
    }),
    flush: vi.fn(() => {
      events.push("flush");
      player.isPlaying = false;
    }),
    clock: () => ({ scheduled: 0, played: 0 }),
  };
  const sent: Record<string, unknown>[] = [];
  const ws = { readyState: 1, send: (d: string) => sent.push(JSON.parse(d)) };
  const inner = transport as unknown as {
    player: typeof player;
    ws: typeof ws;
    ready: boolean;
    everReady: boolean;
    onMessage(msg: unknown): void;
  };
  inner.player = player;
  inner.ws = ws;
  inner.ready = true;
  inner.everReady = true;
  const audio = { serverContent: { modelTurn: { parts: [{ inlineData: { data: "AAAAAA==" } }] }, outputTranscription: { text: "Alice was" } } };
  return { transport, inner, player, events, sent, audio };
}

describe("isSpeech", () => {
  it("ignores noise markers and punctuation", () => {
    expect(isSpeech(" ")).toBe(false);
    expect(isSpeech(" …")).toBe(false);
    expect(isSpeech("<noise>")).toBe(false);
    expect(isSpeech("[inaudible] .")).toBe(false);
  });

  it("accepts words in any script", () => {
    expect(isSpeech("wait")).toBe(true);
    expect(isSpeech("ఆపు")).toBe(true);
  });
});

describe("GeminiTransport barge-in", () => {
  it("flushes audio still buffered after turnComplete when the listener speaks, noting the interruption first", () => {
    const { inner, player, events, audio } = rig();
    inner.onMessage(audio);
    inner.onMessage({ serverContent: { turnComplete: true } });
    events.length = 0;
    inner.onMessage({ serverContent: { inputTranscription: { text: "what is that" } } });
    expect(events.slice(0, 2)).toEqual(["userSpeechStarted", "flush"]);
    expect(player.isPlaying).toBe(false);
  });

  it("leaves reading alone for noise and for speech Gemini did not interrupt mid-generation", () => {
    const { inner, player, events, audio } = rig();
    inner.onMessage(audio);
    events.length = 0;
    inner.onMessage({ serverContent: { inputTranscription: { text: "<noise>" } } });
    inner.onMessage({ serverContent: { inputTranscription: { text: "mm" } } });
    expect(events).not.toContain("userSpeechStarted");
    expect(player.flush).not.toHaveBeenCalled();
  });

  it("honours a real barge-in after text was sent while only local audio played", () => {
    const { transport, inner, events, audio } = rig();
    inner.onMessage(audio);
    inner.onMessage({ serverContent: { turnComplete: true } });
    transport.sendText("who is she?");
    inner.onMessage(audio);
    events.length = 0;
    inner.onMessage({ serverContent: { interrupted: true } });
    expect(events).toContain("userSpeechStarted");
  });

  it("plays the reply to a typed message once Gemini confirms the cut, without waiting for turnComplete", () => {
    const { transport, inner, player, events, audio } = rig();
    inner.onMessage(audio);
    transport.sendText("who is she?");
    inner.onMessage({ serverContent: { interrupted: true } });
    expect(events).not.toContain("userSpeechStarted");
    player.enqueue.mockClear();
    inner.onMessage(audio);
    expect(player.enqueue).toHaveBeenCalledTimes(1);
  });
});

describe("GeminiTransport reconnect", () => {
  it("queues messages while reconnecting, sends them after setup and reports a turn cut mid-generation", async () => {
    const { transport, inner, events, audio } = rig();
    inner.onMessage(audio);
    const sockets: { sent: string[]; readyState: number; send(d: string): void; onmessage?: (e: { data: string }) => void }[] = [];
    vi.stubGlobal(
      "WebSocket",
      Object.assign(
        class {
          sent: string[] = [];
          readyState = 1;
          onmessage?: (e: { data: string }) => void;
          constructor() {
            sockets.push(this);
          }
          send(d: string) {
            this.sent.push(d);
          }
          close() {}
        },
        { OPEN: 1 },
      ),
    );
    const opening = (transport as unknown as { open(token: string): Promise<void> }).open("t2");
    transport.sendToolResults([{ id: "c1", name: "search_book", output: { ok: true } }]);
    expect(sockets[0].sent).toHaveLength(0);
    sockets[0].onmessage?.({ data: JSON.stringify({ setupComplete: {} }) });
    await opening;
    expect(sockets[0].sent.some((d) => d.includes('"c1"'))).toBe(true);
    expect(events).toContain("resumed:true");
  });
});
