import { GeminiTransport } from "./gemini";
import { LocalTransport } from "./local";
import type { SessionGrant, TransportOptions, VoiceHandlers, VoiceTransport } from "./types";

export function createTransport(
  grant: SessionGrant,
  handlers: VoiceHandlers,
  opts: TransportOptions,
): VoiceTransport {
  return grant.provider === "gemini" ? new GeminiTransport(grant, handlers, opts) : new LocalTransport(grant, handlers, opts);
}

export type { Provider, SessionGrant, ToolCall, ToolResult, VoiceHandlers, VoiceTransport } from "./types";
