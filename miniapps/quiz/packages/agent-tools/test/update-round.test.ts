import { describe, expect, it } from "vitest";
import { fakeWorkspace } from "../src/fake.ts";
import { call, dataOf, exampleQuiz, exampleWorkspace, refusalOf } from "./helpers.ts";

describe("update_round", () => {
  it("changes a standard round's name, rules, time, points and how it is played", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const roundId = round("standard").id;
    const result = await call(workspace, "update_round", { quizId, roundId, name: " Geography ", rules: "No phones.", seconds: 45, points: 2, pointsNote: "half for close", answersTogether: true, manualAdvance: true });
    expect(result.text).toBe("The round was changed.");
    expect(dataOf(result)).toEqual({ roundId });
    expect(round("standard")).toMatchObject({ name: "Geography", rules: "No phones.", defaults: { seconds: 45, points: { value: 2, note: "half for close" } }, answersTogether: true, manualAdvance: true });
    await call(workspace, "update_round", { quizId, roundId, rules: "", answersTogether: false, manualAdvance: false, pointsNote: "" });
    const after = round("standard");
    for (const field of ["rules", "answersTogether", "manualAdvance"]) expect(after).not.toHaveProperty(field);
    expect(after.defaults.points).toEqual({ value: 2 });
  });

  it("takes every question back to the round's time and points", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    expect(round("standard").questions[4]).toMatchObject({ seconds: 45, points: { value: 2 } });
    expect((await call(workspace, "update_round", { quizId, roundId: round("standard").id, resetQuestions: true })).ok).toBe(true);
    expect(round("standard").questions[4]).not.toHaveProperty("seconds");
    expect(round("standard").questions[4]).not.toHaveProperty("points");
    expect((await call(workspace, "update_round", { quizId, roundId: round("standard").id, resetQuestions: true })).text).toBe("Nothing to change: the round already has these values.");
  });

  it("cuts long texts and brings numbers into range, and says each", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const result = await call(workspace, "update_round", { quizId, roundId: round("standard").id, name: "n".repeat(61), rules: "r".repeat(601), seconds: 1000, points: 101 });
    expect(round("standard")).toMatchObject({ defaults: { seconds: 600, points: { value: 100 } } });
    expect(round("standard").name.length).toBeLessThanOrEqual(60);
    expect(result.text).toContain("The text was longer than 60 characters and was cut. Shorten it. (name)");
    expect(result.text).toContain("The text was longer than 600 characters and was cut. Shorten it. (rules)");
    expect(result.text).toContain("1000 is not allowed here (whole numbers from 5 to 600, in steps of 1); 600 was used. (seconds)");
    expect(result.text).toContain("101 is not allowed here (whole numbers from 0 to 100, in steps of 1); 100 was used. (points)");
  });

  it("sets a special round's own numbers and keeps its fixed parts", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const bonus = await call(workspace, "update_round", { quizId, roundId: round("safe").id, bonus: 50, seconds: 30 });
    expect(bonus.text).toContain("50 is not allowed here (whole numbers from 0 to 20, in steps of 1); 20 was used. (bonus)");
    expect(round("safe")).toMatchObject({ data: { bonus: 20 }, defaults: { seconds: 30, answerType: "digit" } });
    await call(workspace, "update_round", { quizId, roundId: round("laugh").id, first: 6, second: 2 });
    expect(round("laugh")).toMatchObject({ data: { first: 6, second: 2 }, questions: [{ points: { value: 6 } }] });
    await call(workspace, "add_round", { quizId, round: { type: "task", name: "Draw", text: "Draw a cat." } });
    await call(workspace, "update_round", { quizId, roundId: round("task").id, points: 30 });
    expect(round("task")).toMatchObject({ data: { points: 20 }, questions: [{ points: { value: 20 } }] });
  });

  it("refuses what a round's kind does not have, with what it has", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const refuse = async (kind: string, fields: Record<string, unknown>): Promise<string> => refusalOf(await call(workspace, "update_round", { quizId, roundId: round(kind).id, ...fields }));
    expect(await refuse("standard", { bonus: 3 })).toBe("Nothing was changed: a \"standard\" round has no \"bonus\" (it has none of these numbers).");
    expect(await refuse("safe", { first: 3 })).toBe("Nothing was changed: a \"safe\" round has no \"first\" (it has only: bonus).");
    expect(await refuse("laugh", { bonus: 3 })).toBe("Nothing was changed: a \"laugh\" round has no \"bonus\" (it has only: first, second).");
    expect(await refuse("pyramid", { points: 3 })).toBe("Nothing was changed: a \"pyramid\" round fixes its points, so \"points\" cannot be set (it has none of these numbers).");
    expect(await refuse("safe", { points: 3 })).toBe("Nothing was changed: a \"safe\" round fixes its points, so \"points\" cannot be set (it has only: bonus).");
    expect(await refuse("safe", { pointsNote: "x" })).toBe("Nothing was changed: a \"safe\" round fixes its points, so it has no \"pointsNote\".");
    expect(await refuse("standard", { name: "  " })).toBe("Nothing was changed: \"name\" is empty, and a round needs a name.");
    expect(workspace.writes).toBe(0);
  });

  it("refuses a call with nothing to change, wrong types and a round that is not there", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const roundId = round("standard").id;
    expect(refusalOf(await call(workspace, "update_round", { quizId, roundId }))).toContain("Give at least one field to change (name, rules, seconds, points…).");
    const text = refusalOf(await call(workspace, "update_round", { quizId, roundId, name: 5, seconds: "40", answersTogether: "yes", bonus: "3" }));
    for (const words of ["\"name\" must be a text.", "\"seconds\" must be a number, without quotes.", "\"answersTogether\" must be true or false, without quotes.", "\"bonus\" must be a number, without quotes."]) expect(text).toContain(words);
    expect(refusalOf(await call(workspace, "update_round", { quizId, roundId: "nope", name: "x" }))).toContain("The quiz has no round with id \"nope\".");
    const busy = fakeWorkspace({ quizzes: [workspace.quiz(quizId)], refuses: "busy" });
    expect(refusalOf(await call(busy, "update_round", { quizId, roundId, name: "x" }))).toContain("the app cannot take a change right now");
  });
});

