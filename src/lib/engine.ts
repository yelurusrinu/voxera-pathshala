import type { Provider } from "@/lib/voice/types";

export const ENGINE: Provider = "local";

export const ENGINES: { value: Provider; label: string; detail: string }[] = [
  { value: "gemini", label: "Gemini Live", detail: "Google's realtime voice: hears you, answers and speaks in one natural voice. Needs internet." },
  { value: "local", label: "On this computer", detail: "Whisper hears you, a local model answers and an Indic voice speaks. Nothing leaves this computer." },
];

const KEY = "voxera:engine";

export function loadEngine(): Provider | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === "gemini" || v === "local" ? v : null;
  } catch {
    return null;
  }
}

export function saveEngine(engine: Provider) {
  try {
    localStorage.setItem(KEY, engine);
  } catch {}
}
