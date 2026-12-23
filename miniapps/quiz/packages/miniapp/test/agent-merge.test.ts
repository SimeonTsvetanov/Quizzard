// What a person typed while a tool worked is carried over into the tool's quiz (agent/merge.ts): part by part, and
// refused where both changed the same part or the person moved things.
import { type Env, type Quiz, addQuestion, addRound, createQuiz, createRegistries, deleteQuestion, deleteRound, editQuestion, renameQuiz, renameRound, sequentialIds, touch } from "@simeonts/quizzard-quiz-core";
import { describe, expect, it } from "vitest";
import { carryOver } from "../src/agent/merge.ts";

const env = (): Env => ({ ids: sequentialIds("m"), registries: createRegistries() });

/** A quiz of two rounds with two questions each; the ids are in `ids`. */
function seed(): { readonly quiz: Quiz; readonly rounds: readonly string[]; readonly questions: readonly string[] } {
  const made = env();
  let quiz = createQuiz({ name: "Pub night", language: "en", now: "2026-12-23T10:00:00.000Z" }, made);
  for (const name of ["History", "Music"]) quiz = addRound(quiz, name, made);
  for (const round of quiz.rounds) for (let n = 0; n < 2; n += 1) quiz = addQuestion(quiz, round.id, {}, made);
  return { quiz, rounds: quiz.rounds.map((round) => round.id), questions: quiz.rounds.flatMap((round) => round.questions.map((question) => question.id)) };
}

const promptOf = (quiz: Quiz, id: string): string | undefined => quiz.rounds.flatMap((round) => round.questions).find((question) => question.id === id)?.prompt;

describe("carrying a person's change over a tool's", () => {
  it("is the tool's quiz when the person changed nothing", () => {
    const { quiz, questions } = seed();
    const next = editQuestion(quiz, questions[0] ?? "", { prompt: "From the tool" });
    expect(carryOver(quiz, quiz, next)).toBe(next);
    expect(carryOver(quiz, structuredClone(quiz), next)).toBe(next);
  });

  it("keeps the person's text in one question and the tool's in another, with the tool's time", () => {
    const { quiz, questions } = seed();
    const typed = editQuestion(quiz, questions[0] ?? "", { prompt: "Typed by the person" });
    const next = touch(editQuestion(quiz, questions[3] ?? "", { prompt: "From the tool" }), "2026-12-23T11:00:00.000Z");
    const merged = carryOver(quiz, typed, next);
    expect(merged && [promptOf(merged, questions[0] ?? ""), promptOf(merged, questions[3] ?? ""), merged.updatedAt]).toEqual(["Typed by the person", "From the tool", "2026-12-23T11:00:00.000Z"]);
  });

  it("keeps the person's text when the tool added a round, and when it moved their question to another round", () => {
    const { quiz, rounds, questions } = seed();
    const typed = editQuestion(quiz, questions[1] ?? "", { prompt: "Typed" });
    const added = carryOver(quiz, typed, addRound(quiz, "New round", env()));
    expect(added?.rounds.map((round) => round.name)).toEqual(["History", "Music", "New round"]);
    expect(added && promptOf(added, questions[1] ?? "")).toBe("Typed");
    const [first, second] = quiz.rounds;
    const moved = first && second ? { ...quiz, rounds: [{ ...first, questions: first.questions.slice(0, 1) }, { ...second, questions: [...second.questions, ...first.questions.slice(1)] }] } : quiz;
    const merged = carryOver(quiz, typed, moved);
    expect(merged?.rounds.find((round) => round.id === rounds[1])?.questions.map((question) => question.prompt)).toContain("Typed");
  });

  it("keeps a name the person typed: the quiz's, and a round's beside the tool's new rules for it", () => {
    const { quiz, rounds, questions } = seed();
    const named = carryOver(quiz, renameQuiz(quiz, "Quiz night"), editQuestion(quiz, questions[0] ?? "", { prompt: "Tool" }));
    expect(named?.name).toBe("Quiz night");
    const ruled = { ...quiz, rounds: quiz.rounds.map((round) => (round.id === rounds[0] ? { ...round, rules: "No phones." } : round)) };
    const merged = carryOver(quiz, renameRound(quiz, rounds[0] ?? "", "Ancient history"), ruled);
    expect(merged?.rounds[0]).toMatchObject({ name: "Ancient history", rules: "No phones." });
  });

  it("refuses when both changed the same question, the same name, or the tool removed what the person changed", () => {
    const { quiz, rounds, questions } = seed();
    const id = questions[0] ?? "";
    const typed = editQuestion(quiz, id, { prompt: "Typed" });
    expect(carryOver(quiz, typed, editQuestion(quiz, id, { prompt: "Tool" }))).toBeNull();
    expect(carryOver(quiz, typed, deleteQuestion(quiz, id))).toBeNull();
    expect(carryOver(quiz, typed, deleteRound(quiz, rounds[0] ?? ""))).toBeNull();
    expect(carryOver(quiz, renameQuiz(quiz, "Mine"), renameQuiz(quiz, "Theirs"))).toBeNull();
    expect(carryOver(quiz, renameRound(quiz, rounds[0] ?? "", "Mine"), renameRound(quiz, rounds[0] ?? "", "Theirs"))).toBeNull();
  });

  it("takes it as one change when both made the same one", () => {
    const { quiz, questions } = seed();
    const same = editQuestion(quiz, questions[0] ?? "", { prompt: "The same words" });
    expect(carryOver(quiz, same, structuredClone(same))?.rounds[0]?.questions[0]?.prompt).toBe("The same words");
  });

  it("takes the person's rounds when the tool changed none, and refuses when both changed what is where", () => {
    const { quiz, rounds, questions } = seed();
    const fewer = deleteQuestion(quiz, questions[0] ?? "");
    expect(carryOver(quiz, fewer, renameQuiz(quiz, "Tool's name"))).toMatchObject({ name: "Tool's name", rounds: fewer.rounds });
    expect(carryOver(quiz, fewer, renameRound(quiz, rounds[1] ?? "", "Tool"))).toBeNull();
  });
});