describe("update_quiz", () => {
  it("changes the name, the language and the teams", async () => {
    const { workspace, quizId } = await exampleWorkspace();
    const result = await call(workspace, "update_quiz", { quizId, name: " Saturday quiz ", language: "de", teams: 6 });
    expect(result.text).toBe("The quiz was changed.");
    expect(dataOf(result)).toEqual({ quizId, language: "de", teams: 6 });
    expect(workspace.quiz(quizId)).toMatchObject({ name: "Saturday quiz", language: "de", settings: { teams: 6 } });
  });

  it("brings 14 teams to 13 and says so", async () => {
    const { workspace, quizId } = await exampleWorkspace();
    const result = await call(workspace, "update_quiz", { quizId, teams: 14 });
    expect(result.text).toBe("The quiz was changed.\nPut right while reading:\n- 14 is not allowed here (whole numbers from 1 to 13, in steps of 1); 13 was used. (teams)");
    expect(workspace.quiz(quizId).settings.teams).toBe(13);
    expect((await call(workspace, "update_quiz", { quizId, teams: 0 })).text).toContain("1 was used");
    expect(workspace.quiz(quizId).settings.teams).toBe(1);
  });

  it("cuts a long name and says so", async () => {
    const { workspace, quizId } = await exampleWorkspace();
    const result = await call(workspace, "update_quiz", { quizId, name: "quiz ".repeat(30) });
    expect(result.text).toContain("The text was longer than 80 characters and was cut. Shorten it. (name)");
    expect(workspace.quiz(quizId).name.length).toBeLessThanOrEqual(80);
  });

  it("says when there is nothing to change", async () => {
    const { workspace, quizId } = await exampleWorkspace();
    const result = await call(workspace, "update_quiz", { quizId, name: "Friday quiz", language: "en", teams: 4 });
    expect(result.text).toBe("Nothing to change: the quiz already has these values.");
    expect(workspace.writes).toBe(0);
  });

  it("refuses an unknown language, an empty name, wrong types and a call with nothing", async () => {
    const { workspace, quizId } = await exampleWorkspace();
    expect(refusalOf(await call(workspace, "update_quiz", { quizId, language: "fr" }))).toContain("\"language\" must be one of: en, bg, de; not \"fr\".");
    expect(refusalOf(await call(workspace, "update_quiz", { quizId, name: " " }))).toContain("\"name\" is empty, and a quiz needs a name.");
    expect(refusalOf(await call(workspace, "update_quiz", { quizId, teams: "six" }))).toContain("\"teams\" must be a number, without quotes.");
    expect(refusalOf(await call(workspace, "update_quiz", { quizId }))).toContain("Give at least one field to change: name, language or teams.");
    const quiz = await exampleQuiz();
    expect(refusalOf(await call(fakeWorkspace({ quizzes: [quiz], refuses: "gone" }), "update_quiz", { quizId: quiz.id, teams: 2 }))).toContain("the quiz is no longer in the app");
    expect(workspace.writes).toBe(0);
  });
});
