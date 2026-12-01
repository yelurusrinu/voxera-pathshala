export function geminiKey(): string | undefined {
  return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || undefined;
}

export function voiceEngine(): "gemini" | "local" {
  return geminiKey() && process.env.VOXERA_ENGINE !== "local" ? "gemini" : "local";
}
