import { describe, expect, it } from "vitest";
import { ENGINE_LANGUAGE_CODES, engineLanguages, engineSupports, findCatalogLanguage } from "./languageCatalog";

describe("language catalog", () => {
  it("lists the languages the local engine can hear and speak", () => {
    expect(ENGINE_LANGUAGE_CODES.local).toHaveLength(11);
    expect(engineLanguages("local")[0].name).toBe("English");
  });

  it("supports Indian languages and rejects ones Whisper cannot hear", () => {
    expect(engineSupports("local", "Telugu")).toBe(true);
    expect(engineSupports("local", "Hindi")).toBe(true);
    expect(engineSupports("local", "Odia")).toBe(false);
    expect(engineSupports("local", null)).toBe(true);
  });

  it("finds a language by name or code", () => {
    expect(findCatalogLanguage("te")?.name).toBe("Telugu");
    expect(findCatalogLanguage("kannada")?.code).toBe("kn");
  });
});
