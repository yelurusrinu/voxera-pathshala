import type { NoteType } from "@/lib/notes/store";

export interface VoiceNote {
  text: string;
  type?: NoteType;
}

const LEAD = "(?:(?:hey|ok|okay|please|can you|could you|would you|voxera)[,\\s]+)*";
const ENGLISH = [
  new RegExp(`^${LEAD}(?:note|jot)\\s+(?:this|that)(?:\\s+down)?(?![a-z])[\\s,:;-]*(.*)$`, "i"),
  new RegExp(`^${LEAD}(?:note|jot|write|put)\\s+(?:this\\s+|that\\s+|it\\s+)?down(?![a-z])[\\s,:;-]*(.*)$`, "i"),
  new RegExp(
    `^${LEAD}(?:write|make|add|take|save|create|start)(?:\\s+me)?(?:\\s+down)?\\s+(?:a|one|my)\\s+(?:quick\\s+)?note(?![a-z])(?:\\s+(?:that|saying|about|for me|of))*[\\s,:;-]*(.*)$`,
    "i",
  ),
];

const INDIC = /^(?:(.*?)\s+)?(?:नोट\s*(?:कर(?:ो|ें|\s*लो|\s*दो|\s*लीजिए)?|कीजिए|लिख(?:ो|ें)|बना(?:ओ|एं))|నోట్\s*(?:చేయి|చేయండి|చెయ్|రాయి|రాయండి))\s*[,:\-]?\s*(.*)$/iu;
const PRONOUN = /^(?:ये|यह|इसे|इसको|इसकी|वो|वह|దీన్ని|ఇది|అది)$/u;
const TYPE_TAIL = /(?:^|\s+)(?:as|mark(?:ed)?(?: it)? as)\s+(?:an?\s+)?(important|formula|doubt|exam(?:\s+point)?)\s*$/i;

function withType(text: string): VoiceNote {
  const hit = TYPE_TAIL.exec(text);
  if (!hit) return { text };
  const word = hit[1].toLowerCase();
  return { text: text.slice(0, hit.index).trim(), type: word.startsWith("exam") ? "exam" : (word as NoteType) };
}

export function parseNoteCommand(heard: string): VoiceNote | null {
  const clean = heard.trim().replace(/\s+/g, " ");
  if (!clean || clean.length > 1500) return null;
  for (const pattern of ENGLISH) {
    const hit = pattern.exec(clean);
    if (hit) return withType(hit[1].trim().replace(/[.!]+$/, ""));
  }
  const hit = INDIC.exec(clean);
  if (hit) {
    const before = hit[1]?.trim() ?? "";
    const text = [PRONOUN.test(before) ? "" : before, hit[2].trim()].filter(Boolean).join(" ");
    return { text: text.replace(/[।.!]+$/u, "") };
  }
  return null;
}
