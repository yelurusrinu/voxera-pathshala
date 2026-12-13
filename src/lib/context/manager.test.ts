import { describe, expect, it } from "vitest";
import {
  addTurn,
  applyCompaction,
  buildGreeting,
  carryoverText,
  MAX_TURN_CHARS,
  buildInstructions,
  applyHeardLanguage,
  spokenLanguage,
  buildStateNote,
  describePlace,
  normalizeLanguage,
  followLanguage,
  pinLanguage,
  COMPACT_AT_TURNS,
  describePosition,
  initialContext,
  jumpTo,
  KEEP_RECENT_TURNS,
  markTopic,
  needsCompaction,
  recallTopic,
  returnKind,
  setFinishedChapter,
  setStyle,
  turnsToCompact,
  type BookBrief,
  type ContextState,
} from "./manager";

const book: BookBrief = {
  title: "Alice",
  author: "Carroll",
  language: "English",
  chapters: [
    { title: "CHAPTER I: Down the Rabbit-Hole", firstChunk: 0, lastChunk: 9 },
    { title: "CHAPTER II: The Pool of Tears", firstChunk: 10, lastChunk: 19 },
  ],
};

function withTurns(n: number): ContextState {
  let s = initialContext();
  for (let i = 0; i < n; i++) {
    s = addTurn(s, { id: `item_${i}`, role: i % 2 ? "assistant" : "user", text: `turn ${i}` });
  }
  return s;
}

describe("turns and compaction", () => {
  it("ignores empty turns and replaces a turn with the same id", () => {
    let s = addTurn(initialContext(), { id: "a", role: "user", text: "  " });
    expect(s.turns).toHaveLength(0);
    s = addTurn(s, { id: "a", role: "user", text: "hello" });
    s = addTurn(s, { id: "a", role: "user", text: "hello there" });
    expect(s.turns).toEqual([{ id: "a", role: "user", text: "hello there" }]);
  });

  it("compacts only once the threshold is reached, keeping the recent turns", () => {
    expect(needsCompaction(withTurns(COMPACT_AT_TURNS - 1))).toBe(false);
    const s = withTurns(COMPACT_AT_TURNS);
    expect(needsCompaction(s)).toBe(true);

    const old = turnsToCompact(s);
    expect(old).toHaveLength(COMPACT_AT_TURNS - KEEP_RECENT_TURNS);

    const after = applyCompaction(s, " They discussed the rabbit. ", old.map((t) => t.id));
    expect(after.summary).toBe("They discussed the rabbit.");
    expect(after.turns).toHaveLength(KEEP_RECENT_TURNS);
    expect(after.turns[0].id).toBe(`item_${COMPACT_AT_TURNS - KEEP_RECENT_TURNS}`);
  });

  it("keeps turns that arrived while the summary was being written", () => {
    const s = withTurns(COMPACT_AT_TURNS);
    const ids = turnsToCompact(s).map((t) => t.id);
    const later = addTurn(s, { id: "item_late", role: "user", text: "one more" });
    expect(applyCompaction(later, "sum", ids).turns.at(-1)?.id).toBe("item_late");
  });
});

describe("long turns", () => {
  it("clips a stored turn so narration cannot bloat the saved context", () => {
    const s = addTurn(initialContext(), { id: "a", role: "assistant", text: "x".repeat(5000) });
    expect(s.turns[0].text.length).toBe(MAX_TURN_CHARS);
  });

  it("keeps the carried-over context small enough for the session prompt", () => {
    let s = initialContext();
    for (let i = 0; i < 10; i++) s = addTurn(s, { id: `t${i}`, role: "assistant", text: `${i} ` + "y".repeat(4000) });
    const text = carryoverText(s.turns);
    expect(text.split("\n")).toHaveLength(6);
    expect(text.length).toBeLessThan(2000);
    expect(text.startsWith("Voxera: 4 ")).toBe(true);
  });
});

