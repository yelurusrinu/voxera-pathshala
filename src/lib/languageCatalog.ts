import type { Provider } from "@/lib/voice/types";

const LOCAL = "en te hi ta kn ml mr bn gu pa ur";

export const ENGINE_LANGUAGE_CODES: Record<Provider, string[]> = {
  local: LOCAL.split(" "),
};

export const ENGINE_LANGUAGE_NOTE: Record<Provider, string> = {
  local: "Languages that both Whisper (hearing) and the Indic voice model (speaking) support on this computer.",
};

export interface CatalogLanguage {
  code: string;
  name: string;
  native: string;
}

const english = new Intl.DisplayNames(["en"], { type: "language", fallback: "code" });
const cache = new Map<string, CatalogLanguage>();

export function catalogLanguage(code: string): CatalogLanguage {
  let entry = cache.get(code);
  if (!entry) {
    const name = english.of(code) ?? code;
    let native = name;
    try {
      native = new Intl.DisplayNames([code], { type: "language", fallback: "code" }).of(code) ?? name;
    } catch {}
    entry = { code, name, native: native.charAt(0).toLocaleUpperCase(code) + native.slice(1) };
    cache.set(code, entry);
  }
  return entry;
}

export const MIXED_LANGUAGES: CatalogLanguage[] = [
  { code: "te", name: "Tenglish", native: "Tenglish · తెలుగు + English" },
  { code: "hi", name: "Hinglish", native: "Hinglish · हिन्दी + English" },
];

export function engineLanguages(provider: Provider): CatalogLanguage[] {
  const plain = ENGINE_LANGUAGE_CODES[provider]
    .map(catalogLanguage)
    .sort((a, b) => (a.code === "en" ? -1 : b.code === "en" ? 1 : a.name.localeCompare(b.name)));
  const mixed = MIXED_LANGUAGES.filter((m) => ENGINE_LANGUAGE_CODES[provider].includes(m.code));
  return [plain[0], ...mixed, ...plain.slice(1)];
}

let all: CatalogLanguage[] | null = null;

export function allLanguages(): CatalogLanguage[] {
  if (!all) {
    const codes = new Set(Object.values(ENGINE_LANGUAGE_CODES).flat());
    const byName = new Map<string, CatalogLanguage>();
    for (const code of codes) {
      const entry = catalogLanguage(code);
      if (!byName.has(entry.name.toLowerCase())) byName.set(entry.name.toLowerCase(), entry);
    }
    all = [...byName.values(), ...MIXED_LANGUAGES];
  }
  return all;
}

export function findCatalogLanguage(value: string | null | undefined): CatalogLanguage | undefined {
  const v = (value ?? "").trim().toLowerCase();
  if (!v) return undefined;
  return allLanguages().find((l) => l.name.toLowerCase() === v || l.code.toLowerCase() === v);
}

export function engineSupports(provider: Provider, language: string | null): boolean {
  if (!language) return true;
  const entry = findCatalogLanguage(language);
  if (!entry) return false;
  return engineLanguages(provider).some((l) => l.name === entry.name);
}
