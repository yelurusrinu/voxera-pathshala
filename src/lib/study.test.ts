import { describe, expect, it } from "vitest";
import { advanceDrill, initialContext, recordCheck, startDrill, type BookBrief } from "./context/manager";
import { alreadyChecked, answerPrompt, armedNotes, isQuestion, buildDrill, cardQuestion, drillStartNote, drillRequest, drillRequests, drillStep, isDoubt, lessonQuizNote, optionResult, verdictNote, isAgreement, detectLearner, finishedChapter, ideaOf, isDrillStop, isQuizRequest, isReviseRequest, isSkip, parseResult, pickTest, testChapters } from "./study";

const chapters = [
  { index: 0, title: "Lesson 1 — What is electric current?", firstChunk: 0, lastChunk: 1 },
  { index: 1, title: "Lesson 2 — Potential difference: what pushes the charge", firstChunk: 2, lastChunk: 3 },
];

describe("detectLearner", () => {
  it.each([
    ["Class 10", "Class 10"],
    ["I'm in 8th class", "Class 8"],
    ["10th", "Class 10"],
    ["7", "Class 7"],
    ["నేను పదో తరగతి", "Class 10"],
    ["9వ తరగతి", "Class 9"],
    ["मैं आठवीं कक्षा में हूँ", "Class 8"],
    ["कक्षा 6", "Class 6"],
    ["preparing for UPSC", "UPSC aspirant"],
    ["TSPSC group 2", "TSPSC aspirant"],
    ["B.Com first year", "College student"],
    ["Competitive exam", "Competitive exam aspirant"],
  ])("%s → %s", (said, learner) => {
    expect(detectLearner(said)).toBe(learner);
  });

  it("ignores ordinary sentences", () => {
    expect(detectLearner("what is resistance?")).toBeNull();
    expect(detectLearner("I read the 1st lesson yesterday and did not understand it")).toBeNull();
    expect(detectLearner("पहली बार पढ़ रहा हूँ")).toBeNull();
  });
});

describe("lesson checks", () => {
  it("names the idea after the lesson title", () => {
    expect(ideaOf(chapters[0])).toBe("What is electric current");
    expect(ideaOf({ title: "Article 14 — Equality before law" })).toBe("Article 14 — Equality before law");
    expect(ideaOf({ title: "పాఠం 2 — ఆకు: మొక్క యొక్క ఆహార కర్మాగారం" })).toBe("ఆకు: మొక్క యొక్క ఆహార కర్మాగారం");
  });

  it("finds the lesson that just ended", () => {
    const s = { ...initialContext(), position: 1, lastBlockSize: 1, furthestRead: 1 };
    expect(finishedChapter(s, chapters)?.index).toBe(0);
    expect(finishedChapter({ ...s, position: 0, furthestRead: 0 }, chapters)).toBeNull();
    expect(finishedChapter(initialContext(), chapters)).toBeNull();
  });

  it("remembers a lesson already checked", () => {
    const s = recordCheck({ ...initialContext(), position: 1 }, "What is electric current", "understood", 1);
    expect(alreadyChecked(s, chapters[0])).toBe(true);
    expect(alreadyChecked(s, chapters[1])).toBe(false);
  });

  it("treats go-on replies as skipping the check", () => {
    expect(isSkip("Go on")).toBe(true);
    expect(isSkip("ముందుకు")).toBe(true);
    expect(isSkip("Current is the flow of charge")).toBe(false);
  });

  it("reads the judge's result", () => {
    expect(parseResult('{"result":"partly"}')).toBe("partly");
    expect(parseResult('{"result":"great"}')).toBeNull();
    expect(parseResult("not json")).toBeNull();
  });
});

