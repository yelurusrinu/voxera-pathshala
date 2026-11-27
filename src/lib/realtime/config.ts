export const LOCAL_VOICE_URL = process.env.LOCAL_VOICE_URL || "ws://127.0.0.1:8775";
export const OLLAMA_URL = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
export const LOCAL_LLM = process.env.LOCAL_LLM || "gemma4:e2b";
// Must equal LOCAL_LLM_CTX in local-voice/server.py: a different num_ctx makes Ollama reload the model (measured 2.1 min).
export const LOCAL_LLM_CTX = Number(process.env.LOCAL_LLM_CTX) || 8192;

export const MAX_INSTRUCTIONS_CHARS = 12000;
