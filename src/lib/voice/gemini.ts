import { GEMINI_WS_URL } from "@/lib/realtime/config";
import type { ToolDefinition } from "@/lib/realtime/tools";
import { INPUT_RATE, MicCapture, OUTPUT_RATE, PcmPlayer, base64ToPcm16 } from "./pcm";
import {
  levelOf,
  type AudioClock,
  type SessionGrant,
  type ToolResult,
  type TransportOptions,
  type VoiceHandlers,
  type VoiceTransport,
} from "./types";

const SETUP_TIMEOUT_MS = 12000;
const APP_NOTE = "[Note from the app, not spoken by the listener. Do not reply to this note.]";

export function isSpeech(heard: string): boolean {
  return /[\p{L}\p{N}]/u.test(heard.replace(/<[^>]*>|\[[^\]]*\]|\([^)]*\)/g, ""));
}

interface ServerMessage {
  setupComplete?: unknown;
  serverContent?: {
    modelTurn?: { parts?: { inlineData?: { data?: string } }[] };
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    interrupted?: boolean;
    turnComplete?: boolean;
  };
  toolCall?: { functionCalls?: { id?: string; name?: string; args?: Record<string, unknown> }[] };
  toolCallCancellation?: { ids?: string[] };
  sessionResumptionUpdate?: { newHandle?: string; resumable?: boolean };
  goAway?: unknown;
}

export function toGeminiSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toGeminiSchema);
  if (!schema || typeof schema !== "object") return schema;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema as Record<string, unknown>)) {
    if (key === "type" && typeof value === "string") out.type = value.toUpperCase();
    else if (key === "properties" && value && typeof value === "object") {
      out.properties = Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, toGeminiSchema(v)]),
      );
    } else if (key === "items") out.items = toGeminiSchema(value);
    else out[key] = value;
  }
  return out;
}

export function toGeminiTools(tools: ToolDefinition[]) {
  return [
    {
      functionDeclarations: tools.map((t) => ({
        name: t.name,
        description: t.description,
        parameters: toGeminiSchema(t.parameters),
      })),
    },
  ];
}

type ArmedNoteInput = Parameters<VoiceTransport["armNotes"]>[0][number];

export class GeminiTransport implements VoiceTransport {
  readonly fixedLanguage = false;
  private ws: WebSocket | null = null;
  private audioCtx: AudioContext | null = null;
  private capture: MicCapture | null = null;
  private player: PcmPlayer | null = null;
  private analysers: AnalyserNode[] = [];
  private chain: Promise<void> = Promise.resolve();
  private instructions: string;
  private handle: string | null = null;
  private cancelled = new Set<string>();
  private turn = 0;
  private userId: string | null = null;
  private bargedIn = false;
  private assistantId: string | null = null;
  private spoke = false;
  private dropAudio = false;
  private holding = false;
  private selfInterrupted = false;
  private pendingNote: string | null = null;
  private closing = false;
  private reconnecting = false;
  private ready = false;
  private everReady = false;
  private generating = false;
  private queued: Record<string, unknown>[] = [];

  constructor(
    private grant: SessionGrant,
    private handlers: VoiceHandlers,
    private opts: TransportOptions,
  ) {
    this.instructions = opts.instructions;
  }

  async connect(mic: MediaStream): Promise<void> {
    this.audioCtx = new AudioContext();
    this.player = new PcmPlayer(
      this.audioCtx,
      () => this.handlers.speakingStarted(),
      () => this.handlers.speakingStopped(),
    );
    this.capture = new MicCapture(this.audioCtx, (data) => {
      if (this.ready) this.send({ realtimeInput: { audio: { data, mimeType: `audio/pcm;rate=${INPUT_RATE}` } } });
    });
    const micAnalyser = await this.capture.start(mic);
    this.analysers = [micAnalyser, this.player.analyser];
    await this.open(this.grant.token);
  }

