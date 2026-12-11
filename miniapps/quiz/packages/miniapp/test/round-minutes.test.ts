// Which rounds read and step their time in minutes (round-kinds-ui.ts `timesInMinutes`): a round that is one screen with
// one long timer — "Make the quizmaster laugh" and a Free game — never a round of many questions (audit 2026-12-11, A-10).
import { addRound, addRoundOfKind, addTiebreak, createQuiz, createRegistries, sequentialIds, type Env, type Quiz } from "@simeonts/quizzard-quiz-core";
import { describe, expect, it } from "vitest";
import { timesInMinutes } from "../src/round-kinds-ui.ts";

const env = (): Env => ({ ids: sequentialIds("m"), registries: createRegistries() });

/** A quiz with one round of each kind, the tiebreak last. */
function everyKind(e: Env): Quiz {
  let quiz = addRound(createQuiz({ name: "Kinds", language: "en", now: "2026-12-11T10:00:00.000Z" }, e), "Standard", e);
  for (const kind of ["pyramid", "safe", "laugh", "task"]) quiz = addRoundOfKind(quiz, { kind, name: kind }, e);
  return addTiebreak(quiz, "Tiebreak", e);
}

describe("a round's time in minutes", () => {
  it("is for the one-screen rounds only", () => {
    const e = env();
    const quiz = everyKind(e);
    expect(quiz.rounds.map((round) => `${round.kind}:${String(timesInMinutes(round, e.registries))}`))
      .toEqual(["standard:false", "pyramid:false", "safe:false", "laugh:true", "task:true", "tiebreak:false"]);
  });

  it("is not for a round of an unknown kind, which is shown as a standard one", () => {
    const e = env();
    const [round] = everyKind(e).rounds;
    if (!round) throw new Error("no round");
    expect(timesInMinutes({ ...round, kind: "made-up" }, e.registries)).toBe(false);
  });
});
