import { describe, expect, it } from "vitest";
import { toAppAction, asksToStart, isGoOn, isResetRequest, isStopRequest, isNoise } from "./commands";
import { BOARD_RULES, buildInstructions, initialContext } from "./manager";
import { TOOL_DEFINITIONS } from "@/lib/realtime/tools";

describe("reset memory command", () => {
  it("recognises the ways people ask to start the book over", () => {
    for (const text of [
      "Reset the memory",
      "reset memory",
      "Please reset the memory, I want to start from the starting.",
      "clear my progress",
      "memory reset",
      "forget where I stopped",
      "start from the beginning",
      "start over",
      "Can we start again from the very beginning?",
      "మొదటి నుండి చదువు",
      "शुरू से पढ़ो",
    ]) {
      expect(isResetRequest(text), text).toBe(true);
    }
  });

  it("does not fire on ordinary requests", () => {
    for (const text of [
      "Continue reading",
      "start reading",
      "Yes, start reading",
      "start from the beginning of chapter 3",
      "Who is the White Rabbit?",
      "What happened at the start of the story?",
      "read chapter one",
    ]) {
      expect(isResetRequest(text), text).toBe(false);
    }
  });

  it("tells whether the listener also wants reading to begin", () => {
    expect(asksToStart("Reset the memory and start reading")).toBe(true);
    expect(asksToStart("Reset the memory")).toBe(false);
  });
});

describe("stop command", () => {
  it("recognises short requests to stop, in English, Telugu and Hindi", () => {
    for (const text of ["Stop", "stop.", "Stop reading", "Please stop", "wait", "OK stop", "hold on a second", "enough", "ఆపు", "ఆపండి", "చాలు", "ఇక ఆపు", "रुको", "बस करो"]) {
      expect(isStopRequest(text), text).toBe(true);
    }
  });

  it("ignores sentences that only mention stopping", () => {
    for (const text of ["Continue where we stopped", "why did the rabbit stop running", "wait, who is the Queen?", "Don't stop, keep reading the next part"]) {
      expect(isStopRequest(text), text).toBe(false);
    }
  });
});


describe("whiteboard instructions", () => {
  it("tells a textbook tutor to use the board for explanations and lists the tool", () => {
    const book = { title: "Science", author: "NCERT", language: "English", kind: "textbook", chapters: [{ title: "Reactions" }] };
    const text = buildInstructions(initialContext(), book as never);
    expect(text).toContain(BOARD_RULES);
    expect(BOARD_RULES).toMatch(/Every time you explain/);
    expect(TOOL_DEFINITIONS.some((t) => t.name === "show_on_board")).toBe(true);
  });
});

describe("go on after a doubt", () => {
  it("hears a wish to carry on reading", () => {
    for (const said of ["Go on", "Yes, continue.", "ok next", "Carry on please", "ముందుకు", "సరే", "आगे पढ़ो", "haan chalo", "Got it", "కొనసాగించండి", "చదవండి", "जारी रखो", "पढ़ो", "Please read", "Proceed", "Go on, show me", "Okay, now show me the next one", "start from where we stopped", "Start from where we are", "resume where I left off", "Can you start the lesson where we have left?", "Could you please continue?"]) {
      expect(isGoOn(said), said).toBe(true);
    }
  });

  it("does not mistake a doubt or a request to explain for go on", () => {
    for (const said of ["Explain it", "Explain again", "What does this mean?", "ok but why?", "I didn't get it", "next what happens to the iron?", "అర్థం కాలేదు", "Yes but how is it balanced", "समझ नहीं आया", "Why is it red"]) {
      expect(isGoOn(said), said).toBe(false);
    }
  });
});

describe("isNoise", () => {
  it("treats a lone stray word as noise", () => {
    for (const t of ["at", "the", "tétine", "Hmm.", "ok", "Okay okay", "accha", "సరే"]) expect(isNoise(t)).toBe(true);
  });
  it("keeps real requests and commands", () => {
    for (const t of ["Why?", "continue", "stop", "explain this part", "What is a reaction", "matlab", "ruko", "Meaning", "simpler", "చెప్పు", "मतलब", "Photosynthesis"]) expect(isNoise(t)).toBe(false);
  });
});

describe("commands that are not go on", () => {
  it("does not read on for next question or read page 6", () => {
    for (const t of ["next question", "read page 6", "start question 2"]) expect(isGoOn(t)).toBe(false);
  });
  it("stops on stop teaching", () => {
    expect(isStopRequest("stop teaching")).toBe(true);
  });
});

describe("toAppAction", () => {
  it("accepts valid actions", () => {
    expect(toAppAction({ action: "test", scope: "learned" })).toEqual({ action: "test", scope: "learned" });
    expect(toAppAction({ action: "quiz", scope: "junk" })).toEqual({ action: "quiz" });
    expect(toAppAction({ action: "open_notebook", tab: "doubts" })).toEqual({ action: "open_notebook", tab: "doubts" });
    expect(toAppAction({ action: "view", view: "fullscreen" })).toEqual({ action: "view", view: "fullscreen" });
    expect(toAppAction({ action: "search", query: "  photosynthesis " })).toEqual({ action: "search", query: "photosynthesis" });
    expect(toAppAction({ action: "captions", on: false })).toEqual({ action: "captions", on: false });
  });
  it("takes lesson numbers given as strings", () => {
    expect(toAppAction({ action: "lesson", number: "3" })).toEqual({ action: "lesson", number: 3 });
    expect(toAppAction({ action: "lesson", number: 2 })).toEqual({ action: "lesson", number: 2 });
  });
  it("rejects unknown or incomplete input", () => {
    for (const args of [
      {},
      { action: "delete_everything" },
      { action: "test", scope: "all" },
      { action: "open_notebook", tab: "settings" },
      { action: "view", view: "tv" },
      { action: "lesson", number: 0 },
      { action: "lesson", number: "x" },
      { action: "lesson", number: "" },
      { action: "lesson", number: 1.5 },
      { action: "captions" },
      { action: "search", query: "  " },
    ]) {
      expect(toAppAction(args)).toBeNull();
    }
  });
});
