import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as core from "../src/index.ts";
import { NOW, sampleQuiz, testEnv } from "./helpers.ts";

const input = { name: "New quiz", roundName: "Round 1", language: "en", now: NOW };

describe("startQuiz", () => {
  it("makes a quiz with one empty standard round, and says where it is", () => {
    const env = testEnv();
    const started = core.startQuiz(input, env);
    if (!started) throw new Error("no quiz");
    const { quiz, roundId } = started;
    expect(quiz).toMatchObject({ id: "x1", name: "New quiz", createdAt: NOW, updatedAt: NOW, language: "en", settings: { teams: 4 } });
    expect(quiz.rounds).toHaveLength(1);
    const [round] = quiz.rounds;
    expect(round).toMatchObject({ id: roundId, kind: "standard", name: "Round 1", questions: [] });
    expect(core.isQuizFile(core.toFile(quiz), env.registries)).toBe(true);
  });

  it("keeps the language it is given (a German quiz from an English app)", () => {
    expect(core.startQuiz({ ...input, language: "de" }, testEnv())?.quiz.language).toBe("de");
  });

  it("the started quiz is not playable until a question of its round has a text and an answer", () => {
    const env = testEnv();
    const started = core.startQuiz(input, env);
    if (!started) throw new Error("no quiz");
    expect(core.canPlay(started.quiz, env.registries)).toBe(false);
    expect(core.unfinishedQuestions(started.quiz, env.registries)).toHaveLength(0);
    const added = core.addQuestion(started.quiz, started.roundId, {}, env);
    const questionId = added.rounds[0]?.questions[0]?.id ?? "";
    expect(core.canPlay(added, env.registries)).toBe(false);
    const answered = core.editQuestion(added, questionId, { prompt: "Which river flows through Paris?", answer: { type: "open", text: "The Seine" } });
    expect(core.canPlay(answered, env.registries)).toBe(true);
  });

  it("cuts a long name like createQuiz and addRound do", () => {
    const started = core.startQuiz({ ...input, name: "N".repeat(500), roundName: "R".repeat(500) }, testEnv());
    expect(started?.quiz.name).toHaveLength(core.QUIZ_NAME_MAX);
    expect(started?.quiz.rounds[0]?.name).toHaveLength(core.ROUND_NAME_MAX);
  });

  it("is undefined when the registries have no round kind", () => {
    const empty: core.Env = { ids: core.sequentialIds("e"), registries: { ...core.createRegistries(), rounds: core.createRegistry<core.RoundKind>() } };
    expect(core.startQuiz(input, empty)).toBeUndefined();
  });

  it("property: any names and language give a valid quiz with exactly one round and no question", () => {
    fc.assert(fc.property(fc.string(), fc.string(), fc.constantFrom("en", "bg", "de"), (name, roundName, language) => {
      const env = testEnv();
      const started = core.startQuiz({ name, roundName, language, now: NOW }, env);
      if (!started) return false;
      const { quiz } = started;
      return quiz.rounds.length === 1 && quiz.rounds[0]?.id === started.roundId && quiz.rounds[0].questions.length === 0 && quiz.language === language && !core.canPlay(quiz, env.registries) && core.isQuizFile(core.toFile(quiz), env.registries);
    }));
  });
});

describe("canPlay", () => {
  it("an empty quiz and a quiz of unfinished questions cannot be played; one finished question is enough", () => {
    const env = testEnv();
    expect(core.canPlay(core.createQuiz(input, env), env.registries)).toBe(false);
    const quiz = sampleQuiz([2, 1], env);
    expect(core.canPlay(quiz, env.registries)).toBe(false);
    const id = quiz.rounds[1]?.questions[0]?.id ?? "";
    expect(core.canPlay(core.editQuestion(quiz, id, { prompt: "Which river?", answer: { type: "open", text: "The Seine" } }), env.registries)).toBe(true);
  });

  it("a question of a kind this version does not know counts as something to play (it is kept, not finished here)", () => {
    const env = testEnv();
    const quiz = sampleQuiz([1], env);
    const strange = core.changeQuestion(quiz, quiz.rounds[0]?.questions[0]?.id ?? "", (question) => ({ ...question, kind: "hologram" }));
    expect(core.canPlay(strange, env.registries)).toBe(true);
  });
});