describe("topics", () => {
  const base = () => {
    let s = initialContext();
    s = markTopic(s, "t1", "The White Rabbit", "Why he is always late");
    s = jumpTo(s, 12);
    s = markTopic(s, "t2", "Alice changing size", "The bottle and the cake");
    return s;
  };

  it("makes the newest topic active and remembers where each began", () => {
    const s = base();
    expect(s.activeTopicId).toBe("t2");
    expect(s.topics.map((t) => t.chunkIndex)).toEqual([0, 12]);
  });

  it("returns to the previous topic on a relative request", () => {
    const { state, topic } = recallTopic(base(), "previous");
    expect(topic?.id).toBe("t1");
    expect(state.activeTopicId).toBe("t1");
  });

  it("finds a topic by its words", () => {
    let s = base();
    s = markTopic(s, "t3", "The Caucus-Race", "Who won");
    expect(recallTopic(s, "the rabbit discussion").topic?.id).toBe("t1");
    expect(recallTopic(s, "when she kept changing size").topic?.id).toBe("t2");
  });

  it("returns nothing when there is no other topic or no match", () => {
    const single = markTopic(initialContext(), "t1", "The White Rabbit", "note");
    expect(recallTopic(single, "previous").topic).toBeNull();
    expect(recallTopic(base(), "quantum physics").topic).toBeNull();
  });

  it("re-marking an existing topic reactivates it without duplicating", () => {
    const s = markTopic(base(), "t9", "the white rabbit", "updated");
    expect(s.topics).toHaveLength(2);
    expect(s.activeTopicId).toBe("t1");
    expect(s.topics[0].note).toBe("updated");
  });
});

describe("reading position", () => {
  it("describes not started, mid-chapter and finished-chapter states", () => {
    const s = initialContext();
    expect(describePosition(s, book)).toMatch(/not started/);
    expect(describePosition({ ...s, furthestRead: 4 }, book)).toMatch(/part of the way into CHAPTER I/);
    expect(describePosition({ ...s, furthestRead: 9 }, book)).toMatch(/through the end of CHAPTER I/);
  });

  it("moves to the next chapter when one is marked finished and never moves backwards", () => {
    const s = setFinishedChapter(initialContext(), book.chapters[0], 20);
    expect(s.position).toBe(10);
    expect(s.furthestRead).toBe(9);
    expect(setFinishedChapter({ ...s, furthestRead: 15 }, book.chapters[0], 20).furthestRead).toBe(15);
  });
});

describe("instructions", () => {
  it("states the spoiler guard, style, topics and summary, and leaves raw turns out", () => {
    let s = withTurns(4);
    s = setStyle(s, "simple", "Telugu");
    s = markTopic(s, "t1", "The White Rabbit", "Why he is late");
    s = { ...s, summary: "Earlier they talked about falling." };
    const text = buildInstructions(s, book);

    expect(text).toContain("Spoiler guard is ON");
    expect(text).toContain("Telugu");
    expect(text).toContain("15-year-old");
    expect(text).toContain('"The White Rabbit"');
    expect(text).toContain("Earlier they talked about falling.");
    expect(text).not.toContain("turn 0");
  });

  it("keeps an earlier style value when only one is changed", () => {
    const s = setStyle(setStyle(initialContext(), "expert", "Telugu"), "simple");
    expect(s).toMatchObject({ level: "simple", language: "Telugu" });
  });

  it("switches wording when the guard is off", () => {
    expect(buildInstructions({ ...initialContext(), spoilerGuard: false }, book)).toContain("Spoiler guard is OFF");
  });

  it("carries the voice persona in both the session prompt and the greeting", () => {
    for (const text of [buildInstructions(initialContext(), book), buildGreeting(initialContext(), book)]) {
      expect(text).toContain("talk naturally");
      expect(text).toContain("Do not put on an accent");
      expect(text).toContain("everyday spoken words");
    }
  });

  it("tells the model to follow the opening note, to stop when asked and to retell in the listener's language", () => {
    const text = buildInstructions(initialContext(), book);
    expect(text).toContain("The app opens the session with a note that says how to begin");
    expect(text).toContain("stop at once and wait silently");
    expect(text).toContain("do not read the English text aloud");
  });
});

