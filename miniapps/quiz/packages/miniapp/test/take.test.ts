// Taking an assistant's answer (screens/ai/take.ts, TIEBREAK-PLAN §3.4, DECISIONS 2026-12-02): the tiebreak
// questions the instructions asked for — a whole quiz's 5, the ones new rounds or the tiebreak job asked for —
// are counted only when they were asked, "as it is" tops them up to five empty ones, the tiebreak is named in
// the quiz's language, and Undo puts it back as it was.
import { describe, expect, it } from "vitest";
import { type Env, type Question, type Quiz, ROUND_NAME_MAX, type Round, TIEBREAK_AI, addRound, addTiebreak, createQuiz, createRegistries, editQuestion, numberValue, sequentialIds, tiebreakOf } from "@simeonts/quizzard-quiz-core";
import { askedFrom, newTiebreakShortfall, tiebreakShortfall, withNewTiebreak, withTiebreakBack, withTiebreakName, withTiebreakTopUp } from "../src/screens/ai/take.ts";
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

describe("the tiebreak questions new rounds or the tiebreak job bring", () => {
  const added = (count: number): Question[] => Array.from({ length: count }, (_unused, index) => ({ id: `n${String(index)}`, kind: "text", prompt: `New ${String(index)}?`, answer: { type: "number", value: index } }));

  it("too few is a problem only when they were asked; one that cannot be played does not count", () => {
    expect(newTiebreakShortfall(ASKED, 5, added(2))).toEqual({ level: "error", path: "tiebreak", code: "tiebreak-few", values: { expected: 5, found: 2 } });
    expect(newTiebreakShortfall(ASKED, 2, added(2))).toBeUndefined();
    expect(newTiebreakShortfall(ASKED, 0, [])).toBeUndefined();
    expect(newTiebreakShortfall(askedFrom(ASKED), 5, [])).toBeUndefined();
    expect(newTiebreakShortfall(undefined, 5, [])).toBeUndefined();
    const unfinished = added(3).map((question, index) => (index === 0 ? { ...question, prompt: "" } : question));
    expect(newTiebreakShortfall(ASKED, 3, unfinished)?.values).toEqual({ expected: 3, found: 2 });
  });

  it("they fill the empty questions of the tiebreak a quiz took \"as it is\"; taken short as it is, empty ones make five", () => {
    const empty = withTiebreakTopUp(quizWith(undefined), "Дузпи", env());
    const filled = withNewTiebreak(empty, added(5), "Дузпи", false, env());
    expect(tiebreak(filled)?.questions.map((question) => question.prompt)).toEqual(["New 0?", "New 1?", "New 2?", "New 3?", "New 4?"]);
    const short = withNewTiebreak(quizWith(undefined), added(1), "Дузпи", true, env());
    expect(tiebreak(short)?.questions.map((question) => [question.prompt, numberValue(question.answer)])).toEqual([["New 0?", 0], ["", null], ["", null], ["", null], ["", null]]);
    expect(withNewTiebreak(quizWith(undefined), [], "Дузпи", false, env()).rounds).toHaveLength(1);
  });

  it("Undo puts the tiebreak back as it was, or takes away the one the job made", () => {
    const registries = createRegistries();
    const before = quizWith(2);
    const after = withNewTiebreak(before, added(3), "Tiebreak", false, env());
    expect(tiebreak(withTiebreakBack(after, tiebreak(before), registries))).toEqual(tiebreak(before));
    const none = quizWith(undefined);
    expect(tiebreak(withTiebreakBack(withNewTiebreak(none, added(5), "Дузпи", false, env()), undefined, registries))).toBeUndefined();
    // Removed meanwhile: Undo brings the old one back, last.
    const removed = { ...after, rounds: after.rounds.filter((round) => round.kind !== "tiebreak") };
    expect(withTiebreakBack(removed, tiebreak(before), registries).rounds.at(-1)).toEqual(tiebreak(before));
  });
});