describe("quiz and revision requests", () => {
  it("recognises asks for a quiz in English, Telugu and Hindi", () => {
    for (const t of ["Quiz me", "quiz me on this lesson", "can you test me", "ask me some questions", "నాకు ప్రశ్నలు అడుగు", "मुझसे सवाल पूछो"]) {
      expect(isQuizRequest(t), t).toBe(true);
    }
    expect(isQuizRequest("what is a question mark")).toBe(false);
  });

  it("recognises asks to revise", () => {
    for (const t of ["Revise my weak topics", "let's do revision", "రివిజన్ చేద్దాం", "रिवीजन करो"]) expect(isReviseRequest(t), t).toBe(true);
    expect(isReviseRequest("explain photosynthesis")).toBe(false);
  });

  it("stops a drill only on clear stop words, not on answers starting with no", () => {
    expect(isDrillStop("stop the quiz")).toBe(true);
    expect(isDrillStop("enough")).toBe(true);
    expect(isDrillStop("No, it is a base")).toBe(false);
    expect(isDrillStop("the stomach")).toBe(false);
  });

  it("treats a short yes as agreeing to start, not as an answer", () => {
    for (const t of ["Yes", "ok let's start", "సరే", "हाँ"]) expect(isAgreement(t), t).toBe(true);
    expect(isAgreement("Yes, because light bends in water")).toBe(false);
    expect(isAgreement("red orange yellow")).toBe(false);
  });

  it("grades against the question asked and the model answer", () => {
    const p = answerPrompt("Why do we see lightning first?", "Light is faster than sound.", "lesson", "light goes fast", "Class 8");
    expect(p).toContain("Why do we see lightning first?");
    expect(p).toContain("A correct answer is: Light is faster than sound.");
    expect(answerPrompt("Q", undefined, "l", "a", null)).not.toContain("A correct answer");
  });
});

describe("armed notes", () => {
  const book: BookBrief = {
    kind: "textbook",
    title: "Acids",
    author: "Voxera Pathshala",
    language: "English",
    chapters: [{ title: "Lesson 4 — The pH scale", firstChunk: 0, lastChunk: 1 }],
    notes: [{ points: ["p"], words: [], map: { label: "m" }, quiz: [{ q: "What is the pH of pure water?", a: "7" }, { q: "Which is stronger, pH 2 or 5?", a: "pH 2" }] }],
  };

  it("arms quiz and revision starts that fire only on matching words, for textbooks only", () => {
    const notes = armedNotes(initialContext(), book);
    const fires = (text: string) => notes.find((n) => new RegExp(n.when!, "i").test(text));
    expect(fires("please quiz me")!.text).toContain('Question 1: What is the pH of pure water?"');
    expect(fires("test me on the whole book")!.text).toContain("Let's start the whole-book test: 2 questions");
    expect(fires("let's do revision")!.text).toContain("Nothing is marked to revise");
    expect(fires("what is pH?")).toBeUndefined();
    expect(armedNotes(initialContext(), { ...book, kind: "story" })).toEqual([]);
  });

  it("walks a running quiz one answer at a time and ends it", () => {
    const items = book.notes![0]!.quiz.map((x) => ({ idea: x.q, chapter: 0, q: x.q, a: x.a }));
    const s = startDrill(initialContext(), { kind: "quiz", items, next: 0 });
    const [first] = armedNotes(s, book);
    expect(first.when).toBeUndefined();
    expect(first.text).toContain('answer to question 1: "What is the pH of pure water?"');
    expect(first.check).toEqual({ id: "What is the pH of pure water?", question: "What is the pH of pure water?", answer: "7" });
    expect(first.text).not.toContain("(7)");
    expect(first.text).toContain('say only this next question, in the listener\'s language, and stop: "Question 2: Which is stronger, pH 2 or 5?"');
    const [last] = armedNotes(advanceDrill(s), book);
    expect(last.text).toContain("say the quiz is finished: their score and every answer with its reason are on the screen");
  });

  it("starts revision with the first weak idea and grades it against the tutor's own question", () => {
    const s = recordCheck(recordCheck(initialContext(), "Neutral pH", "revise", 1), "Acid rain", "partly", 2);
    expect(armedNotes(s, book).find((n) => n.when?.includes("revis"))!.text).toContain('explain "Neutral pH" again simply');
    const running = startDrill(s, { kind: "revise", next: 0, items: [{ idea: "Neutral pH", chapter: 0 }, { idea: "Acid rain", chapter: 0 }] });
    const [step] = armedNotes(running, book);
    expect(step.check).toEqual({ id: "Neutral pH", question: "", answer: "" });
    expect(step.text).toContain('explain "Acid rain" again simply');
    expect(step.text).toContain("Never end with \"Shall I go on?\"");
  });
});

