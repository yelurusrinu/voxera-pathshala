import type { VoiceFocus } from "@/lib/voice/pcm";

const KEY = "voxera:voice-focus";

export function loadVoiceFocus(): VoiceFocus {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "off" || saved === "normal" || saved === "strong") return saved;
  } catch {}
  return "normal";
}

export function saveVoiceFocus(value: VoiceFocus) {
  try {
    localStorage.setItem(KEY, value);
  } catch {}
}
