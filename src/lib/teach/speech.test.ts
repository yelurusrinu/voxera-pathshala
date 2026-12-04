import { describe, expect, it } from "vitest";
import { mathToSpeech } from "./speech";
import { parseTeachCommand, stepNote } from "./voice";

describe("mathToSpeech", () => {
  it("reads algebra in English", () => {
    expect(mathToSpeech("2x^2 + x - 300 = 0")).toBe("two x squared plus x minus three hundred equals zero");
    expect(mathToSpeech("\\frac{3}{2}")).toBe("three over two");
    expect(mathToSpeech("\\sqrt{3}x")).toBe("the square root of three x");
    expect(mathToSpeech("x^3 - 4")).toBe("x cubed minus four");
    expect(mathToSpeech("x = -12.5")).toBe("x equals minus twelve point five");
  });

  it("reads chemistry", () => {
    expect(mathToSpeech("H₂O")).toBe("H two O");
    expect(mathToSpeech("2H2 + O2 → 2H2O", "en", { chem: true })).toBe("two H two plus O two gives two H two O");
    expect(mathToSpeech("Zn + H2SO4 → ZnSO4 + H2", "en", { chem: true })).toBe("Z N plus H two S O four gives Z N S O four plus H two");
    expect(mathToSpeech("CaO(s)", "en", { chem: true })).toBe("C A O (solid)");
  });

  it("leaves ordinary words alone", () => {
    expect(mathToSpeech("In this step we add 5 to both sides.")).toBe("In this step we add five to both sides.");
  });

  it("reads in Hindi", () => {
    expect(mathToSpeech("2x^2 = 8", "hi")).toBe("दो x का वर्ग बराबर आठ");
    expect(mathToSpeech("\\frac{3}{2}", "hi")).toBe("तीन बटा दो");
    expect(mathToSpeech("H2O → H2", "hi", { chem: true })).toBe("H दो O बनाता है H दो");
  });
});

describe("parseTeachCommand", () => {
  it("understands short board commands", () => {
    expect(parseTeachCommand("Next step please.")).toBe("next");
    expect(parseTeachCommand("okay next")).toBe("next");
    expect(parseTeachCommand("go back")).toBe("back");
    expect(parseTeachCommand("Why?")).toBe("why");
    expect(parseTeachCommand("say that again")).toBe("repeat");
    expect(parseTeachCommand("Let me try")).toBe("try");
    expect(parseTeachCommand("give me a hint")).toBe("hint");
    expect(parseTeachCommand("अगला स्टेप")).toBe("next");
    expect(parseTeachCommand("क्यों")).toBe("why");
    expect(parseTeachCommand("फिर से")).toBe("repeat");
  });

  it("ignores real questions", () => {
    expect(parseTeachCommand("why do we split the middle term into two parts here")).toBeNull();
    expect(parseTeachCommand("what is a root")).toBeNull();
    expect(parseTeachCommand("")).toBeNull();
  });
});

describe("stepNote", () => {
  it("speaks maths as words and tells the tutor not to judge", () => {
    const note = stepNote({ unitTitle: "Example 3", stepLabel: "step 2 of 5", say: "Split -5x as -2x - 3x.", show: "2x^2 - 2x - 3x + 3" });
    expect(note).toContain("two x squared minus two x minus three x plus three");
    expect(note).toContain("do not judge answers");
  });
});
