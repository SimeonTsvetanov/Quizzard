// A question as a phone sees it (ARCHITECTURE §4, SPEC O3, O4): examples per answer type, and the no-right-answer
// properties — over generated questions with every secret a quiz can hold, and over the core's saved quiz fixtures.
import { type Question, acceptedItems, answersAsked } from "@simeonts/quizzard-quiz-core/play";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { open } from "../../core/src/index.ts";
import night from "../../core/test/fixtures/quiz-file/v1/fixture-night.json" with { type: "json" };
import sample from "../../core/test/fixtures/v1/sample.quiz.json" with { type: "json" };
import special from "../../core/test/fixtures/v1/special-rounds.quiz.json" with { type: "json" };
import tiebreak from "../../core/test/fixtures/v1/tiebreak.quiz.json" with { type: "json" };
import { type NumberedQuestion, type PhoneQuestion, QUESTION_TEXT_MAX, phoneQuestion, readHostUp } from "../src/index.ts";
import { SECRET_LETTER, anyQuizQuestion, hasSeveral, withAnySecrets, withOtherSecrets } from "./questions.ts";

const placed = (question: Question, no = 3, of = 40): NumberedQuestion => ({ question, no, of });
const question = (answer: Question["answer"], extra: Partial<Question> = {}): Question => ({ id: "q1", kind: "picture", prompt: "Which?", answer, ...extra });
const QUESTION_KEYS: ReadonlySet<string> = new Set(["id", "no", "of", "text", "type", "options", "several", "asks", "unit"]);

/** Every key of a phone question and of its options: nothing but the allowlist. */
function keysOf(phone: PhoneQuestion): string[] {
  return [...Object.keys(phone), ...(phone.options ?? []).flatMap((option) => Object.keys(option).map((key) => `option.${key}`))];
}

/** Expects a phone question to read back as itself inside the host's `show` frame. */
function expectReadsBack(phone: PhoneQuestion): void {
  const message = { t: "show" as const, n: 1, show: { at: "question" as const, q: phone, clock: null } };
  expect(readHostUp(JSON.parse(JSON.stringify(message)))).toEqual(message);
}

describe("phoneQuestion: what each answer type shows", () => {
  const secrets = { note: "host only", explanation: "because", media: { id: "m1" }, answerMedia: { id: "m2" }, points: { value: 2, note: "2 for both" } };

  it("choice: number, text, type and the options' ids and texts — never which is right", () => {
    const options = [{ id: "a", text: "Sofia" }, { id: "b", text: "Plovdiv" }];
    expect(phoneQuestion(placed(question({ type: "choice", options, correct: ["a"] }, secrets)), 1)).toEqual({ id: "q1", no: 3, of: 40, text: "Which?", type: "choice", options });
  });

  it("choice with several right options: `several`, and still never which; none right or one is no `several`", () => {
    const options = [{ id: "a", text: "Sofia" }, { id: "b", text: "Plovdiv" }, { id: "c", text: "Varna" }];
    const several = phoneQuestion(placed(question({ type: "choice", options, correct: ["a", "c"] }, secrets)), 1);
    expect(several).toEqual({ id: "q1", no: 3, of: 40, text: "Which?", type: "choice", options, several: true });
    expect(phoneQuestion(placed(question({ type: "choice", options, correct: ["b", "c", "a"] })), 1)).toEqual(several);
    for (const correct of [[], ["b"]]) expect(phoneQuestion(placed(question({ type: "choice", options, correct })), 1)).not.toHaveProperty("several");
  });

  it("trueFalse, open and digit: the question alone", () => {
    for (const answer of [{ type: "trueFalse", correct: true }, { type: "open", text: "Sofia" }, { type: "digit", digit: 7 }]) {
      expect(phoneQuestion(placed(question(answer, secrets)), 1)).toEqual({ id: "q1", no: 3, of: 40, text: "Which?", type: answer.type });
    }
  });

  it("number: the unit, trimmed, never the value; no unit when it is blank", () => {
    expect(phoneQuestion(placed(question({ type: "number", value: 8849, unit: " m " })), 1)).toMatchObject({ type: "number", unit: "m" });
    expect(phoneQuestion(placed(question({ type: "number", value: 8849, unit: "  " })), 1)).not.toHaveProperty("unit");
    expect(JSON.stringify(phoneQuestion(placed(question({ type: "number", value: 8849 })), 1))).not.toContain("8849");
  });

  it("list: the answers asked for, never the accepted ones; a list that asks for none is not answered on a phone", () => {
    const list = question({ type: "list", items: ["Germany", "Austria"] });
    expect(phoneQuestion(placed(list), 4)).toEqual({ id: "q1", no: 3, of: 40, text: "Which?", type: "list", asks: 4 });
    expect(phoneQuestion(placed(list), 0)).toBeNull();
    expect(phoneQuestion(placed(list), 61)).toBeNull();
  });

  it("is null for a question without a pad, or one the protocol cannot carry", () => {
    expect(phoneQuestion(placed(question({ type: "none" })), 1)).toBeNull();
    expect(phoneQuestion(placed(question({ type: "song" })), 1)).toBeNull();
    expect(phoneQuestion(placed(question({ type: "choice", options: "?", correct: [] })), 1)).toBeNull();
    const nine = Array.from({ length: 9 }, (_, index) => ({ id: `o${String(index)}`, text: "x" }));
    expect(phoneQuestion(placed(question({ type: "choice", options: nine, correct: [] })), 1)).toBeNull();
    expect(phoneQuestion(placed(question({ type: "choice", options: [{ id: "o".repeat(129), text: "x" }, { id: "b", text: "y" }], correct: [] })), 1)).toBeNull();
    expect(phoneQuestion(placed(question({ type: "open", text: "x" }, { id: "" })), 1)).toBeNull();
    expect(phoneQuestion(placed(question({ type: "open", text: "x" }), 5, 4), 1)).toBeNull();
    expect(phoneQuestion(placed(question({ type: "open", text: "x" }), 0, 4), 1)).toBeNull();
    expect(phoneQuestion(placed(question({ type: "open", text: "x" }), 1, 10_000), 1)).toBeNull();
  });

  it("cuts the text to the protocol's limit", () => {
    const long = question({ type: "open", text: "x" }, { prompt: "é".repeat(QUESTION_TEXT_MAX + 5) });
    expect(phoneQuestion(placed(long), 1)?.text).toBe("é".repeat(QUESTION_TEXT_MAX));
  });
});

