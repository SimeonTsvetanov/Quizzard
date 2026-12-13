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