describe("greeting", () => {
  const DAY = 24 * 3600 * 1000;
  const now = Date.UTC(2026, 10, 23);

  it("starts reading a new book straight away", () => {
    const text = buildGreeting(initialContext(), book, now);
    expect(returnKind(initialContext(), now)).toBe("new");
    expect(text).toContain("start reading it now");
    expect(text).toContain("call read_passage with from=next straight away");
    expect(text).toContain("Speak in English");
  });

  it("just asks to continue after a short break", () => {
    const s = { ...initialContext(), furthestRead: 4, position: 4, lastBlockSize: 1, lastSeenAt: now - 2 * 3600 * 1000 };
    const text = buildGreeting(s, book, now);
    expect(returnKind(s, now)).toBe("continue");
    expect(text).toContain("you are continuing from there");
    expect(text).not.toContain("recap");
  });

  it("recaps after a day and gives a fuller recap after a week", () => {
    const base = { ...initialContext(), furthestRead: 4, position: 4, lastBlockSize: 1 };
    const day = { ...base, lastSeenAt: now - 1.5 * DAY };
    expect(returnKind(day, now)).toBe("recap");
    expect(buildGreeting(day, book, now)).toContain("quick recap");
    const away = { ...base, lastSeenAt: now - 10 * DAY };
    const text = buildGreeting(away, book, now);
    expect(returnKind(away, now)).toBe("full_recap");
    expect(text).toContain("10 days ago");
    expect(text).toContain("fuller recap");
    expect(text).toContain("never anything later");
    expect(text).toContain("Do not ask the listener anything");
  });

  it("recaps a started book with no saved visit time, in the saved language", () => {
    const s = setStyle({ ...initialContext(), furthestRead: 4 }, undefined, "Telugu");
    const text = buildGreeting(s, book, now);
    expect(returnKind(s, now)).toBe("recap");
    expect(text).toContain("Speak only Telugu");
    expect(text).toContain("no English words");
    expect(text).toContain("How to tell the book in Telugu");
  });

  it("asks for pure Telugu with translated titles in every turn's note", () => {
    const s = setStyle(initialContext(), undefined, "Telugu");
    const note = buildStateNote(s, book);
    expect(note).toContain("Speak only Telugu");
    expect(note).toContain("Translate the book's title and chapter titles");
    expect(note).toContain("never translate word by word");
    expect(buildStateNote(setStyle(initialContext(), undefined, "English"), book)).not.toContain("Speak only");
  });
});

describe("automatic language", () => {
  it("follows a detected language when nothing is pinned", () => {
    const s = followLanguage(initialContext(), "Telugu");
    expect(s).toMatchObject({ language: "Telugu", languagePinned: false });
    expect(buildInstructions(s, book)).toContain("currently speaking Telugu");
    expect(followLanguage(s, "Hindi").language).toBe("Hindi");
    expect(followLanguage(s, null).language).toBeNull();
  });

  it("ignores detection once the listener has chosen a language", () => {
    const pinned = pinLanguage(initialContext(), "Telugu");
    expect(followLanguage(pinned, "Hindi")).toBe(pinned);
    expect(buildInstructions(pinned, book)).toContain("The listener chose Telugu");
    expect(setStyle(initialContext(), undefined, "Hindi").languagePinned).toBe(true);
  });

  it("goes back to following the speaker when the choice is cleared", () => {
    const s = pinLanguage(pinLanguage(initialContext(), "Telugu"), null);
    expect(s).toMatchObject({ language: null, languagePinned: false });
    expect(buildInstructions(s, book)).toContain("No language is fixed");
    expect(followLanguage(s, undefined)).toBe(s);
  });
});

describe("interaction style", () => {
  it("reads continuously by default and never asks questions", () => {
    const text = buildInstructions(initialContext(), book);
    expect(text).toContain("Interaction style: continuous reading");
    expect(text).toContain("Never ask the listener questions");
  });

  it("asks for tappable choices only when guided mode is chosen", () => {
    const text = buildInstructions({ ...initialContext(), guided: true }, book);
    expect(text).toContain("Interaction style: guided");
    expect(text).toContain("call offer_choices");
  });

  it("switches to continuous reading", () => {
    const text = buildInstructions({ ...initialContext(), guided: false }, book);
    expect(text).toContain("Interaction style: continuous reading");
    expect(text).not.toContain("Interaction style: guided");
  });

  it("puts the changeable settings in the state note without the whole prompt", () => {
    const note = buildStateNote(pinLanguage({ ...initialContext(), guided: false }, "Telugu"), book);
    expect(note).toContain("continuous reading");
    expect(note).toContain("The listener chose Telugu");
    expect(note).not.toContain("Chapters:");
  });
});

