import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as core from "../src/index.ts";
import { NOW, sampleQuiz, testEnv } from "./helpers.ts";

const input = { name: "New quiz", language: "en", now: NOW };

describe("setQuizLanguage", () => {
  it("changes the player's language and nothing else; the same quiz when it is already that one", () => {
    const env = testEnv();
    const quiz = core.addRound(core.createQuiz(input, env), "Round 1", env);
    const german = core.setQuizLanguage(quiz, "de");
    expect(german).toEqual({ ...quiz, language: "de" });
    expect(core.setQuizLanguage(german, "de")).toBe(german);
    expect(quiz.language).toBe("en");
  });

  it("property: any language is kept as given, the rounds untouched, and the file stays valid", () => {
    fc.assert(fc.property(fc.constantFrom("en", "bg", "de"), fc.constantFrom("en", "bg", "de"), (from, to) => {
      const env = testEnv();
      const quiz = core.createQuiz({ ...input, language: from }, env);
      const changed = core.setQuizLanguage(quiz, to);
      return changed.language === to && changed.rounds === quiz.rounds && changed.name === quiz.name && core.isQuizFile(core.toFile(changed), env.registries);
    }));
  });
});

describe("startQuiz", () => {
  it("makes a quiz with one empty standard round named by the caller, valid as a file and not playable yet", () => {
    const env = testEnv();
    const quiz = core.startQuiz({ ...input, roundName: "Round 1" }, env);
    expect(quiz).toMatchObject({ name: "New quiz", createdAt: NOW, updatedAt: NOW, language: "en", settings: { teams: 4 } });
    expect(quiz.rounds.map((round) => [round.kind, round.name, round.questions.length])).toEqual([["standard", "Round 1", 0]]);
    expect(core.isQuizFile(core.toFile(quiz), env.registries)).toBe(true);
    expect(core.canPlay(quiz, env.registries)).toBe(false);
  });

  it("cuts long names like createQuiz and addRound do", () => {
    const quiz = core.startQuiz({ ...input, name: "N".repeat(500), roundName: "R".repeat(500) }, testEnv());
    expect(quiz.name).toHaveLength(core.QUIZ_NAME_MAX);
    expect(quiz.rounds[0]?.name).toHaveLength(core.ROUND_NAME_MAX);
  });
});

describe("dropBlankRound", () => {
  const started = (env = testEnv()): { quiz: core.Quiz; blank: core.Round } => {
    const quiz = core.startQuiz({ ...input, roundName: "Round 1" }, env);
    const [blank] = quiz.rounds;
    if (!blank) throw new Error("no round");
    return { quiz, blank };
  };

  it("removes the round while it is as made — also when it was read back from storage as another object", () => {
    const { quiz, blank } = started();
    expect(core.dropBlankRound(quiz, blank).rounds).toEqual([]);
    const copy: core.Quiz = JSON.parse(JSON.stringify(quiz)) as core.Quiz; // because a stored quiz is read back as plain JSON
    expect(core.dropBlankRound(copy, blank).rounds).toEqual([]);
  });

  it("keeps a round that was changed (renamed, a question added) or is gone: the same quiz", () => {
    const env = testEnv();
    const { quiz, blank } = started(env);
    const renamed = core.renameRound(quiz, blank.id, "History");
    expect(core.dropBlankRound(renamed, blank)).toBe(renamed);
    const asked = core.addQuestion(quiz, blank.id, {}, env);
    expect(core.dropBlankRound(asked, blank)).toBe(asked);
    const without = core.deleteRound(quiz, blank.id);
    expect(core.dropBlankRound(without, blank)).toBe(without);
  });

  it("property: after any rounds added behind it, only the blank one goes and the others keep their order", () => {
    fc.assert(fc.property(fc.array(fc.string(), { maxLength: 5 }), (names) => {
      const env = testEnv();
      const { quiz, blank } = started(env);
      const full = names.reduce((next, name) => core.addRound(next, name, env), quiz);
      const dropped = core.dropBlankRound(full, blank);
      return dropped.rounds.length === full.rounds.length - 1 && dropped.rounds.every((round, index) => round === full.rounds[index + 1]);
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
