// How an AI answer comes back (src/draft/hand-over.ts, answer-kind.ts): every prompt asks for one block with
// nothing around it, the example is laid out one item a line and stays the same JSON, and what is pasted is
// told apart — an answer, a cut-off one, the creator's own prompt, or anything else.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DRAFT_EXAMPLE, type QuizWishes, addQuestionsPrompt, addRoundPrompt, addTiebreakPrompt, answerKind, checkPrompt, draftGuide, fromDraft, isPromptText, jsonBlock, newQuizPrompt, readPasted } from "../src/draft/index.ts";
import { testEnv } from "./helpers.ts";

const WISHES: QuizWishes = { topic: "", audience: "friends", difficulty: "mixed", name: "", language: "en", rounds: 4, perRound: 8, answers: ["open", "choice", "trueFalse"], seconds: 30, points: 1, specials: ["pyramid", "safe", "laugh", "task"], pictures: true, extra: "", ui: "en" };
const quiz = fromDraft(DRAFT_EXAMPLE, { now: "2026-12-06T10:00:00.000Z", language: "en", quizName: "Q", roundName: (n) => `R${String(n)}` }, testEnv()).quiz;
if (!quiz) throw new Error("the example makes a quiz");
const round = quiz.rounds[0];
if (!round) throw new Error("the example has a round");

/** Every prompt the creator copies, and the site's guide. */
const PROMPTS: readonly string[] = [newQuizPrompt(WISHES), addRoundPrompt(quiz, { ...WISHES, round: { kind: "pyramid", seconds: 60 } }), addQuestionsPrompt(quiz, round, WISHES), addTiebreakPrompt(quiz, { ...WISHES, perRound: 5 }), checkPrompt(quiz, "bg"), draftGuide()];

describe("the prompts' hand-over", () => {
  it("every prompt asks for one block, the typographic quotes and the way on after a cut", () => {
    for (const prompt of PROMPTS) {
      expect(prompt).toContain("```json code block");
      expect(prompt).toContain("never with a plain \"");
      expect(prompt).toContain("If you are cut off and the person writes \"continue\" (or „продължи“, „weiter“)");
    }
    // The site's guide alone ends the answer with the way back: no window showed it to the person.
    expect(draftGuide()).toContain("(in Bulgarian: \"Постави\" and \"Направи куиза\"; in German: \"Einfügen\" and \"Quiz erstellen\")");
    expect(draftGuide()).toContain("then \"Make a quiz with AI\" (in Bulgarian: \"Направи куиз с ИИ\"; in German: \"Quiz mit KI erstellen\")");
    for (const prompt of PROMPTS.slice(0, 4)) expect(prompt).toContain("Write nothing before or after the block.");
  });

  it("a whole quiz with every option asked for fits the smaller assistants' box: under 10,000 characters", () => {
    expect(newQuizPrompt(WISHES).length).toBeLessThan(10_000);
    expect(newQuizPrompt({ ...WISHES, language: "bg", ui: "bg", rounds: 10, perRound: 15 }).length).toBeLessThan(10_000);
    expect(newQuizPrompt({ ...WISHES, language: "de", ui: "de", rounds: 10, perRound: 15 }).length).toBeLessThan(10_000);
  });

  it("the example in a prompt is the guide's own JSON, one question a line", () => {
    const block = jsonBlock(DRAFT_EXAMPLE);
    expect(JSON.parse(block.replace(/^```json\n|\n```$/g, ""))).toEqual(DRAFT_EXAMPLE);
    expect(block).toContain('\n    { "q": "Which river flows through Paris?", "a": "The Seine",');
    expect(readPasted(block)).toEqual({ ok: true, draft: DRAFT_EXAMPLE });
  });

  it("property: any JSON laid out as a block reads back the same", () => {
    fc.assert(fc.property(fc.jsonValue(), (value) => {
      const inner = jsonBlock(value).replace(/^```json\n|\n```$/g, "");
      expect(JSON.parse(inner)).toEqual(JSON.parse(JSON.stringify(value)));
    }));
  });
});

describe("what a pasted text is", () => {
  it("the creator's own prompt is never an answer, though it carries the example", () => {
    for (const prompt of PROMPTS) {
      expect(isPromptText(prompt)).toBe(true);
      expect(answerKind(prompt)).toBe("prompt");
    }
  });

  it("a quiz, rounds, questions and a check are answers; a cut-off one is cut until its next part joins on", () => {
    expect(answerKind(`Here:\n\`\`\`json\n${JSON.stringify(DRAFT_EXAMPLE)}\n\`\`\``)).toBe("answer");
    expect(answerKind(JSON.stringify([{ name: "R", questions: [{ q: "?", a: "!" }] }]))).toBe("answer");
    expect(answerKind(JSON.stringify({ questions: [{ q: "Year?", number: 1989 }] }))).toBe("answer");
    expect(answerKind(JSON.stringify({ check: [] }))).toBe("answer");
    expect(answerKind("Sorry, I cannot help with that.")).toBe("other");
    expect(answerKind("")).toBe("other");
    const first = '{ "name": "Q", "rounds": [{ "name": "R", "questions": [{ "q": "Cut off he';
    expect(answerKind(first)).toBe("cut");
    expect(answerKind(`${first}\n\nre?", "a": "yes" }] }] }`)).toBe("answer");
    expect(answerKind('{ "check": [ { "round": 1, "question": 2, "problem": "Wro')).toBe("cut");
  });

  it("property: never throws, and is always one of the four", () => {
    fc.assert(fc.property(fc.oneof(fc.string(), fc.json(), fc.constantFrom(...PROMPTS)), (text) => {
      expect(["answer", "cut", "prompt", "other"]).toContain(answerKind(text));
    }));
  });
});
