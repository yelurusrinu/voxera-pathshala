import { mathToSpeech, type SpeechLang } from "./speech";

export type TeachCommand = "next" | "back" | "why" | "repeat" | "try" | "hint";

const PATTERNS: [TeachCommand, RegExp][] = [
  ["next", /^(?:ok(?:ay)?\s+)?(?:(?:the\s+)?next(?:\s+(?:step|one|line|part|please))*|go\s+on|move\s+on|carry\s+on|done|got\s+it|आगे(?:\s+(?:बढ़ो|चलो|बढ़िए))?|अगला(?:\s+(?:स्टेप|कदम))?|अगली\s+लाइन|తర్వాత|ముందుకు)$/i],
  ["back", /^(?:(?:go\s+)?back|previous(?:\s+step)?|last\s+step|पीछे(?:\s+(?:जाओ|चलो))?|पिछला(?:\s+(?:स्टेप|कदम))?|వెనక్కి)$/i],
  ["why", /^(?:why|but\s+why|why\s+(?:is\s+that|that|this|so)|explain\s+why|tell\s+me\s+why|क्यों|ऐसा\s+क्यों|ఎందుకు)$/i],
  ["repeat", /^(?:repeat(?:\s+(?:that|it|this|the\s+step))?|say\s+(?:that|it)\s+again|again|once\s+more|one\s+more\s+time|दोबारा(?:\s+बोलो)?|फिर\s+से(?:\s+बोलो)?|మళ్ళీ(?:\s+చెప్పు)?)$/i],
  ["try", /^(?:let\s+me\s+try|i(?:'ll|\s+will)\s+try|can\s+i\s+try|my\s+turn|मुझे\s+(?:करने|ट्राय\s+करने)\s+दो|मैं\s+करूँ(?:गा|गी)?|నన్ను\s+ప్రయత్నించనివ్వు)$/i],
  ["hint", /^(?:(?:give\s+me\s+)?(?:a\s+)?hint|help(?:\s+me)?|i(?:'m|\s+am)\s+stuck|संकेत|हिंट|మార్గం)$/i],
];

export function parseTeachCommand(heard: string): TeachCommand | null {
  const said = heard
    .toLowerCase()
    .replace(/[.!?,।"“”]+/g, " ")
    .replace(/\b(?:please|teacher|ma'?am|sir|now)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!said || said.split(" ").length > 6) return null;
  return PATTERNS.find(([, re]) => re.test(said))?.[0] ?? null;
}

export type BoardCommand = "show" | "why" | "next" | "repeat" | "try";

const SHOW = /^(?:(?:can\s+you\s+)?(?:show|put|write)\s+(?:it|that|this|them)?\s*(?:on|in)\s+(?:the\s+)?board|write\s+(?:it|that|this)(?:\s+down)?|show\s+me(?:\s+(?:on\s+the\s+board|the\s+steps))?|use\s+the\s+board|बोर्ड\s+पर\s+(?:लिखो|दिखाओ|लिखिए)|लिख\s*कर\s+(?:दिखाओ|समझाओ)|బోర్డు\s*(?:మీద|పై)\s*(?:రాయి|చూపించు))$/i;

export function parseBoardCommand(heard: string): BoardCommand | null {
  const said = heard
    .toLowerCase()
    .replace(/[.!?,।"“”]+/g, " ")
    .replace(/\b(?:please|teacher|ma'?am|sir|now)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!said || said.split(" ").length > 7) return null;
  if (SHOW.test(said)) return "show";
  const teach = parseTeachCommand(said);
  if (teach === "hint") return "why";
  return teach === "back" ? null : teach;
}

export interface StepNoteInput {
  unitTitle: string;
  stepLabel: string;
  say: string;
  show?: string;
  lang?: SpeechLang;
  chem?: boolean;
  why?: boolean;
}

export function spoken(text: string, lang: SpeechLang = "en", chem = false): string {
  return mathToSpeech(text, lang, { chem });
}

export function stepNote({ unitTitle, stepLabel, say, show, lang = "en", chem = false, why = false }: StepNoteInput): string {
  const said = spoken(say, lang, chem);
  const line = show ? ` The board shows: "${spoken(show, lang, chem)}".` : "";
  const ask = why ? "Explain why this step is done, in two short sentences." : "Say it in your own warm, simple words in at most two sentences.";
  return `Teaching board, ${unitTitle}, ${stepLabel}.${line} The idea to say: "${said}" ${ask} Do not add new maths, do not judge answers, and do not go to the next step until the student asks.`;
}

export type ViewCommand = "teach" | "book" | "text";

const VIEWS: [ViewCommand, RegExp][] = [
  ["teach", /^(?:(?:open|start|show(?:\s+me)?)\s+)?(?:teach\s+me|(?:the\s+)?worked\s+examples?|(?:the\s+)?teaching\s+board|step\s+by\s+step)(?:\s+(?:this|this\s+chapter|this\s+lesson))?$|^(?:मुझे\s+)?(?:सिखाओ|पढ़ाओ\s+स्टेप\s+बाय\s+स्टेप|उदाहरण\s+दिखाओ)$|^(?:నాకు\s+)?(?:నేర్పించు|నేర్పు)$/i],
  ["book", /^(?:show|open|go\s+to)\s+(?:me\s+)?(?:the\s+)?(?:book|original\s+pages?|pdf|real\s+book)$|^(?:किताब|पुस्तक)\s+दिखाओ$|^పుస్తకం\s+చూపించు$/i],
  ["text", /^(?:show|open|go\s+to)\s+(?:me\s+)?(?:the\s+)?(?:plain\s+)?text(?:\s+view)?$|^टेक्स्ट\s+दिखाओ$/i],
];

export function parseViewCommand(heard: string): ViewCommand | null {
  const said = heard.toLowerCase().replace(/[.!?,।"“”]+/g, " ").replace(/\b(?:please|now)\b/g, " ").replace(/\s+/g, " ").trim();
  if (!said || said.split(" ").length > 6) return null;
  return VIEWS.find(([, re]) => re.test(said))?.[0] ?? null;
}
