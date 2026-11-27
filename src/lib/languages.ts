import { findCatalogLanguage } from "./languageCatalog";
import { scoped } from "@/lib/profile";

export interface LanguageOption {
  value: string;
  code: string;
  native: string;
  startPrompt: string;
  mixed?: boolean;
}

export const LANGUAGES: LanguageOption[] = [
  { value: "English", code: "en", native: "English", startPrompt: "Yes, start reading" },
  { value: "Telugu", code: "te", native: "తెలుగు", startPrompt: "అవును, తెలుగులో వివరించు" },
  { value: "Hindi", code: "hi", native: "हिन्दी", startPrompt: "हाँ, हिंदी में समझाओ" },
  { value: "Tenglish", code: "te", native: "Tenglish", startPrompt: "Tenglish lo cheppu", mixed: true },
  { value: "Hinglish", code: "hi", native: "Hinglish", startPrompt: "Hinglish mein samjhao", mixed: true },
  { value: "Tamil", code: "ta", native: "தமிழ்", startPrompt: "ஆம், தமிழில் விளக்கு" },
  { value: "Kannada", code: "kn", native: "ಕನ್ನಡ", startPrompt: "ಹೌದು, ಕನ್ನಡದಲ್ಲಿ ವಿವರಿಸು" },
  { value: "Malayalam", code: "ml", native: "മലയാളം", startPrompt: "അതെ, മലയാളത്തിൽ വിശദീകരിക്കൂ" },
  { value: "Marathi", code: "mr", native: "मराठी", startPrompt: "हो, मराठीत समजावून सांग" },
  { value: "Bengali", code: "bn", native: "বাংলা", startPrompt: "হ্যাঁ, বাংলায় বুঝিয়ে বলো" },
  { value: "Gujarati", code: "gu", native: "ગુજરાતી", startPrompt: "હા, ગુજરાતીમાં સમજાવો" },
  { value: "Punjabi", code: "pa", native: "ਪੰਜਾਬੀ", startPrompt: "ਹਾਂ, ਪੰਜਾਬੀ ਵਿੱਚ ਸਮਝਾਓ" },
  { value: "Odia", code: "or", native: "ଓଡ଼ିଆ", startPrompt: "ହଁ, ଓଡ଼ିଆରେ ବୁଝାଅ" },
  { value: "Urdu", code: "ur", native: "اردو", startPrompt: "جی ہاں، اردو میں سمجھائیں" },
  { value: "Spanish", code: "es", native: "Español", startPrompt: "Sí, explícamelo en español" },
  { value: "French", code: "fr", native: "Français", startPrompt: "Oui, explique-le en français" },
  { value: "German", code: "de", native: "Deutsch", startPrompt: "Ja, erkläre es auf Deutsch" },
  { value: "Portuguese", code: "pt", native: "Português", startPrompt: "Sim, explique em português" },
  { value: "Arabic", code: "ar", native: "العربية", startPrompt: "نعم، اشرح بالعربية" },
  { value: "Japanese", code: "ja", native: "日本語", startPrompt: "はい、日本語で説明して" },
  { value: "Chinese", code: "zh", native: "中文", startPrompt: "好的，请用中文讲解" },
  { value: "Korean", code: "ko", native: "한국어", startPrompt: "네, 한국어로 설명해 주세요" },
];

export function findLanguage(value: string | null | undefined): LanguageOption | undefined {
  const wanted = (value ?? "").trim().toLowerCase();
  const known = LANGUAGES.find((l) => l.value.toLowerCase() === wanted || l.code === wanted);
  if (known) return known;
  const entry = findCatalogLanguage(wanted);
  return entry ? { value: entry.name, code: entry.code, native: entry.native, startPrompt: LANGUAGES[0].startPrompt } : undefined;
}

export const MIXED_BASE: Record<string, string> = { Tenglish: "Telugu", Hinglish: "Hindi" };

export function isMixed(language: string | null | undefined): boolean {
  return Boolean(language && MIXED_BASE[language]);
}

const KEY = "voxera:language";

export function loadLanguage(): string {
  try {
    return localStorage.getItem(scoped(KEY)) ?? "";
  } catch {
    return "";
  }
}

export function saveLanguage(value: string) {
  try {
    localStorage.setItem(scoped(KEY), value);
  } catch {}
}
