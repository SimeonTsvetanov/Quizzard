// What makes AI quizzes on one topic differ (src/draft/variety.ts): the angles Quizmage draws (no repeats, the
// topic kept, the same seed the same draw), the number of web searches, and the rules every job's prompt carries.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ANGLES, DRAFT_EXAMPLE, type QuizWishes, SEARCHES_MAX, SEARCHES_MIN, addQuestionsPrompt, addRoundPrompt, addTiebreakPrompt, checkPrompt, draftGuide, drawAngles, drawSearches, drawVariety, fromDraft, newQuizPrompt } from "../src/draft/index.ts";
import { seededRandom, testEnv } from "./helpers.ts";

const WISHES: QuizWishes = { topic: "Geography", audience: "friends", difficulty: "mixed", name: "", language: "en", rounds: 4, perRound: 8, answers: ["open", "choice", "trueFalse"], seconds: 30, points: 1, specials: [], pictures: false, extra: "", ui: "en" };
const quiz = fromDraft(DRAFT_EXAMPLE, { now: "2026-12-06T10:00:00.000Z", language: "en", quizName: "Q", roundName: (n) => `R${String(n)}` }, testEnv()).quiz;
if (!quiz) throw new Error("the example makes a quiz");
const round = quiz.rounds[0];
if (!round) throw new Error("the example has a round");
const ALL = ANGLES.map((angle) => angle.text);

describe("the angles Quizmage draws", () => {
  it("property: up to the whole list, no angle twice in one draw", () => {
    fc.assert(fc.property(fc.integer(), fc.integer({ min: 0, max: ALL.length }), (seed, count) => {
      const drawn = drawAngles(count, seededRandom(seed));
      expect(drawn).toHaveLength(count);
      expect(new Set(drawn).size).toBe(count);
      for (const angle of drawn) expect(ALL).toContain(angle);
    }));
  });

  it("property: more rounds than angles use every angle before one comes again", () => {
    fc.assert(fc.property(fc.integer(), fc.integer({ min: ALL.length + 1, max: 3 * ALL.length }), (seed, count) => {
      const drawn = drawAngles(count, seededRandom(seed));
      expect(new Set(drawn.slice(0, ALL.length)).size).toBe(ALL.length);
      for (const angle of ALL) expect(drawn.filter((one) => one === angle).length).toBeLessThanOrEqual(Math.ceil(count / ALL.length));
    }));
  });

  it("the same seed draws the same angles and searches; other seeds draw others", () => {
    const one = drawVariety({ count: 4, avoid: [], random: seededRandom(42) });
    expect(drawVariety({ count: 4, avoid: [], random: seededRandom(42) })).toEqual(one);
    const others = new Set([1, 2, 3, 4, 5].map((seed) => drawAngles(4, seededRandom(seed)).join("|")));
    expect(others.size).toBeGreaterThan(1);
  });

  it("a tiebreak draws only angles whose answers are numbers", () => {
    const numeric = ANGLES.filter((angle) => angle.isNumeric).map((angle) => angle.text);
    for (const seed of [1, 2, 3]) {
      for (const angle of drawVariety({ count: 5, isNumeric: true, avoid: [], random: seededRandom(seed) }).angles) expect(numeric).toContain(angle);
    }
  });

  it("a list of 12–16 short lines", () => {
    expect(ALL.length).toBeGreaterThanOrEqual(12);
    expect(ALL.length).toBeLessThanOrEqual(16);
    expect(new Set(ALL).size).toBe(ALL.length);
    for (const angle of ALL) expect(angle.length).toBeLessThan(40);
  });
});

