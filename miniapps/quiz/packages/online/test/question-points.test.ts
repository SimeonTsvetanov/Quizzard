// One question's points for the phone (online ARCHITECTURE §3, written before `questionPoints`): do a round's points
// add up question by question in every round kind? They do in a standard round and a Golden pyramid, so the phone is
// told each question's share; they do not in a Safe (its bonus comes only with every digit right), so there it is
// `null` — "shown with the round". Laugh and Task have no points from answers at all.
import { type Round, soloRoundPoints } from "@simeonts/quizzard-quiz-core/play";
import { type Solo, answersOf, cleanGiven } from "@simeonts/quizzard-quiz-player/kit";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Online, questionPoints } from "../src/host/index.ts";
import { type Play, type RoundKindId, anyPlay, anyQuizFile, gameOf, quizFile, quizOf } from "./quiz.ts";

/** The sheet a team's play leaves: answers cleaned as the game keeps them, every mark the host could give. */
function sheetOf(play: Play, file: ReturnType<typeof quizFile>): Solo {
  const quiz = quizOf(file);
  const answers = Object.fromEntries([...quiz.questions.values()].flatMap((placed) => {
    const given = cleanGiven(placed.question, play.given[placed.question.id], answersOf(placed, quiz));
    return given ? [[placed.question.id, given] as const] : [];
  }));
  return { answers, marks: play.marks, itemMarks: play.items };
}

/** A game of one team `t1` played online with this sheet. */
function onlineWith(file: ReturnType<typeof quizFile>, sheet: Solo): Parameters<typeof questionPoints>[0] {
  const online: Online = { v: 1, pin: "123456", joinUrl: "https://example.test/join#123456", lang: "en", link: "on", phase: "play", lobby: [], seats: { t1: 1 }, sheets: { t1: sheet } };
  return { ...gameOf(file), online };
}

const roundPoints = (round: Round, sheet: Solo, file: ReturnType<typeof quizFile>): number | undefined => soloRoundPoints(round, sheet.answers, sheet.marks, quizOf(file).rules, sheet.itemMarks);

describe.each<RoundKindId>(["standard", "pyramid"])("a %s round", (kind) => {
  it("adds up: the questions' points sum to the round's", () => {
    const anyCase = anyQuizFile([kind]).chain((file) => anyPlay(file).map((play) => ({ file, play })));
    fc.assert(fc.property(anyCase, ({ file, play }) => {
      const sheet = sheetOf(play, file);
      const state = onlineWith(file, sheet);
      const quiz = quizOf(file);
      for (const round of file.quiz.rounds) {
        const each = round.questions.map((question) => questionPoints(state, quiz, "t1", question.id));
        expect(each.every((points) => typeof points === "number")).toBe(true);
        expect(each.reduce<number>((sum, points) => sum + (points ?? 0), 0)).toBe(roundPoints(round, sheet, file));
      }
    }), { numRuns: 300 });
  });
});

describe("a Safe", () => {
  it("does not add up when every digit is right (the bonus is the round's): its questions have no points of their own", () => {
    const digits = [1, 2, 3];
    const round: Round = { id: "r1", kind: "safe", name: "Safe", defaults: { seconds: 10, points: { value: 1 }, questionKind: "text", answerType: "digit" }, data: { bonus: 3 }, questions: digits.map((digit, index) => ({ id: `d${String(index)}`, kind: "text", prompt: "?", answer: { type: "digit", digit } })) };
    const file = quizFile([round]);
    const sheet: Solo = { answers: Object.fromEntries(digits.map((digit, index) => [`d${String(index)}`, { type: "digit", digit }])), marks: {} };
    const alone = round.questions.map((question) => soloRoundPoints(round, { [question.id]: sheet.answers[question.id] ?? { type: "digit", digit: 0 } }, {}, quizOf(file).rules) ?? 0);
    expect(alone.reduce((sum, points) => sum + points, 0)).toBe(3);
    expect(roundPoints(round, sheet, file)).toBe(6);
    const state = onlineWith(file, sheet);
    expect(round.questions.map((question) => questionPoints(state, quizOf(file), "t1", question.id))).toEqual([null, null, null]);
  });

  it("is null for every generated Safe", () => {
    fc.assert(fc.property(anyQuizFile(["safe"]).chain((file) => anyPlay(file).map((play) => ({ file, play }))), ({ file, play }) => {
      const state = onlineWith(file, sheetOf(play, file));
      for (const question of file.quiz.rounds[0]?.questions ?? []) expect(questionPoints(state, quizOf(file), "t1", question.id)).toBeNull();
    }), { numRuns: 50 });
  });
});

describe.each<RoundKindId>(["laugh", "task"])("a %s round", (kind) => {
  it("has no points from answers: null, as the round's are typed", () => {
    fc.assert(fc.property(anyQuizFile([kind]).chain((file) => anyPlay(file).map((play) => ({ file, play }))), ({ file, play }) => {
      const sheet = sheetOf(play, file);
      const round = file.quiz.rounds[0];
      expect(round && roundPoints(round, sheet, file)).toBeUndefined();
      for (const question of round?.questions ?? []) expect(questionPoints(onlineWith(file, sheet), quizOf(file), "t1", question.id)).toBeNull();
    }), { numRuns: 20 });
  });
});

describe("questionPoints elsewhere", () => {
  const file = quizFile([{ id: "r1", kind: "standard", name: "r1", defaults: { seconds: 10, points: { value: 2 }, questionKind: "text", answerType: "open" }, questions: [{ id: "q1", kind: "text", prompt: "?", answer: { type: "trueFalse", correct: true } }] }]);
  const quiz = quizOf(file);
  const sheet: Solo = { answers: { q1: { type: "trueFalse", value: true } }, marks: {} };

  it("gives the question's own points for a right tapped answer", () => {
    expect(questionPoints(onlineWith(file, sheet), quiz, "t1", "q1")).toBe(2);
  });

  it("is null for a round the team keeps by hand, an unknown question or team, and a game not online", () => {
    expect(questionPoints(onlineWith(file, { ...sheet, byHand: ["r1"] }), quiz, "t1", "q1")).toBeNull();
    expect(questionPoints(onlineWith(file, sheet), quiz, "t1", "nope")).toBeNull();
    expect(questionPoints(onlineWith(file, sheet), quiz, "t9", "q1")).toBeNull();
    expect(questionPoints(gameOf(file), quiz, "t1", "q1")).toBeNull();
  });
});