describe("listener's place", () => {
  const withText: BookBrief = {
    ...book,
    chunks: Array.from({ length: 20 }, (_, i) => ({ text: `Passage ${i + 1} opening words here and then more text.` })),
  };

  it("names the next passage after the one just read, with its opening words", () => {
    const s = { ...initialContext(), position: 4, lastBlockSize: 1, furthestRead: 4 };
    expect(describePlace(s, withText)).toBe(
      'The listener\'s place is passage 6 of 20, in CHAPTER I: Down the Rabbit-Hole, beginning "Passage 6 opening words here and then more…".',
    );
  });

  it("stays on an interrupted passage and says so", () => {
    const s = { ...initialContext(), position: 12, lastBlockSize: 1, furthestRead: 12, resumeOffset: 10 };
    const text = describePlace(s, withText);
    expect(text).toContain("passage 13 of 20, in CHAPTER II");
    expect(text).toContain('beginning "opening words here');
    expect(text).toContain("interrupted part-way");
  });

  it("puts the exact place and the from=next rule in the prompt", () => {
    const s = { ...initialContext(), position: 4, lastBlockSize: 1, furthestRead: 4 };
    const prompt = buildInstructions(s, withText);
    expect(prompt).toContain("passage 6 of 20");
    expect(prompt).toContain("always call read_passage with from=next");
    expect(prompt).not.toContain("from=resume");
    expect(buildGreeting(s, withText)).toContain("passage 6 of 20");
  });

  it("starts a new book at the beginning", () => {
    expect(describePlace(initialContext(), withText)).toContain("has not started the book. Reading begins at passage 1 of 20");
  });
});

describe("language names", () => {
  it("maps variants onto the supported languages", () => {
    expect(normalizeLanguage("telugu")).toBe("Telugu");
    expect(normalizeLanguage("Indian English")).toBe("English");
    expect(normalizeLanguage("simple Hindi")).toBe("Hindi");
    expect(normalizeLanguage("Klingon")).toBe("Klingon");
    expect(setStyle(initialContext(), undefined, "Indian English").language).toBe("English");
    expect(pinLanguage(initialContext(), "hindi").language).toBe("Hindi");
  });
});

describe("language from what the listener says", () => {
  const hindi = () => pinLanguage(initialContext(), "Hindi");

  it("switches on an explicit request in English words, even over a saved choice", () => {
    expect(applyHeardLanguage(hindi(), "tell story in telugu")).toMatchObject({ language: "Telugu", languagePinned: true });
    expect(applyHeardLanguage(hindi(), "Can you tell me in English?").language).toBe("English");
    expect(applyHeardLanguage(initialContext(), "telugu lo cheppu").language).toBe("Telugu");
    expect(applyHeardLanguage(initialContext(), "Telugu").language).toBe("Telugu");
  });

  it("switches when the listener names the language in its own script", () => {
    expect(applyHeardLanguage(hindi(), "అవును, తెలుగులో వివరించు").language).toBe("Telugu");
    expect(applyHeardLanguage(initialContext(), "हिंदी में समझाओ").language).toBe("Hindi");
  });

  it("picks up a short question when no language is set yet", () => {
    expect(applyHeardLanguage(initialContext(), "ఇది ఏమిటి?").language).toBe("Telugu");
  });

  it("keeps the language for short replies in another script", () => {
    const english = pinLanguage(initialContext(), "English");
    for (const t of ["हां।", "बराबर है।", "సరే", "ok"]) expect(applyHeardLanguage(english, t).language).toBe("English");
  });

  it("follows a full sentence in another script even when a language was chosen", () => {
    expect(applyHeardLanguage(hindi(), "ఆ కుందేలు ఎక్కడికి వెళ్ళింది?").language).toBe("Telugu");
  });

  it("does not switch for a short English reply or a mention without a request", () => {
    const telugu = pinLanguage(initialContext(), "Telugu");
    expect(applyHeardLanguage(telugu, "okay continue")).toBe(telugu);
    expect(applyHeardLanguage(telugu, "Yes, start reading")).toBe(telugu);
    expect(applyHeardLanguage(initialContext(), "The Telugu film was good").language).toBeNull();
  });
});