  private open(token: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${GEMINI_WS_URL}?access_token=${encodeURIComponent(token)}`);
      this.ws = ws;
      this.ready = false;
      let ready = false;
      const timer = setTimeout(() => {
        if (!ready) {
          ws.close();
          reject(new Error("Gemini did not confirm the session in time."));
        }
      }, SETUP_TIMEOUT_MS);

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            setup: {
              model: `models/${this.grant.model}`,
              generationConfig: {
                responseModalities: ["AUDIO"],
                // enableAffectiveDialog passes setup on gemini-3.8-live but the first reply closes with 1007 "invalid argument".
                speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: this.grant.voice } } },
              },
              systemInstruction: { parts: [{ text: this.instructions }] },
              tools: toGeminiTools(this.opts.tools),
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              // Measured on gemini-3.8-live: LOW start kept reply latency at 1.15 s and waited through a 0.7 s pause;
              // END_SENSITIVITY_HIGH with 400–500 ms silence cut that sentence off 6/6 and saved only ~0.05 s.
              realtimeInputConfig: { automaticActivityDetection: { startOfSpeechSensitivity: "START_SENSITIVITY_LOW" } },
              sessionResumption: this.handle ? { handle: this.handle } : {},
              contextWindowCompression: { slidingWindow: {} },
            },
          }),
        );
      };

      ws.onmessage = (e) => {
        this.chain = this.chain
          .then(async () => {
            const raw = typeof e.data === "string" ? e.data : await (e.data as Blob).text();
            const msg = JSON.parse(raw) as ServerMessage;
            if (msg.setupComplete !== undefined && !ready) {
              ready = true;
              this.ready = true;
              clearTimeout(timer);
              resolve();
              const resumed = this.everReady;
              this.everReady = true;
              for (const queued of this.queued.splice(0)) this.send(queued);
              if (resumed) {
                const cut = this.generating;
                this.endAssistantTurn();
                this.handlers.resumed(cut);
              }
            }
            this.onMessage(msg);
          })
          .catch(() => {});
      };

      ws.onclose = (e) => {
        clearTimeout(timer);
        if (this.ws !== ws) return;
        if (!ready) {
          reject(new Error(e.reason ? `Gemini closed the connection: ${e.reason}` : "Gemini refused the voice connection."));
          return;
        }
        if (!this.closing) void this.reconnect();
      };
    });
  }

  // The Live API drops each connection after about ten minutes; a resumption handle continues the same session.
  private async reconnect() {
    if (this.reconnecting) return;
    this.reconnecting = true;
    try {
      if (!this.handle) throw new Error("no handle");
      const grant = await this.opts.mint();
      if (this.closing) return;
      this.grant = grant;
      await this.open(grant.token);
    } catch {
      if (!this.closing) {
        this.handlers.closed(
          "The voice session ended. Your place and conversation are saved; tap the orb to continue.",
        );
      }
    } finally {
      this.reconnecting = false;
    }
  }

  private send(message: Record<string, unknown>) {
    if (!this.ready) {
      if (this.everReady && !this.closing && !message.realtimeInput) this.queued.push(message);
      return;
    }
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
  }

  private endAssistantTurn() {
    if (this.assistantId) this.handlers.assistantTranscript(this.assistantId, "", { append: true, final: true });
    this.assistantId = null;
    this.spoke = false;
    this.dropAudio = false;
    this.selfInterrupted = false;
    this.generating = false;
  }

  private closeUserTurn() {
    if (this.bargedIn && !this.userId) {
      this.bargedIn = false;
      this.handlers.userSpeechStopped();
    }
    if (!this.userId) return;
    this.handlers.userTranscript(this.userId, "", { append: true, final: true });
    this.userId = null;
    this.handlers.userSpeechStopped();
  }

  private onMessage(msg: ServerMessage) {
    if (msg.sessionResumptionUpdate?.resumable && msg.sessionResumptionUpdate.newHandle) {
      this.handle = msg.sessionResumptionUpdate.newHandle;
    }
    for (const id of msg.toolCallCancellation?.ids ?? []) this.cancelled.add(id);

    const content = msg.serverContent;
    if (content) {
      const heard = content.inputTranscription?.text;
      if (heard && (this.userId || isSpeech(heard))) {
        this.holding = false;
        if (!this.userId) {
          this.userId = `g_user_${++this.turn}`;
          const playing = Boolean(this.player?.isPlaying);
          // Gemini sends interrupted only while it is generating; speech over audio merely buffered here
          // kept playing. Speech it did not treat as a barge-in mid-generation is left alone.
          if (!this.bargedIn && (!playing || !this.generating)) {
            this.handlers.userSpeechStarted();
            if (playing) this.player?.flush();
          }
          this.bargedIn = false;
        }
        this.handlers.userTranscript(this.userId, heard, { append: true, final: false });
      }

      // Transcript pieces arrive in the same message as the audio they start, so they begin at the pre-enqueue clock.
      const before = this.player?.clock().scheduled ?? 0;
      for (const part of content.modelTurn?.parts ?? []) {
        const data = part.inlineData?.data;
        if (!data) continue;
        this.closeUserTurn();
        this.generating = true;
        if (this.dropAudio || !this.player) continue;
        const pcm = base64ToPcm16(data);
        const at = this.player.clock().scheduled;
        this.player.enqueue(pcm);
        this.handlers.assistantAudio(pcm, OUTPUT_RATE, at);
      }

      const said = content.outputTranscription?.text;
      if (said) {
        this.closeUserTurn();
        this.assistantId ??= `g_assistant_${++this.turn}`;
        this.spoke = true;
        this.generating = true;
        this.handlers.assistantTranscript(this.assistantId, said, { append: true, final: false, at: before });
        if (!this.dropAudio) this.handlers.spokenText(said, before);
      }

      if (content.interrupted) {
        if (this.selfInterrupted) {
          this.selfInterrupted = false;
        } else if (!this.userId && !this.bargedIn) {
          this.bargedIn = true;
          this.handlers.userSpeechStarted();
        }
        this.player?.flush();
        // A typed message's reply was swallowed when turnComplete for the cut turn never came.
        if (this.assistantId) this.handlers.assistantTranscript(this.assistantId, "", { append: true, final: true });
        this.assistantId = null;
        this.dropAudio = false;
        this.generating = false;
      }

      if (content.turnComplete) {
        this.endAssistantTurn();
        this.handlers.turnCompleted();
        if (this.pendingNote) {
          this.sendNote(this.pendingNote);
          this.pendingNote = null;
        }
      }
    }

    const calls = (msg.toolCall?.functionCalls ?? []).filter(
      (c) => c.id && c.name && !this.cancelled.has(c.id),
    );
    if (calls.length > 0) this.generating = false;
    if (calls.length > 0 && this.holding) {
      this.send({
        toolResponse: {
          functionResponses: calls.map((c) => ({ id: c.id, name: c.name, response: { result: { skipped: "The listener interrupted. Do not continue; stop and wait for what they say next." } } })),
        },
      });
      return;
    }
    if (calls.length > 0) {
      this.closeUserTurn();
      this.handlers.toolCalls(
        calls.map((c) => ({ id: c.id!, name: c.name!, args: c.args ?? {} })),
        this.spoke,
      );
    }
  }

  private sendNote(text: string) {
    this.send({
      clientContent: { turns: [{ role: "user", parts: [{ text: `${APP_NOTE}\n${text}` }] }], turnComplete: false },
    });
  }

  greet(instructions: string) {
    this.send({
      clientContent: {
        turns: [{ role: "user", parts: [{ text: `[Session start, not spoken by the listener.]\n${instructions}` }] }],
        turnComplete: true,
      },
    });
  }

  // Gemini sends interrupted only while it is generating; counting local playback too left
  // selfInterrupted set, so the listener's next real barge-in was ignored.
  sendText(text: string) {
    this.selfInterrupted = this.generating;
    this.flushTurn();
    this.holding = false;
    this.send({ clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete: true } });
  }

  sendToolResults(results: ToolResult[]) {
    const live = results.filter((r) => !this.cancelled.has(r.id));
    if (live.length === 0) return false;
    this.send({
      toolResponse: {
        functionResponses: live.map((r) => ({ id: r.id, name: r.name, response: { result: r.output } })),
      },
    });
    return true;
  }

  // The system instruction cannot be changed mid-session, so changes go in as a silent context note
  // and the full text is used the next time the connection is set up.
  readonly gradesAnswers = false;
  private lastArmed = "";

  // Gemini Live answers speech before the app sees the transcript, so armed notes go in as standing context
  // for the next turn, and Gemini judges quiz answers itself (the app grades them for Progress afterwards).
  armNotes(notes: ArmedNoteInput[]) {
    const text = notes
      .map((n) => {
        const judge = n.check?.answer
          ? ` First judge the answer against the correct answer (${n.check.answer}) and say kindly whether it is right; if it is not, say it is almost there and give the correct answer and the reason.`
          : "";
        const unless = n.unless && n.otherwise ? ` If instead their next message is a question or asks to stop: ${n.otherwise}` : "";
        const when = n.when ? `Only if the listener's next message asks for this (it matches the pattern /${n.when}/i): ` : "For the listener's next message: ";
        return `${when}${judge}${n.text}${unless}`;
      })
      .join("\n");
    if (!text || text === this.lastArmed) return;
    this.lastArmed = text;
    if (this.assistantId || this.player?.isPlaying) this.pendingNote = text;
    else this.sendNote(text);
  }

  updateInstructions(full: string, stateNote: string) {
    this.instructions = full;
    if (this.assistantId || this.player?.isPlaying) this.pendingNote = stateNote;
    else this.sendNote(stateNote);
  }

  private flushTurn() {
    this.dropAudio = this.generating;
    this.player?.flush();
  }

  // Flushing playback alone left Gemini generating; its next read_passage call then consumed the
  // remembered interruption point, so "continue" skipped a passage. Tool calls are held until the listener speaks.
  interrupt() {
    const active = this.assistantId !== null || Boolean(this.player?.isPlaying);
    this.flushTurn();
    if (!active) return;
    this.holding = true;
    this.selfInterrupted = this.generating;
    this.sendNote("The listener interrupted you. Stop where you are and wait for what they say next.");
  }

  tell(note: string) {
    this.sendNote(note);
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
    if (muted) this.send({ realtimeInput: { audioStreamEnd: true } });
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