describe("the web searches", () => {
  it("property: always 1 to 5, whatever the source returns", () => {
    fc.assert(fc.property(fc.double({ min: 0, max: 1, noNaN: true }), (value) => {
      const searches = drawSearches(() => value);
      expect(searches).toBeGreaterThanOrEqual(SEARCHES_MIN);
      expect(searches).toBeLessThanOrEqual(SEARCHES_MAX);
      expect(Number.isInteger(searches)).toBe(true);
    }));
  });

  it("every number from 1 to 5 can be drawn, and the prompt names it", () => {
    expect([0, 0.2, 0.4, 0.6, 0.99].map((value) => drawSearches(() => value))).toEqual([1, 2, 3, 4, 5]);
    const variety = { angles: [], searches: 1, avoid: [] };
    expect(newQuizPrompt(WISHES, variety)).toContain("- If you can search the web, do 1 search for fresh, less-known facts on the topic before writing; if you cannot, skip this.");
    expect(newQuizPrompt(WISHES, { ...variety, searches: 4 })).toContain("do 4 searches for fresh");
  });
});

describe("the prompts of every job that writes questions", () => {
  const variety = drawVariety({ count: 4, avoid: [], random: seededRandom(7) });
  const tiebreak = drawVariety({ count: 3, isNumeric: true, avoid: [], random: seededRandom(7) });
  const jobs = {
    quiz: newQuizPrompt(WISHES, variety),
    round: addRoundPrompt(quiz, { ...WISHES, round: { kind: "standard", questions: 6, seconds: 30, points: 1 } }, { ...variety, angles: variety.angles.slice(0, 1) }),
    questions: addQuestionsPrompt(quiz, round, { ...WISHES, perRound: 5 }, { ...variety, angles: variety.angles.slice(0, 1) }),
    tiebreak: addTiebreakPrompt(quiz, { ...WISHES, perRound: 3 }, tiebreak),
  };

  it("ask for surprise, three times the facts, recent eras, checkable facts and say why in the explanation", () => {
    for (const prompt of [...Object.values(jobs), draftGuide()]) {
      expect(prompt).toContain("Every question has a surprise or an \"aha\"; skip the stock questions every quiz asks");
      expect(prompt).toContain("think of about 3 times as many facts as you need, from different sides of the topic; drop the best-known; use the rest. Do not show this list.");
      expect(prompt).toContain("Use all eras, leaning recent (unless the topic is one era): about half from 2000 to today (the last few years only if you are sure), a third from the 1980s–90s");
      expect(prompt).toContain("checkable on Wikipedia or another reliable source; if unsure, drop it. The `explanation` says in one line why it is interesting.");
    }
    for (const prompt of Object.values(jobs)) expect(prompt).toMatch(/do [1-5] searches? for fresh, less-known facts/);
    // The check of the answers keeps its own rules; the site's guide draws nothing.
    expect(checkPrompt(quiz, "en")).not.toContain("Use all eras");
    expect(draftGuide()).not.toContain("searches for fresh");
  });

  it("keep the topic: each round is the topic seen through its angle, in the order drawn", () => {
    const [first = "", second = ""] = variety.angles;
    expect(jobs.quiz).toContain(`- Angles Quizmage drew, one a round: 1. ${first}; 2. ${second}; `);
    expect(jobs.quiz).toContain("Each round stays about Geography, seen through its angle, never a new topic; a round the person described keeps their words.");
    expect(jobs.round).toContain(`- Quizmage drew an angle: ${first} — a way into the round's subject, never a new one.`);
    expect(jobs.questions).toContain(`- Quizmage drew an angle: ${first} — a way into the round's subject, never a new one.`);
    expect(jobs.tiebreak).toContain("one a question: 1. ");
    expect(jobs.tiebreak).toContain("Each question stays about Geography");
    expect(newQuizPrompt({ ...WISHES, topic: "" }, variety)).toContain("Each round stays about a subject of your choice, seen through its angle");
  });

  it("a quiz of special rounds only draws no angles", () => {
    const prompt = newQuizPrompt({ ...WISHES, rounds: 0, specials: ["safe"] }, drawVariety({ count: 0, avoid: [], random: seededRandom(1) }));
    expect(prompt).not.toContain("Angles Quizmage drew");
    expect(prompt).toMatch(/do [1-5] searches? for fresh/);
  });
});
