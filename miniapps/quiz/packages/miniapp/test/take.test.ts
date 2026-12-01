// Taking a whole quiz from an assistant (screens/ai/take.ts, TIEBREAK-PLAN §3.4): the tiebreak questions the
// instructions asked for are counted only when they were asked, "as it is" tops them up to five empty ones,
// and the tiebreak is named in the quiz's language.
import { describe, expect, it } from "vitest";
import { type Env, type Quiz, ROUND_NAME_MAX, type Round, TIEBREAK_AI, addRound, addTiebreak, createQuiz, createRegistries, editQuestion, numberValue, sequentialIds, tiebreakOf } from "@simeonts/quizzard-quiz-core";
import { askedFrom, tiebreakShortfall, withTiebreakName, withTiebreakTopUp } from "../src/screens/ai/take.ts";
import type { Asked } from "../src/storage/ai-prefs.ts";

const env = (): Env => ({ ids: sequentialIds("t"), registries: createRegistries() });
const ASKED: Asked = { language: "en", pictures: false, rounds: 2, perRound: 5, tiebreak: true };

/** A quiz with one round and, when `count` is given, a tiebreak of that many questions with a text and a number. */
function quizWith(count: number | undefined, made: Env = env()): Quiz {
  const quiz = addRound(createQuiz({ name: "Q", language: "en", now: "2026-12-01T00:00:00.000Z" }, made), "Round 1", made);
  if (count === undefined) return quiz;
  let withTiebreak = addTiebreak(quiz, "Tiebreak", made);
  const round = tiebreakOf(withTiebreak, made.registries.rounds);
  if (!round) throw new Error("no tiebreak");
  withTiebreak = { ...withTiebreak, rounds: withTiebreak.rounds.map((one) => (one.id === round.id ? { ...one, questions: [] } : one)) };
  for (let index = 0; index < count; index += 1) {
    const question = { id: `q${String(index)}`, kind: "text", prompt: `How many? ${String(index)}`, answer: { type: "number", value: index } };
    withTiebreak = { ...withTiebreak, rounds: withTiebreak.rounds.map((one) => (one.id === round.id ? { ...one, questions: [...one.questions, question] } : one)) };
  }
  return withTiebreak;
}

const tiebreak = (quiz: Quiz): Round | undefined => tiebreakOf(quiz, createRegistries().rounds);

describe("the tiebreak questions a whole quiz's instructions ask for", () => {
  it("asks for them only in a whole quiz's instructions", () => {
    const wishes = { language: "bg" as const, pictures: true, rounds: 3, perRound: 6 };
    expect(askedFrom(wishes, true)).toEqual({ ...wishes, tiebreak: true });
    expect(askedFrom(wishes)).toEqual(wishes);
  });

  it("counts them only when the instructions asked for them", () => {
    const registries = createRegistries();
    expect(tiebreakShortfall(undefined, quizWith(undefined), registries)).toBeUndefined();
    expect(tiebreakShortfall(askedFrom(ASKED), quizWith(2), registries)).toBeUndefined();
  });

  it("fewer than five that can be played is a problem for the assistant; five or six are not", () => {
    const registries = createRegistries();
    expect(tiebreakShortfall(ASKED, quizWith(undefined), registries)).toEqual({ level: "error", path: "tiebreak", code: "tiebreak-missing", values: { expected: 5, found: 0 } });
    expect(tiebreakShortfall(ASKED, quizWith(3), registries)?.values).toEqual({ expected: 5, found: 3 });
    expect(tiebreakShortfall(ASKED, quizWith(5), registries)).toBeUndefined();
    expect(tiebreakShortfall(ASKED, quizWith(6), registries)).toBeUndefined();
    // An unfinished question is not one that can be played.
    const five = quizWith(5);
    const first = tiebreak(five)?.questions[0];
    const unfinished = first ? editQuestion(five, first.id, { prompt: "" }) : five;
    expect(tiebreakShortfall(ASKED, unfinished, registries)?.values).toEqual({ expected: 5, found: 4 });
  });

  it("as it is: tops the tiebreak up to five with empty Number questions, made when none came", () => {
    const three = withTiebreakTopUp(quizWith(3), "Tiebreak", env());
    const questions = tiebreak(three)?.questions ?? [];
    expect(questions).toHaveLength(TIEBREAK_AI);
    expect(questions.slice(3).map((question) => [question.prompt, question.answer.type, numberValue(question.answer)])).toEqual([["", "number", null], ["", "number", null]]);
    const none = withTiebreakTopUp(quizWith(undefined), "Дузпи", env());
    expect(tiebreak(none)?.name).toBe("Дузпи");
    expect(tiebreak(none)?.questions.map((question) => question.answer.type)).toEqual(Array(TIEBREAK_AI).fill("number"));
    expect(none.rounds.at(-1)).toBe(tiebreak(none));
    const six = quizWith(6);
    expect(withTiebreakTopUp(six, "Tiebreak", env())).toBe(six);
  });

  it("names the tiebreak in the quiz's language and leaves the other rounds alone", () => {
    const quiz = quizWith(5);
    const rounds = withTiebreakName(quiz.rounds, "Дузпи", createRegistries());
    expect(rounds.map((round) => round.name)).toEqual(["Round 1", "Дузпи"]);
    expect(rounds[0]).toBe(quiz.rounds[0]);
    expect(withTiebreakName(quiz.rounds, "x".repeat(200), createRegistries()).at(-1)?.name.length).toBe(ROUND_NAME_MAX);
  });
});
