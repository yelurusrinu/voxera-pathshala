import { describe, expect, it } from "vitest";
import { applyHeardLanguage, buildInstructions, initialContext, onlyLanguage, pinLanguage } from "../context/manager";
import { engineLanguages, engineSupports } from "../languageCatalog";
import { findLanguage, isMixed } from "../languages";
import { nextLanguage, requestedLanguage, romanizedMix } from "./detectLanguage";

describe("Tenglish and Hinglish", () => {
  it("are offered by the local engine and map to the Telugu and Hindi voices", () => {
    expect(engineLanguages("local").map((l) => l.name).slice(0, 3)).toEqual(["English", "Tenglish", "Hinglish"]);
    expect(engineSupports("local", "Tenglish")).toBe(true);
    expect(findLanguage("Tenglish")?.code).toBe("te");
    expect(findLanguage("Hinglish")?.code).toBe("hi");
    expect(isMixed("Hinglish")).toBe(true);
    expect(isMixed("Hindi")).toBe(false);
  });

  it("recognises romanised mixed speech", () => {
    expect(romanizedMix("photosynthesis ante enti?")).toBe("Tenglish");
    expect(romanizedMix("naaku ardham kaledu, inka simple ga cheppu")).toBe("Tenglish");
    expect(romanizedMix("Article 21 kya hai? samjhao")).toBe("Hinglish");
    expect(romanizedMix("What is photosynthesis?")).toBeNull();
    expect(romanizedMix("కిరణజన్య సంయోగక్రియ అంటే ఏమిటి")).toBeNull();
  });

  it("switches to the mixed language and stays there for native-script speech", () => {
    expect(nextLanguage("photosynthesis ante enti?", null)).toBe("Tenglish");
    expect(nextLanguage("photosynthesis ante enti?", "Telugu")).toBe("Tenglish");
    expect(nextLanguage("ఇది అర్థం కాలేదు", "Tenglish")).toBeUndefined();
    expect(nextLanguage("यह समझ नहीं आया", "Hinglish")).toBeUndefined();
    expect(nextLanguage("ఇది అర్థం కాలేదు", "Hinglish")).toBe("Telugu");
  });

  it("can be asked for by name", () => {
    expect(requestedLanguage("Tenglish lo cheppu")).toBe("Tenglish");
    expect(requestedLanguage("explain in Hinglish please")).toBe("Hinglish");
    expect(applyHeardLanguage(initialContext(), "Hinglish mein samjhao").language).toBe("Hinglish");
  });

  it("tells the model to mix English words in the native script", () => {
    expect(onlyLanguage("Tenglish")).toMatch(/everyday Telugu mixed with common English words/);
    expect(onlyLanguage("Tenglish")).toMatch(/Telugu script/);
    expect(onlyLanguage("Telugu")).toMatch(/no English words at all/);
    const s = pinLanguage(initialContext(), "Hinglish");
    expect(buildInstructions(s, { kind: "textbook", title: "T", author: "A", language: "English", chapters: [] })).toMatch(/Speak Hinglish/);
  });
});

describe("textbook questions outside the unit", () => {
  it("explains from general knowledge instead of refusing", () => {
    const study = buildInstructions(initialContext(), { kind: "textbook", title: "T", author: "A", language: "English", chapters: [] });
    expect(study).toMatch(/outside this unit: still explain it simply/);
    const story = buildInstructions(initialContext(), { kind: "story", title: "T", author: "A", language: "English", chapters: [] });
    expect(story).toMatch(/say you could not find it in the book/);
  });
});
