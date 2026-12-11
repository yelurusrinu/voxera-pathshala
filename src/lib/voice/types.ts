import type { ToolDefinition } from "@/lib/realtime/tools";

export type Provider = "local" | "gemini";

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ToolResult {
  id: string;
  name: string;
  output: Record<string, unknown>;
}

export interface TranscriptOptions {
  append: boolean;
  final: boolean;
  at?: number;
}

export interface VoiceHandlers {
  closed(message: string): void;
  error(message: string): void;
  userSpeechStarted(): void;
  userSpeechStopped(): void;
  userTranscript(id: string, text: string, opts: TranscriptOptions): void;
  assistantTranscript(id: string, text: string, opts: TranscriptOptions): void;
  spokenText(text: string, at: number): void;
  assistantAudio(pcm: Int16Array, rate: number, at: number): void;
  speakingStarted(): void;
  speakingStopped(): void;
  toolCalls(calls: ToolCall[], spokeInSameTurn: boolean): void;
  turnCompleted(): void;
  resumed(cutMidTurn: boolean): void;
  summary(text: string | null): void;
  graded?(question: string, result: string | null): void;
}

export interface AudioClock {
  scheduled: number;
  played: number;
}

export interface VoiceTransport {
  readonly fixedLanguage: boolean;
  audioClock(): AudioClock;
  connect(mic: MediaStream): Promise<void>;
  greet(instructions: string): void;
  sendText(text: string): void;
  sendToolResults(results: ToolResult[], continueSpeaking: boolean): boolean;
  updateInstructions(full: string, stateNote: string): void;
  readonly gradesAnswers: boolean;
  armNotes(notes: { text: string; when?: string; unless?: string; otherwise?: string; check?: { id: string; question: string; answer: string } }[]): void;
  interrupt(): void;
  tell(note: string): void;
  requestSummary(prompt: string, input: string): boolean;
  forget(itemIds: string[]): void;
  setMuted(muted: boolean): void;
  getLevel(): number;
  playRecording(pcm: Int16Array, rate: number): number | null;
  close(): void;
}

export interface SessionGrant {
  provider: Provider;
  token: string;
  model: string;
  voice: string;
}

export interface TransportOptions {
  instructions: string;
  languageCode: string | null;
  mixed?: boolean;
  tools: ToolDefinition[];
  mint: () => Promise<SessionGrant>;
}

export function levelOf(analysers: AnalyserNode[]): number {
  let peak = 0;
  for (const analyser of analysers) {
    const data = new Uint8Array(analyser.fftSize);
    analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (const v of data) sum += ((v - 128) / 128) ** 2;
    peak = Math.max(peak, Math.sqrt(sum / data.length));
  }
  return Math.min(1, peak * 3);
}
