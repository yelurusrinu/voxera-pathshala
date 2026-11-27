import { allLanguages } from "../languageCatalog";
import { LANGUAGES, MIXED_BASE } from "../languages";

const SCRIPTS: { language: string; test: (code: number) => boolean }[] = [
  { language: "Telugu", test: (c) => c >= 0x0c00 && c <= 0x0c7f },
  { language: "Hindi", test: (c) => c >= 0x0900 && c <= 0x097f },
  { language: "Tamil", test: (c) => c >= 0x0b80 && c <= 0x0bff },
  { language: "Kannada", test: (c) => c >= 0x0c80 && c <= 0x0cff },
  { language: "Malayalam", test: (c) => c >= 0x0d00 && c <= 0x0d7f },
  { language: "Bengali", test: (c) => c >= 0x0980 && c <= 0x09ff },
  { language: "Gujarati", test: (c) => c >= 0x0a80 && c <= 0x0aff },
  { language: "Punjabi", test: (c) => c >= 0x0a00 && c <= 0x0a7f },
  { language: "Odia", test: (c) => c >= 0x0b00 && c <= 0x0b7f },
  { language: "Urdu", test: (c) => c >= 0x0600 && c <= 0x06ff },
  { language: "Japanese", test: (c) => c >= 0x3040 && c <= 0x30ff },
  { language: "Korean", test: (c) => c >= 0xac00 && c <= 0xd7af },
  { language: "Chinese", test: (c) => c >= 0x4e00 && c <= 0x9fff },
];

const SAME_SCRIPT: Record<string, string[]> = {
  Hindi: ["Hindi", "Marathi"],
  Urdu: ["Urdu", "Arabic"],
  Chinese: ["Chinese", "Japanese"],
};

const LATIN_LANGUAGES = ["English", "Spanish", "French", "German", "Portuguese"];
const MIN_LATIN_WORDS = 4;

export type Detected = { kind: "language"; language: string } | { kind: "latin" } | { kind: "unknown" };

export function detectScript(text: string): Detected {
  const counts = new Map<string, number>();
  let latin = 0;
  let letters = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if ((code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a) || (code >= 0xc0 && code <= 0x24f)) {
      latin++;
      letters++;
      continue;
    }
    const script = SCRIPTS.find((s) => s.test(code));
    if (script) {
      counts.set(script.language, (counts.get(script.language) ?? 0) + 1);
      letters++;
    }
  }
  if (letters < 2) return { kind: "unknown" };

  let top = "";
  let topCount = 0;
  for (const [language, count] of counts) {
    if (count > topCount) {
      top = language;
      topCount = count;
    }
  }
  if (top === "Chinese" && counts.has("Japanese")) top = "Japanese";
  if (topCount >= latin && topCount > 0) return { kind: "language", language: top };
  return { kind: "latin" };
}

// Returns the language the conversation should now follow: a name, null for "follow the speaker",
// or undefined when this utterance gives no reason to change.
const ROMANIZED: Record<string, RegExp> = {
  Tenglish: /\b(ante|enti|entidi|emiti|cheppu|cheppandi|ela|elaa|naaku|nenu|ledu|undi|unnadi|ardham|kaledu|kada|kadha|enduku|avunu|inka|chala|chaala|chudu)\b/gi,
  Hinglish: /\b(kya|hai|hain|kaise|kyun|kyon|samjhao|samajh|mujhe|nahi|nahin|matlab|batao|karo|hota|hoti|kaun|yeh|accha|acha)\b/gi,
};

export function romanizedMix(text: string): string | null {
  if (detectScript(text).kind !== "latin") return null;
  let best: string | null = null;
  let top = 0;
  for (const [language, pattern] of Object.entries(ROMANIZED)) {
    const hits = text.match(pattern)?.length ?? 0;
    if (hits > top) [best, top] = [language, hits];
  }
  return best;
}

export function nextLanguage(text: string, current: string | null): string | null | undefined {
  const mixed = romanizedMix(text);
  if (mixed) return current === mixed ? undefined : mixed;
  const detected = detectScript(text);
  if (detected.kind === "unknown") return undefined;

  if (detected.kind === "language") {
    const family = SAME_SCRIPT[detected.language] ?? [detected.language];
    const base = current ? MIXED_BASE[current] : undefined;
    return current && (family.includes(current) || (base && family.includes(base))) ? undefined : detected.language;
  }

  if (!current || LATIN_LANGUAGES.includes(current)) return undefined;
  const words = text.trim().split(/\s+/).filter((w) => /[a-zA-Z]{2,}/.test(w));
  return words.length >= MIN_LATIN_WORDS ? null : undefined;
}

const REQUEST_WORDS = /\b(in|into|speak|speaking|explain|tell|say|read|switch|change|use|language|translate|lo|lone|me|mein|mai)\b/;
const NATIVE_ALIASES: Record<string, string[]> = { Hindi: ["हिंदी"], Telugu: ["తెలుగులో"] };

export function requestedLanguage(text: string): string | undefined {
  const lower = text.toLowerCase();
  for (const language of LANGUAGES) {
    const natives = [language.native, ...(NATIVE_ALIASES[language.value] ?? [])];
    if (language.value !== "English" && natives.some((n) => text.includes(n))) return language.value;
  }
  const asked = REQUEST_WORDS.test(lower);
  const named = allLanguages()
    .filter((l) => new RegExp(`\\b${l.name.toLowerCase()}\\b`).test(lower))
    .sort((a, b) => b.name.length - a.name.length)[0];
  if (named && (asked || lower.trim() === named.name.toLowerCase())) return named.name;
  return undefined;
}
