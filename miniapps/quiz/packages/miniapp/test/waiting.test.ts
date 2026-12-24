// "Does this quiz wait for a file?" (screens/waiting.ts): the small test the quiz screen and the editor carry themselves.
// It must say the same as the core's own list (`wantedFiles`), which only the lazy parts load.
import { addQuestion, addRound, createQuiz, createRegistries, sequentialIds, type Quiz } from "@simeonts/quizzard-quiz-core";
import { wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { waitedFor, waitsForFiles } from "../src/screens/waiting.ts";

const registries = createRegistries();
const wanted = fc.record({ type: fc.constantFrom("audio" as const, "video" as const), what: fc.constant("A clip") });

/** A quiz of one round whose questions have the given kind and wanted files, as a file from anywhere may have them. */
function quizOf(fields: readonly object[]): Quiz {
  const env = { ids: sequentialIds("w"), registries };
  const quiz = addRound(createQuiz({ name: "Q", language: "en", now: "2026-12-24T09:00:00.000Z" }, env), "R", env);
  const round = quiz.rounds[0];
  if (!round) return quiz;
  const [question] = addQuestion(quiz, round.id, {}, env).rounds[0]?.questions ?? [];
  if (!question) return quiz;
  return { ...quiz, rounds: [{ ...round, questions: fields.map((more, index) => ({ ...question, ...more, id: `q${String(index)}` })) }] };
}

describe("a quiz that waits for files", () => {
  it("is told from one that does not exactly as the core's list tells it", () => {
    const question = fc.record({ kind: fc.constantFrom("text", "picture", "audio", "video", "from-later"), wanted, answerWanted: wanted }, { requiredKeys: ["kind"] });
    fc.assert(fc.property(fc.array(question, { maxLength: 4 }), (fields) => {
      const quiz = quizOf(fields);
      const slots = wantedFiles(quiz, registries);
      expect(waitsForFiles(quiz, registries)).toBe(slots.length > 0);
      const found = (quiz.rounds[0]?.questions ?? []).flatMap((one) => [waitedFor(one, "question", registries), waitedFor(one, "answer", registries)]).filter((file) => file !== undefined);
      expect(found).toEqual(slots.map((slot) => slot.wanted));
    }));
  });

  it("a type a newer version added is no wait, at either place, whatever the kind — as the core's list has it", () => {
    const later = fc.record({ type: fc.constantFrom("audio", "video", "image", "hologram", ""), what: fc.constant("A clip") });
    const question = fc.record({ kind: fc.constantFrom("text", "picture", "audio", "video", "from-later"), wanted: later, answerWanted: later }, { requiredKeys: ["kind"] });
    fc.assert(fc.property(fc.array(question, { maxLength: 4 }), (fields) => {
      const quiz = quizOf(fields);
      const slots = wantedFiles(quiz, registries);
      expect(waitsForFiles(quiz, registries)).toBe(slots.length > 0);
      const found = (quiz.rounds[0]?.questions ?? []).flatMap((one) => [waitedFor(one, "question", registries), waitedFor(one, "answer", registries)]).filter((file) => file !== undefined);
      expect(found).toEqual(slots.map((slot) => slot.wanted));
      for (const file of found) expect(["audio", "video"]).toContain(file.type);
    }));
    expect(waitsForFiles(quizOf([{ kind: "picture", wanted: { type: "image", what: "A flag" }, answerWanted: { type: "hologram", what: "A ghost" } }]), registries)).toBe(false);
  });

  it("a field left behind by an older version, for a type the kind no longer plays, is no wait", () => {
    expect(waitsForFiles(quizOf([{ kind: "text", wanted: { type: "audio", what: "A clip" } }]), registries)).toBe(false);
    expect(waitsForFiles(quizOf([{ kind: "audio", wanted: { type: "audio", what: "A clip" } }]), registries)).toBe(true);
  });
});