describe("phoneQuestion: no right answer reaches a phone (SPEC O4)", () => {
  it("what a phone sees does not change when every secret of the question changes", () => {
    // Property: the right answer, notes, media, points and data never decide anything a phone gets.
    fc.assert(
      fc.property(
        anyQuizQuestion.chain((one) => fc.tuple(fc.constant(one), withOtherSecrets(one))),
        fc.integer({ min: 1, max: 60 }),
        ([one, other], asks) => {
          expect(phoneQuestion(placed(other), asks)).toEqual(phoneQuestion(placed(one), asks));
        },
      ),
      { numRuns: 300 },
    );
  });

  it("`several` is the only bit of the right answer a phone gets: drawing every secret again changes nothing else", () => {
    // Property: with the right options drawn again in any number, the phone's question differs at most in `several`, which
    // says exactly whether more than one option is right (decision 2026-12-15).
    const withoutSeveral = (phone: PhoneQuestion | null): object | null => (phone === null ? null : Object.fromEntries(Object.entries(phone).filter(([key]) => key !== "several")));
    fc.assert(
      fc.property(
        anyQuizQuestion.chain((one) => fc.tuple(fc.constant(one), withAnySecrets(one))),
        fc.integer({ min: 1, max: 60 }),
        ([one, other], asks) => {
          const [mine, theirs] = [phoneQuestion(placed(one), asks), phoneQuestion(placed(other), asks)];
          expect(withoutSeveral(theirs)).toEqual(withoutSeveral(mine));
          if (theirs !== null) expect(theirs.several === true).toBe(hasSeveral(other));
        },
      ),
      { numRuns: 300 },
    );
  });

  it("holds none of the question's secrets, only allowed keys, and reads back through the host's frame", () => {
    // Property: secrets are written in Greek letters and numbers of six digits or more; neither appears.
    fc.assert(
      fc.property(anyQuizQuestion, fc.integer({ min: 1, max: 60 }), (quizQuestion, asks) => {
        const phone = phoneQuestion(placed(quizQuestion), asks);
        if (phone === null) return;
        const json = JSON.stringify(phone);
        expect(json).not.toMatch(SECRET_LETTER);
        expect(json).not.toMatch(/[0-9]{6}/);
        expect(keysOf(phone).filter((key) => !QUESTION_KEYS.has(key) && key !== "option.id" && key !== "option.text")).toEqual([]);
        expectReadsBack(phone);
      }),
      { numRuns: 300 },
    );
  });

  it("every question of the core's saved quizzes: no accepted text, item, note or explanation that the phone does not show anyway", () => {
    let checked = 0;
    for (const raw of [sample, special, tiebreak, night]) {
      const opened = open(raw);
      if (!opened.ok) throw new Error("a fixture did not open");
      const rounds = opened.file.quiz.rounds;
      const of = rounds.reduce((sum, round) => sum + round.questions.length, 0);
      let no = 0;
      for (const round of rounds) {
        round.questions.forEach((quizQuestion, index) => {
          no += 1;
          const phone = phoneQuestion({ question: quizQuestion, no, of }, answersAsked(round, index));
          if (phone === null) return;
          const json = JSON.stringify(phone);
          const shown = [phone.text, ...(phone.options ?? []).map((option) => option.text)].join("\n");
          const { answer } = quizQuestion;
          const secrets = [answer["text"], ...acceptedItems(answer), quizQuestion.note, quizQuestion.explanation];
          for (const secret of secrets) {
            if (typeof secret === "string" && secret.trim().length > 2 && !shown.includes(secret)) expect(json).not.toContain(JSON.stringify(secret).slice(1, -1));
          }
          expect(json).not.toContain("correct");
          expectReadsBack(phone);
          checked += 1;
        });
      }
    }
    expect(checked).toBeGreaterThan(10);
  });
});
