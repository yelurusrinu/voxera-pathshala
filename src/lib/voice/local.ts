import { base64ToPcm16, MicCapture, PcmPlayer } from "./pcm";
import { LOCAL_MAX_INSTRUCTIONS_CHARS } from "@/lib/realtime/config";
import {
  levelOf,
  type AudioClock,
  type SessionGrant,
  type ToolResult,
  type TransportOptions,
  type VoiceHandlers,
  type VoiceTransport,
} from "./types";

const SETUP_TIMEOUT_MS = 15000;

interface ServerMessage {
  type: string;
  turn?: number;
  text?: string;
  audio?: string;
  rate?: number;
  message?: string;
  spoke?: boolean;
  question?: string;
  result?: string | null;
  calls?: { id: string; name: string; args: Record<string, unknown> }[];
}

export class LocalTransport implements VoiceTransport {
  readonly fixedLanguage = true;
  readonly gradesAnswers = true;
  private ws: WebSocket | null = null;
  private audioCtx: AudioContext | null = null;
  private capture: MicCapture | null = null;
  private player: PcmPlayer | null = null;
  private analysers: AnalyserNode[] = [];
  private counter = 0;
  private userId: string | null = null;
  private assistantId: string | null = null;
  private lastTurn = -1;
  private droppedTurn = -1;
  private closing = false;

  constructor(
    private grant: SessionGrant,
    private handlers: VoiceHandlers,
    private opts: TransportOptions,
  ) {}

  async connect(mic: MediaStream): Promise<void> {
    this.audioCtx = new AudioContext();
    this.player = new PcmPlayer(
      this.audioCtx,
      () => this.handlers.speakingStarted(),
      () => this.handlers.speakingStopped(),
    );
    this.capture = new MicCapture(this.audioCtx, (data) => this.send({ type: "audio", data }));
    const micAnalyser = await this.capture.start(mic);
    this.analysers = [micAnalyser, this.player.analyser];

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(this.grant.token);
      this.ws = ws;
      let ready = false;
      const timer = setTimeout(() => {
        if (!ready) {
          ws.close();
          reject(new Error("The local voice server did not answer in time."));
        }
      }, SETUP_TIMEOUT_MS);

      ws.onopen = () =>
        this.send({
          type: "setup",
          instructions: fitLocal(this.opts.instructions),
          tools: this.opts.tools,
          language: this.opts.languageCode,
          mixed: this.opts.mixed ?? false,
        });

      ws.onmessage = (e) => {
        const msg = JSON.parse(String(e.data)) as ServerMessage;
        if (msg.type === "ready" && !ready) {
          ready = true;
          clearTimeout(timer);
          resolve();
          return;
        }
        this.onMessage(msg);
      };

      ws.onclose = () => {
        clearTimeout(timer);
        if (this.ws !== ws) return;
        if (!ready) {
          reject(new Error("Could not reach the local voice server. Start it with local-voice/start.sh."));
          return;
        }
        if (!this.closing) {
          this.handlers.closed("The local voice server stopped. Your place is saved; tap the orb to continue.");
        }
      };
    });
  }

  private send(message: Record<string, unknown>) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
  }

  private stale(msg: ServerMessage) {
    return msg.turn !== undefined && msg.turn <= this.droppedTurn;
  }

  private onMessage(msg: ServerMessage) {
    if (msg.turn !== undefined) this.lastTurn = Math.max(this.lastTurn, msg.turn);
    switch (msg.type) {
      case "user_started":
        this.userId = `l_user_${++this.counter}`;
        this.handlers.userSpeechStarted();
        return;
      case "interrupted":
        this.player?.flush();
        this.endAssistant();
        return;
      case "user_stopped":
        this.userId = null;
        this.handlers.userSpeechStopped();
        return;
      case "user_transcript": {
        const id = this.userId ?? `l_user_${++this.counter}`;
        this.userId = null;
        this.handlers.userTranscript(id, msg.text ?? "", { append: false, final: true });
        this.handlers.userSpeechStopped();
        return;
      }
      case "assistant": {
        if (this.stale(msg) || !msg.audio || !this.player) return;
        const before = this.player.clock().scheduled;
        const pcm = base64ToPcm16(msg.audio);
        this.player.enqueue(pcm, msg.rate);
        this.handlers.assistantAudio(pcm, msg.rate ?? 24000, before);
        this.assistantId ??= `l_assistant_${++this.counter}`;
        const text = `${msg.text ?? ""} `;
        this.handlers.assistantTranscript(this.assistantId, text, { append: true, final: false, at: before });
        this.handlers.spokenText(text, before);
        return;
      }
      case "tool_calls":
        if (this.stale(msg) || !msg.calls?.length) return;
        this.handlers.toolCalls(msg.calls, Boolean(msg.spoke));
        return;
      case "graded":
        this.handlers.graded?.(String(msg.question ?? ""), typeof msg.result === "string" ? msg.result : null);
        break;
      case "turn_complete":
        if (this.stale(msg)) return;
        this.endAssistant();
        this.handlers.turnCompleted();
        return;
      case "error":
        this.handlers.error(msg.message ?? "The local voice server reported an error.");
        return;
    }
  }

  private endAssistant() {
    if (this.assistantId) this.handlers.assistantTranscript(this.assistantId, "", { append: true, final: true });
    this.assistantId = null;
  }

  greet(instructions: string) {
    this.send({ type: "greet", text: instructions });
  }

  sendText(text: string) {
    this.stopSpeaking();
    this.send({ type: "text", text });
  }

  sendToolResults(results: ToolResult[], continueSpeaking: boolean) {
    if (results.length === 0) return false;
    this.send({ type: "tool_results", results, respond: continueSpeaking });
    return true;
  }

  armNotes(notes: Parameters<VoiceTransport["armNotes"]>[0]) {
    this.send({ type: "armed_notes", notes });
  }

  updateInstructions(full: string, stateNote: string) {
    this.send({ type: "instructions", text: fitLocal(full) });
    this.send({ type: "note", text: stateNote });
  }

  private stopSpeaking() {
    this.droppedTurn = this.lastTurn;
    this.player?.flush();
    this.endAssistant();
  }

  interrupt() {
    this.stopSpeaking();
    this.send({ type: "interrupt" });
  }

  tell(note: string) {
    this.send({ type: "note", text: note });
  }

  audioClock(): AudioClock {
    return this.player?.clock() ?? { scheduled: 0, played: 0 };
  }

  requestSummary(): boolean {
    return false;
  }

  forget() {}

  setMuted(muted: boolean) {
    if (this.capture) this.capture.muted = muted;
    if (muted) this.send({ type: "audio_end" });
  }

  playRecording(pcm: Int16Array, rate: number): number | null {
    if (!this.player) return null;
    const at = this.player.clock().scheduled;
    this.player.enqueue(pcm, rate);
    return at;
  }

  getLevel() {
    return levelOf(this.analysers);
  }

  close() {
    this.closing = true;
    this.capture?.stop();
    this.player?.flush();
    this.ws?.close();
    void this.audioCtx?.close().catch(() => {});
    this.analysers = [];
  }
}

function fitLocal(text: string): string {
  if (text.length <= LOCAL_MAX_INSTRUCTIONS_CHARS) return text;
  const tail = Math.floor(LOCAL_MAX_INSTRUCTIONS_CHARS / 3);
  return `${text.slice(0, LOCAL_MAX_INSTRUCTIONS_CHARS - tail)}\n…\n${text.slice(-tail)}`;
}
