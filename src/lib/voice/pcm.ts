import { TimeStretcher } from "./stretch";
import { analyzeFrame, matchesProfile, TimbreTracker, type VoiceProfile } from "./voiceProfile";
import type { AudioClock } from "./types";

export const INPUT_RATE = 16000;
export const OUTPUT_RATE = 24000;

export function downsampleToPcm16(input: Float32Array, inputRate: number, outputRate = INPUT_RATE): Int16Array {
  const ratio = inputRate / outputRate;
  const length = Math.floor(input.length / ratio);
  const out = new Int16Array(length);
  for (let i = 0; i < length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let k = start; k < end; k++) sum += input[k];
    const sample = Math.max(-1, Math.min(1, sum / (end - start)));
    out[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function base64ToPcm16(data: string): Int16Array {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length - (binary.length % 2));
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Int16Array(bytes.buffer);
}

const WORKLET = `
class Capture extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) this.port.postMessage(channel.slice(0));
    return true;
  }
}
registerProcessor("voxera-capture", Capture);
`;

const CHUNK_SECONDS = 0.08;

export type VoiceFocus = "off" | "normal" | "strong";

const FOCUS: Record<Exclude<VoiceFocus, "off">, { ratio: number; minLevel: number }> = {
  normal: { ratio: 2.5, minLevel: 0.008 },
  strong: { ratio: 4, minLevel: 0.02 },
};
const HOLD_MS = 700;
const FLOOR_FALL = 0.1;
const FLOOR_RISE = 0.005;
const PRE_ROLL_CHUNKS = 6;

let voiceFocus: VoiceFocus = "normal";
let voiceProfile: VoiceProfile | null = null;
let assistantSpeaking = false;

export function setVoiceFocus(level: VoiceFocus) {
  voiceFocus = level;
}

export function setVoiceProfile(profile: VoiceProfile | null) {
  voiceProfile = profile;
}

export function setAssistantSpeaking(speaking: boolean) {
  assistantSpeaking = speaking;
}

export function rmsOf(pcm: Int16Array): number {
  if (pcm.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < pcm.length; i++) sum += (pcm[i] / 0x8000) ** 2;
  return Math.sqrt(sum / pcm.length);
}

export interface GateFrame {
  rms: number;
  match: boolean | null;
}

const STREAK_NORMAL = 1;
const STREAK_WHILE_SPEAKING = 4;
// Measured on synthetic voices with a learned profile: other voices passed 0-13% while listening
// and 0-6% while Voxera spoke; the learned voice passed 100% and 74%.
const STREAK_WITH_PROFILE = 3;
const STRICT_LEVEL = 1.6;
const OWN_LEVEL = 0.4;

export class VoiceGate {
  private floor = 0.002;
  private openUntil = -Infinity;
  private streak = 0;

  admit(
    frame: GateFrame | number,
    nowMs: number,
    level: VoiceFocus,
    opts: { profile?: boolean; strict?: boolean; minLevel?: number } = {},
  ): { open: boolean; opened: boolean } {
    const { rms, match } = typeof frame === "number" ? { rms: frame, match: null } : frame;
    if (level === "off") return { open: true, opened: false };
    const { ratio, minLevel } = FOCUS[level];
    const threshold = Math.max(minLevel, opts.minLevel ?? 0, this.floor * ratio) * (opts.strict ? STRICT_LEVEL : 1);
    const wasOpen = nowMs < this.openUntil;
    const loud = rms >= threshold;
    const qualifies = loud && (!opts.profile || match === true);
    const continues = loud && (!opts.profile || match !== false);

    this.streak = qualifies ? this.streak + 1 : 0;
    const needed = opts.strict ? STREAK_WHILE_SPEAKING : opts.profile ? STREAK_WITH_PROFILE : STREAK_NORMAL;
    if ((!wasOpen && this.streak >= needed) || (wasOpen && continues)) this.openUntil = nowMs + HOLD_MS;
    const open = nowMs < this.openUntil;

    const rate = rms < this.floor ? FLOOR_FALL : FLOOR_RISE;
    this.floor = Math.min(0.05, Math.max(0.0005, this.floor + (rms - this.floor) * rate));
    return { open, opened: open && !wasOpen };
  }
}

export class MicCapture {
  private node: AudioWorkletNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private pending: Float32Array[] = [];
  private pendingLength = 0;
  private gate = new VoiceGate();
  private timbre = new TimbreTracker();
  private preRoll: Int16Array[] = [];
  muted = false;

  constructor(
    private ctx: AudioContext,
    private onChunk: (base64Pcm: string) => void,
  ) {}

  async start(mic: MediaStream): Promise<AnalyserNode> {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
    try {
      await this.ctx.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    this.source = this.ctx.createMediaStreamSource(mic);
    const analyser = this.ctx.createAnalyser();
    analyser.fftSize = 256;
    this.source.connect(analyser);

    this.node = new AudioWorkletNode(this.ctx, "voxera-capture");
    this.node.port.onmessage = (e) => this.collect(e.data as Float32Array);
    this.source.connect(this.node);
    return analyser;
  }

  private collect(frame: Float32Array) {
    if (this.muted) {
      this.pending = [];
      this.pendingLength = 0;
      return;
    }
    this.pending.push(frame);
    this.pendingLength += frame.length;
    if (this.pendingLength < this.ctx.sampleRate * CHUNK_SECONDS) return;

    const joined = new Float32Array(this.pendingLength);
    let offset = 0;
    for (const part of this.pending) {
      joined.set(part, offset);
      offset += part.length;
    }
    this.pending = [];
    this.pendingLength = 0;
    const pcm = downsampleToPcm16(joined, this.ctx.sampleRate);
    const features = analyzeFrame(pcm);
    const now = performance.now();
    this.timbre.push(features.bands, now);
    const profile = voiceProfile;
    const { open, opened } = this.gate.admit(
      {
        rms: features.rms,
        match: profile ? matchesProfile(profile, features.f0, this.timbre.distanceTo(profile.timbre)) : null,
      },
      now,
      voiceFocus,
      { profile: profile !== null, strict: assistantSpeaking, minLevel: profile ? profile.speechLevel * OWN_LEVEL : 0 },
    );
    if (!open) {
      this.preRoll.push(pcm);
      if (this.preRoll.length > PRE_ROLL_CHUNKS) this.preRoll.shift();
      this.onChunk(bytesToBase64(new Uint8Array(new Int16Array(pcm.length).buffer)));
      return;
    }
    if (opened) {
      for (const earlier of this.preRoll) this.onChunk(bytesToBase64(new Uint8Array(earlier.buffer)));
    }
    this.preRoll = [];
    this.onChunk(bytesToBase64(new Uint8Array(pcm.buffer)));
  }

  stop() {
    this.node?.port.close();
    this.node?.disconnect();
    this.source?.disconnect();
    this.node = null;
    this.source = null;
  }
}

const START_LEAD = 0.03;

export class PlaybackClock {
  private scheduled = 0;
  private played = 0;
  private end = 0;

  schedule(now: number, duration: number): number {
    const at = Math.max(now + START_LEAD, this.end);
    this.end = at + duration;
    this.scheduled += duration;
    return at;
  }

  read(now: number, playing: boolean): AudioClock {
    const remaining = playing ? Math.max(0, this.end - now) : 0;
    this.played = Math.min(this.scheduled, Math.max(this.played, this.scheduled - remaining));
    return { scheduled: this.scheduled, played: this.played };
  }

  flush(now: number, playing: boolean) {
    this.scheduled = this.read(now, playing).played;
    this.end = 0;
  }
}

let playbackSpeed = 1;

export function getPlaybackSpeed(): number {
  return playbackSpeed;
}

export function setPlaybackSpeed(speed: number) {
  playbackSpeed = Math.min(1.5, Math.max(0.75, speed));
}

const STRETCH_IDLE_MS = 150;

export class PcmPlayer {
  private clockState = new PlaybackClock();
  private stretcher: TimeStretcher | null = null;
  private stretchTimer: ReturnType<typeof setTimeout> | null = null;
  private active = new Set<AudioBufferSourceNode>();
  private playing = false;
  readonly analyser: AnalyserNode;

  constructor(
    private ctx: AudioContext,
    private onStart: () => void,
    private onStop: () => void,
  ) {
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.connect(ctx.destination);
  }

  enqueue(pcm: Int16Array, rate = OUTPUT_RATE) {
    if (pcm.length === 0) return;
    const samples = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i++) samples[i] = pcm[i] / 0x8000;
    if (this.stretcher && (this.stretcher.rate !== playbackSpeed || this.stretcherRate !== rate)) this.drainStretcher();
    if (playbackSpeed === 1) {
      this.play(samples, rate);
      return;
    }
    this.stretcher ??= new TimeStretcher(playbackSpeed, rate);
    this.stretcherRate = rate;
    this.play(this.stretcher.process(samples), rate);
    if (this.stretchTimer) clearTimeout(this.stretchTimer);
    this.stretchTimer = setTimeout(() => this.drainStretcher(), STRETCH_IDLE_MS);
  }

  private stretcherRate = OUTPUT_RATE;

  private drainStretcher() {
    if (this.stretchTimer) clearTimeout(this.stretchTimer);
    this.stretchTimer = null;
    const rest = this.stretcher?.flush();
    this.stretcher = null;
    if (rest) this.play(rest, this.stretcherRate);
  }

  private play(samples: Float32Array, rate: number) {
    if (samples.length === 0) return;
    const buffer = this.ctx.createBuffer(1, samples.length, rate);
    buffer.getChannelData(0).set(samples);

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.analyser);
    source.start(this.clockState.schedule(this.ctx.currentTime, buffer.duration));
    this.active.add(source);
    source.onended = () => {
      this.active.delete(source);
      if (this.active.size === 0 && this.playing) {
        this.playing = false;
        this.onStop();
      }
    };
    if (!this.playing) {
      this.playing = true;
      this.onStart();
    }
  }

  get isPlaying() {
    return this.playing;
  }

  clock(): AudioClock {
    return this.clockState.read(this.ctx.currentTime, this.playing);
  }

  flush() {
    if (this.stretchTimer) clearTimeout(this.stretchTimer);
    this.stretchTimer = null;
    this.stretcher = null;
    this.clockState.flush(this.ctx.currentTime, this.playing);
    for (const source of this.active) {
      source.onended = null;
      try {
        source.stop();
      } catch {}
    }
    this.active.clear();
    if (this.playing) {
      this.playing = false;
      this.onStop();
    }
  }
}
