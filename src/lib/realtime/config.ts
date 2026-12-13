export const LOCAL_VOICE_URL = process.env.LOCAL_VOICE_URL || "ws://127.0.0.1:8775";
export const OLLAMA_URL = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
export const LOCAL_LLM = process.env.LOCAL_LLM || "gemma4:e2b";
// Must equal LOCAL_LLM_CTX in local-voice/server.py: a different num_ctx makes Ollama reload the model (measured 2.1 min).
export const LOCAL_LLM_CTX = Number(process.env.LOCAL_LLM_CTX) || 8192;

// 12000 refused a returning student's textbook lesson ("Invalid session instructions") on 13 Dec 2026.
export const MAX_INSTRUCTIONS_CHARS = 24000;
// Keeps the local voice model's prompt inside LOCAL_LLM_CTX (8192 tokens) with room for the conversation.
export const LOCAL_MAX_INSTRUCTIONS_CHARS = 12000;

// Measured in the original Voxera: spoken question to first reply audio 1.15 s.
export const GEMINI_LIVE_MODEL = process.env.GEMINI_LIVE_MODEL || "gemini-3.8-live";
export const GEMINI_LIVE_VOICE = process.env.GEMINI_LIVE_VOICE || "Achird";
export const GEMINI_TOKEN_URL = "https://generativelanguage.googleapis.com/v1beta/auth_tokens";
export const GEMINI_WS_URL =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";
export const GEMINI_TEXT_MODEL = process.env.GEMINI_TEXT_MODEL || "gemini-3.5-flash-lite";
export const GEMINI_GENERATE_URL = (model: string) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