describe("any supported language", () => {
  it("switches to languages the local engine supports, asked for in English", () => {
    expect(applyHeardLanguage(initialContext(), "tell the story in Tamil").language).toBe("Tamil");
    expect(applyHeardLanguage(initialContext(), "Please explain it in Kannada").language).toBe("Kannada");
    expect(applyHeardLanguage(initialContext(), "speak Marathi").language).toBe("Marathi");
    expect(applyHeardLanguage(initialContext(), "Can you read it in Gujarati?").language).toBe("Gujarati");
  });

  it("switches to any language one of the engines can speak, and ignores made-up ones", () => {
    expect(applyHeardLanguage(initialContext(), "tell the story in Swahili").language).toBe("Swahili");
    expect(applyHeardLanguage(initialContext(), "tell the story in Klingon").language).toBeNull();
  });

  it("does not switch on a language word that is not a request", () => {
    expect(applyHeardLanguage(initialContext(), "The Marathi soldier appears later").language).toBeNull();
  });
});

describe("fine-tune settings", () => {
  it("defaults to brief answers at a natural pace and leads with the answer", () => {
    const text = buildInstructions(initialContext(), book);
    expect(text).toContain("lead with the direct answer");
    expect(text).toContain("Answer length: brief");
    expect(text).toContain("Speaking pace: natural");
  });

  it("puts changed length and pace in the state note", () => {
    const note = buildStateNote({ ...initialContext(), answerLength: "detailed", pace: "slower" }, book);
    expect(note).toContain("Answer length: detailed");
    expect(note).toContain("Speaking pace: slower");
  });
});

describe("telling a Telugu book in English", () => {
  const telugu = { title: "ఆర్యకథానిధి", author: "వావిలికొలను సుబ్బారావు", language: "Telugu", chapters: [{ title: "సావిత్రి", firstChunk: 0, lastChunk: 3 }] };
  const english = pinLanguage({ ...initialContext(), furthestRead: 1, position: 1, lastBlockSize: 1 }, "English");

  it("asks for plain English, never the pure-script rule meant for other languages", () => {
    const note = buildStateNote(english, telugu);
    expect(note).toContain("Speak only natural, everyday English");
    expect(note).toContain("plain English spelling");
    expect(note).not.toContain("no English words");
    expect(note).not.toContain("ఆలిస్");
    expect(note).not.toContain("Alice");
  });

  it("explains that the book is old literary Telugu, in the note and the greeting", () => {
    expect(buildStateNote(english, telugu)).toContain("old literary Telugu");
    expect(buildGreeting(english, telugu, Date.now())).toContain("old literary Telugu");
    expect(buildGreeting(english, telugu, Date.now())).not.toContain("no English words");
  });

  it("keeps the pure-Telugu rule and its example for a Telugu listener on an English book", () => {
    const note = buildStateNote(pinLanguage(initialContext(), "Telugu"), book);
    expect(note).toContain("no English words");
    expect(note).toContain("అద్భుత లోకంలో ఆలిస్");
    expect(note).not.toContain("old literary Telugu");
  });
});

describe("jumps do not count as reading", () => {
  it("jumpTo moves the position but never furthestRead, so no lesson becomes finished", () => {
    const s = jumpTo({ ...initialContext(), furthestRead: 2 }, 12);
    expect(s.position).toBe(12);
    expect(s.furthestRead).toBe(2);
    const chapter = { firstChunk: 0, lastChunk: 9 };
    expect(chapter.lastChunk <= s.furthestRead).toBe(false);
  });
});

describe("mixed languages are spelled out", () => {
  it("names the base language and script, and warns against drifting", () => {
    expect(spokenLanguage("Tenglish")).toContain("Telugu mixed with English words, written in Telugu script, never drifting into Hindi");
    expect(spokenLanguage("Hinglish")).toContain("never switching to another language");
    expect(spokenLanguage("Tamil")).toBe("Tamil");
  });
});
