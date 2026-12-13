// The answers a prompt asks not to use again (src/draft/avoid.ts) and the length every job's prompt keeps: under the
// smaller assistants' box of 10,000 characters with every option chosen, the line of answers fitted into the room left.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Question } from "../src/index.ts";
import { ANGLES, AVOID_LINE_MAX, DRAFT_EXAMPLE, PROMPT_BUDGET, type QuizWishes, SEARCHES_MAX, type Variety, type RoundWishes, addQuestionsPrompt, addRoundPrompt, addTiebreakPrompt, answersToAvoid, drawVariety, fromDraft, newQuizPrompt } from "../src/draft/index.ts";
import { avoidLine, withAvoid } from "../src/draft/avoid.ts";
import { seededRandom, testEnv } from "./helpers.ts";

const quiz = fromDraft(DRAFT_EXAMPLE, { now: "2026-12-06T10:00:00.000Z", language: "en", quizName: "Q", roundName: (n) => `R${String(n)}` }, testEnv()).quiz;
if (!quiz) throw new Error("the example makes a quiz");
const round = quiz.rounds[0];
if (!round) throw new Error("the example has a round");

/** Every option chosen: the longest prompts the creator makes. */
const FULL: QuizWishes = { topic: "Geography", audience: "friends", difficulty: "mixed", name: "", language: "en", rounds: 4, perRound: 8, answers: ["open", "choice", "trueFalse"], seconds: 30, points: 1, specials: ["pyramid", "safe", "laugh", "task"], pictures: true, extra: "", ui: "en" };
/** 60 kept answers of the longest kept size. */
/** "Add a round with AI" with every option: a standard round of 20 questions, pictures. */
const ROUND: RoundWishes = { ...FULL, round: { kind: "standard", questions: 20, seconds: 30, points: 1 } };
const LONG = Array.from({ length: 60 }, (_, index) => `${String(index).padStart(2, "0")} ${"x".repeat(57)}`);
const draw = (count: number, avoid: readonly string[] = LONG, isNumeric = false): Variety => drawVariety({ count, avoid, random: seededRandom(3), ...(isNumeric ? { isNumeric } : {}) });

describe("the answers to avoid", () => {
  it("are the short answers of the questions taken: open, the right options, a number with its unit", () => {
    const rounds = quiz.rounds.slice(0, 1).flatMap((one) => one.questions);
    // The Great Wall's true / false brings nothing.
    expect(answersToAvoid(rounds)).toEqual(["The Seine", "Mars", "Venus", "Water Closet", "Queen — Bohemian Rhapsody"]);
    const tiebreak = quiz.rounds.at(-1)?.questions ?? [];
    expect(answersToAvoid(tiebreak)).toContain("8848.86 m");
    expect(answersToAvoid(tiebreak)).toContain("1989");
    // True / false, a digit and a pyramid's list bring nothing.
    const safe = quiz.rounds.find((one) => one.kind === "safe")?.questions ?? [];
    expect(answersToAvoid(safe)).toEqual([]);
  });

  it("are one line each, cut to 60 characters, empty ones left out", () => {
    const question = (answer: Question["answer"]): Question => ({ id: "z", kind: "text", prompt: "?", answer });
    const answers = answersToAvoid([question({ type: "open", text: `  A very\nlong ${"answer ".repeat(20)}` })]);
    expect(answers).toHaveLength(1);
    expect(answers[0]?.length).toBeLessThanOrEqual(60);
    expect(answers[0]).toMatch(/^A very long answer/);
    expect(answersToAvoid([question({ type: "open", text: "  " }), question({ type: "number" }), question({ type: "choice", options: [{ id: "a", text: "A" }], correct: [] })])).toEqual([]);
  });

  it("make one line, newest first, of at most 600 characters", () => {
    expect(avoidLine(["Lake Baikal", "Ob", "Danube"], 1000)).toBe("- Do not use these answers again (earlier quizzes): Lake Baikal; Ob; Danube");
    const line = avoidLine(LONG, 5000);
    expect(line.length).toBeLessThanOrEqual(AVOID_LINE_MAX);
    expect(line).toContain(LONG[0]);
    expect(line).not.toContain(LONG[59]);
    expect(avoidLine([], 1000)).toBe("");
    expect(avoidLine(LONG, 40)).toBe("");
  });

  it("property: never push a prompt past the box; a prompt already past it gets none", () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 12_000 }), fc.array(fc.string({ minLength: 1, maxLength: 60 }), { maxLength: 60 }), (size, answers) => {
      const bare = "x".repeat(size);
      const made = withAvoid(answers, (line) => (line === "" ? bare : `${bare}\n${line}`));
      expect(made.length).toBeLessThanOrEqual(Math.max(bare.length, PROMPT_BUDGET - 1));
      if (made !== bare) expect(made.length - bare.length).toBeLessThanOrEqual(AVOID_LINE_MAX + 1);
    }));
  });
});

describe("every job's prompt fits the smaller assistants' box", () => {
  it("with every option and 60 long answers kept: under 10,000 characters, with answers to avoid in it", () => {
    const prompts = [
      newQuizPrompt(FULL, draw(4)),
      newQuizPrompt({ ...FULL, language: "bg", ui: "bg", rounds: 10, perRound: 15 }, draw(10)),
      newQuizPrompt({ ...FULL, language: "de", ui: "de", rounds: 10, perRound: 15 }, draw(10)),
      addRoundPrompt(quiz, ROUND, draw(1)),
      addQuestionsPrompt(quiz, round, { ...FULL, perRound: 20 }, draw(2)),
      addTiebreakPrompt(quiz, { ...FULL, perRound: 5 }, draw(5, LONG, true)),
    ];
    for (const prompt of prompts) {
      expect(prompt.length).toBeLessThan(PROMPT_BUDGET);
      expect(prompt).toContain("- Do not use these answers again (earlier quizzes): 00 ");
    }
  });

  it("the worst draw — the longest angles, 5 searches — still fits without answers to avoid (the form asks for 10 rounds at most)", () => {
    const longest = (count: number, isNumeric = false): Variety => ({
      angles: ANGLES.filter((angle) => !isNumeric || angle.isNumeric).map((angle) => angle.text).sort((a, b) => b.length - a.length).slice(0, count),
      searches: SEARCHES_MAX,
      avoid: [],
    });
    const prompts = [
      newQuizPrompt({ ...FULL, rounds: 10, perRound: 20 }, longest(10)),
      newQuizPrompt({ ...FULL, language: "bg", ui: "bg", rounds: 10, perRound: 20 }, longest(10)),
      addRoundPrompt(quiz, { ...ROUND, language: "bg", ui: "bg" }, longest(1)),
      newQuizPrompt({ ...FULL, language: "de", ui: "de", rounds: 10, perRound: 20 }, longest(10)),
      addRoundPrompt(quiz, { ...ROUND, language: "de", ui: "de", round: { kind: "safe", seconds: 45, bonus: 3 } }, longest(1)),
      addQuestionsPrompt(quiz, round, { ...FULL, perRound: 20 }, longest(2)),
      addTiebreakPrompt(quiz, { ...FULL, perRound: 5 }, longest(5, true)),
    ];
    for (const prompt of prompts) expect(prompt.length).toBeLessThan(PROMPT_BUDGET);
  });

  it("a whole quiz of 4 × 8 with every option leaves room for a line of answers", () => {
    const bare = newQuizPrompt(FULL, draw(4, []));
    expect(bare.length).toBeLessThan(PROMPT_BUDGET - 400);
    expect(newQuizPrompt(FULL, draw(4)).length - bare.length).toBeGreaterThan(400);
  });
});
