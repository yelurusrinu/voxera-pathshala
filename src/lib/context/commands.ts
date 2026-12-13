import type { AppAction } from "@/lib/realtime/appAction";

const RESET_PATTERNS = [
  /\b(reset|clear|erase|wipe|delete)\b.{0,30}\b(memory|memories|progress|history|everything)\b/i,
  /\b(memory|progress)\b.{0,12}\b(reset|clear)\b/i,
  /\bforget\b.{0,20}\b(everything|where i (was|stopped)|my (place|progress))\b/i,
  /\bstart\b.{0,25}\b(over|again from the (very )?(beginning|start(ing)?)|from the (very )?(beginning|start(ing)?))\b/i,
  /మొదటి\s*(నుండి|నుంచి)|మెమరీ\s*రీసెట్/,
  /(शुरू|शुरुआत)\s*से|मेमोरी\s*रीसेट/,
];

export function isResetRequest(text: string): boolean {
  if (/\bchapter\b|అధ్యాయ|अध्याय/i.test(text)) return false;
  return RESET_PATTERNS.some((pattern) => pattern.test(text));
}

export function asksToStart(text: string): boolean {
  return /\b(start|begin|read|go)\b|మొదలు|ప్రారంభ|చదువ|शुरू|पढ़/i.test(text);
}

const STOP_WORDS = [
  /^(please\s+)?(stop|pause|wait|enough|quiet|hold on|be quiet|shut up|that'?s enough)(\s+(it|now|please|reading|talking|teaching|explaining|there|a (second|minute|moment)))*$/i,
  /^(ok(ay)?|no|hey)\s+(stop|wait|pause|enough)(\s+(it|now|please|reading|talking))*$/i,
  /^(ఆపు|ఆపండి|ఆపేయ్|ఆపేయండి|ఆగు|ఆగండి|ఆగుము|చాలు|చాలండి)(\s+(ఇక|ఇప్పుడు|చదవడం))*$/,
  /^(ఇక\s+)?(ఆపు|ఆపండి|చాలు)$/,
  /^(रुको|रुकिए|रुक जाओ|बस|बस करो|बंद करो|ठहरो|चुप)(\s+(अभी|प्लीज़|करो))*$/,
];

export function isStopRequest(text: string): boolean {
  const said = text.trim().replace(/[.!?,।]+/g, " ").replace(/\s+/g, " ").trim();
  return said.split(" ").length <= 5 && STOP_WORDS.some((pattern) => pattern.test(said));
}

const GO_ON = [
  /^(yes|yeah|ok(ay)?|sure|fine|got it|understood|clear)\b/i,
  /\b(go on|carry on|continue|keep (going|reading)|read on|read more|move on|next|go ahead|resume|proceed|start|start reading|start again|where (we|i) (have )?(stopped|left( off)?)|(please )?read( (it|the next|now))?)\b/i,
  /^(haan|ha|haa|sari|avunu|chalo|aage)\b/i,
  /ముందుకు|కొనసాగించ|కొనసాగండి|చదువు|చదవండి|సరే|అవును|అర్థమైంది|चलो|आगे|जारी|पढ़ो|पढ़िए|पढ़ें|शुरू करो|हाँ|हां|ठीक है|समझ गया|समझ गई/,
];

const ACKNOWLEDGE = /^(ok|okay|hmm+|mm+|uh+|um+|yeah|accha|achha|theek|thik|sare|సరే|हाँ|हां|ठीक|अच्छा|ಸರಿ)$/i;

export function isNoise(text: string): boolean {
  const words = text.trim().replace(/[.!,।]+/g, " ").split(/\s+/).filter(Boolean);
  if (words.length === 0 || /\?/.test(text)) return false;
  if (words.length <= 2 && words.every((w) => ACKNOWLEDGE.test(w))) return true;
  if (words.length === 1 && /[à-ÿ]/i.test(words[0])) return true;
  return words.length === 1 && /^[a-z]{1,3}$/i.test(words[0]) && !isGoOn(text) && !/^(why|how|wha|no|yes|ruk|aur|kya)$/i.test(words[0]);
}

const POLITE_GO_ON = /^(can|could|will|would) you (please )?(start|continue|go on|carry on|resume|teach)\b/i;

export function isGoOn(text: string): boolean {
  const said = text.trim().replace(/[.!?,।]+/g, " ").replace(/\s+/g, " ").trim();
  if (/\b(next|read|start)\s+(question|exercise|example|activity|page|chapter|lesson|\d)/i.test(said)) return false;
  if (POLITE_GO_ON.test(said) && !/\b(explain|why|what|how|again|meaning)\b/i.test(said)) return said.split(" ").length <= 14;
  if (!said || /\?|\b(explain|again|why|what|how|meaning|didn'?t|don'?t)\b|not clear|samajh nahi|అర్థం కాలేదు|समझ नहीं/i.test(text)) return false;
  return said.split(" ").length <= 8 && GO_ON.some((pattern) => pattern.test(said));
}

const TEST_SCOPES = ["lesson", "learned", "book"] as const;
const NOTEBOOK_TABS = ["notes", "study", "doubts", "progress", "tests", "saved"] as const;
const VIEWS = ["book", "text", "teach", "fullscreen"] as const;

function oneOf<T extends string>(options: readonly T[], value: unknown): T | null {
  return options.find((option) => option === value) ?? null;
}

export function toAppAction(args: Record<string, unknown>): AppAction | null {
  switch (args.action) {
    case "test": {
      const scope = oneOf(TEST_SCOPES, args.scope);
      return scope ? { action: "test", scope } : null;
    }
    case "quiz":
    case "flashcards":
    case "revise":
    case "close_panel":
    case "next_lesson":
    case "previous_lesson":
      return { action: args.action };
    case "open_notebook": {
      const tab = oneOf(NOTEBOOK_TABS, args.tab);
      return tab ? { action: "open_notebook", tab } : null;
    }
    case "view": {
      const view = oneOf(VIEWS, args.view);
      return view ? { action: "view", view } : null;
    }
    case "lesson": {
      const number = typeof args.number === "string" && args.number.trim() ? Number(args.number) : args.number;
      return typeof number === "number" && Number.isInteger(number) && number >= 1 ? { action: "lesson", number } : null;
    }
    case "captions": {
      const on = args.on === "true" ? true : args.on === "false" ? false : args.on;
      return typeof on === "boolean" ? { action: "captions", on } : null;
    }
    case "search": {
      const query = typeof args.query === "string" ? args.query.trim() : "";
      return query ? { action: "search", query } : null;
    }
    default:
      return null;
  }
}