describe("tests, flashcards and doubts", () => {
  const book: BookBrief = {
    kind: "textbook",
    title: "Light",
    author: "Voxera Pathshala",
    language: "English",
    chapters: [
      { title: "Lesson 1 — Sources", firstChunk: 0, lastChunk: 0 },
      { title: "Lesson 2 — Shadows", firstChunk: 1, lastChunk: 1 },
    ],
    notes: [
      { points: ["p"], words: [{ term: "luminous", meaning: "gives out its own light" }], map: { label: "m" }, quiz: [{ q: "A?", a: "a", options: ["x", "a"], correct: 1 }, { q: "B?", a: "b" }, { q: "C?", a: "c" }] },
      { points: ["p"], words: [], map: { label: "m" }, quiz: [{ q: "D?", a: "d" }, { q: "E?", a: "e" }, { q: "F?", a: "f" }] },
    ],
  };

  it("routes spoken requests to the right drill", () => {
    expect(drillRequest("test me on the whole book")).toBe("test");
    expect(drillRequest("chapter test please")).toBe("test");
    expect(drillRequest("flashcards")).toBe("cards");
    expect(drillRequest("key words practice")).toBe("cards");
    expect(drillRequest("quiz me")).toBe("quiz");
    expect(drillRequest("revise my weak topics")).toBe("revise");
    expect(drillRequest("what is a shadow")).toBeNull();
  });

  it("builds a whole-book test from every lesson and flashcards from key words", () => {
    const test = buildDrill("test", initialContext(), book, 0)!;
    expect(test.items.map((i) => i.q)).toEqual(["A?", "B?", "D?", "E?"]);
    expect(test.items[0]).toMatchObject({ options: ["x", "a"], correct: 1 });
    const cards = buildDrill("cards", initialContext(), book, 0)!;
    expect(cards.items).toEqual([{ idea: "luminous", chapter: 0, term: "luminous", q: 'What does "luminous" mean?', a: "gives out its own light" }]);
    expect(buildDrill("cards", initialContext(), book, 1)).toBeNull();
    expect(cardQuestion("పత్రహరితం", "Telugu")).toBe('"పత్రహరితం" అంటే ఏమిటి?');
  });

  it("marks a tapped option and gives the reason in the spoken feedback", () => {
    const item = buildDrill("quiz", initialContext(), book, 0)!.items[0];
    expect(optionResult(item, 1)).toBe("understood");
    expect(optionResult(item, 0)).toBe("revise");
    expect(verdictNote("understood", "a")).toContain("then give the reason in one sentence: a");
    expect(verdictNote("revise", "a")).toContain("say the correct answer and the reason: a");
  });

  it("ends an automatic lesson quiz by moving on to the next lesson, or offering the whole-book test", () => {
    const quiz = buildDrill("quiz", initialContext(), book, 0)!;
    expect(lessonQuizNote("Sources", quiz)).toContain('Quick quiz: 3 questions, also on your screen. Question 1: A?"');
    const last = { ...quiz, next: 2 };
    expect(drillStep({ ...last, after: "next-lesson" })).toContain("call read_passage with from=next.");
    expect(drillStep({ ...last, after: "next-lesson" })).not.toContain("Do not call any tool");
    expect(drillStep({ ...last, after: "book-end" })).toContain('"test me on the whole book"');
    expect(drillStep(last)).toContain("Do not call any tool");
  });

  it("logs questions as doubts but not commands, answers or class", () => {
    for (const t of ["What is chlorophyll?", "why do plants need sunlight", "photosynthesis ante enti", "ఇది ఎందుకు జరుగుతుంది", "yeh kaise hota hai"]) expect(isDoubt(t), t).toBe(true);
    for (const t of ["continue reading", "quiz me", "Class 7", "yes", "stop", "photosynthesis"]) expect(isDoubt(t), t).toBe(false);
  });
});

describe("drill requests do not hijack normal talk", () => {
  it("ignores everyday sentences that only mention quiz, revision, key words or questions", () => {
    for (const t of [
      "मैं एक सवाल पूछना चाहता हूँ",
      "फिर से दोहराओ",
      "पूरे पाठ को समझाओ",
      "What are the key words in this paragraph?",
      "Why did the quiz say pH 5 is stronger?",
      "What is the revision of a law?",
      "ముఖ్య పదాలు ఏమిటి",
    ]) expect(drillRequests(t), t).toEqual([]);
  });

  it("still hears real requests", () => {
    expect(drillRequest("quiz me")).toBe("quiz");
    expect(drillRequest("mujhe quiz do")).toBe("quiz");
    expect(drillRequest("give me a quiz")).toBe("quiz");
    expect(drillRequest("నాకు క్విజ్ పెట్టు")).toBe("quiz");
    expect(drillRequest("मुझसे सवाल पूछो")).toBe("quiz");
    expect(drillRequest("let's do revision")).toBe("revise");
    expect(drillRequest("revise my weak topics")).toBe("revise");
    expect(drillRequest("whole book test please")).toBe("test");
    expect(drillRequest("flashcards")).toBe("cards");
    expect(drillRequests("quiz me on key words practice")).toEqual(["cards", "quiz"]);
  });
});

describe("revising missed quiz questions", () => {
  it("brings back the original question with its options, and teaches before asking it", () => {
    const book: BookBrief = {
      kind: "textbook",
      title: "Acids",
      author: "",
      language: "English",
      chapters: [{ title: "Lesson 1 — Sour", firstChunk: 0, lastChunk: 0 }],
      notes: [{ points: ["p"], words: [], map: { label: "m" }, quiz: [{ q: "Which acid is in curd?", a: "Lactic acid.", options: ["Citric", "Lactic"], correct: 1 }] }],
    };
    const s = recordCheck(recordCheck(initialContext(), "Which acid is in curd?", "revise", 1, 0), "Neutral pH", "partly", 2, 0);
    const drill = buildDrill("revise", s, book, 0)!;
    expect(drill.items[0]).toMatchObject({ q: "Which acid is in curd?", a: "Lactic acid.", options: ["Citric", "Lactic"], correct: 1 });
    expect(drill.items[1]).toEqual({ idea: "Neutral pH", chapter: 0 });
    expect(drillStartNote(drill)).toContain('without saying its answer');
    expect(drillStartNote(drill)).toContain('"Question 1: Which acid is in curd?"');
    const [step] = armedNotes(startDrill(s, drill), book);
    expect(step.check).toEqual({ id: "Which acid is in curd?", question: "Which acid is in curd?", answer: "Lactic acid." });
    expect(step.text).toContain('explain "Neutral pH" again simply');
  });
});

describe("questions during a quiz", () => {
  it("treats questions as doubts, not answers", () => {
    for (const t of ["What does translucent mean? Please explain with a simple example.", "why is that?", "can you explain again", "photosynthesis ante enti", "ఇది అర్థం కాలేదు"]) expect(isQuestion(t), t).toBe(true);
    for (const t of ["They are called luminous objects.", "Because light travels in straight lines", "Translucent", "pH 2 wala strong hai"]) expect(isQuestion(t), t).toBe(false);
  });

  it("arms the step note so a question gets answered and the quiz question repeated", () => {
    const items = [{ idea: "Q1?", chapter: 0, q: "Q1?", a: "A1" }];
    const book: BookBrief = { kind: "textbook", title: "T", author: "", language: "English", chapters: [{ title: "Lesson 1 — X", firstChunk: 0, lastChunk: 0 }] };
    const [step] = armedNotes(startDrill(initialContext(), { kind: "quiz", items, next: 0 }), book);
    expect(new RegExp(step.unless!, "i").test("What does translucent mean?")).toBe(true);
    expect(new RegExp(step.unless!, "i").test("Okay, stop now please.")).toBe(true);
    expect(new RegExp(step.unless!, "i").test("Light travels in straight lines")).toBe(false);
    expect(step.otherwise).toContain('say only this question again and stop: "Question 1: Q1?"');
  });
});

describe("tests by scope", () => {
  it("covers this lesson, lessons learned so far, or the whole book", () => {
    expect(testChapters("lesson", 3, 5, 10)).toEqual([3]);
    expect(testChapters("learned", 1, 3, 10)).toEqual([0, 1, 2, 3]);
    expect(testChapters("book", 1, 3, 4)).toEqual([0, 1, 2, 3]);
  });
  it("picks 10 at random and puts recently asked questions last", () => {
    const pool = Array.from({ length: 25 }, (_, i) => ({ idea: `q${i}`, chapter: 0, q: `q${i}` }));
    const recent = pool.slice(0, 15).map((x) => x.q);
    const picked = pickTest(pool, recent);
    expect(picked).toHaveLength(10);
    expect(picked.every((x) => !recent.includes(x.q ?? ""))).toBe(true);
    expect(pickTest(pool, []).map((x) => x.q)).not.toEqual(pool.slice(0, 10).map((x) => x.q));
  });
});
