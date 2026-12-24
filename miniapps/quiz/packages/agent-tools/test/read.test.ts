import { type MediaEntry, type Quiz, addQuestion, addRound, addRoundOfKind, addTiebreak, createQuiz, createRegistries, editQuestion, sequentialIds } from "@simeonts/quizzard-quiz-core";
import { describe, expect, it } from "vitest";
import { fakeWorkspace } from "../src/fake.ts";
import { RESULT_MAX, type JsonObject, guideWithoutClips } from "../src/index.ts";
import { call, dataOf, exampleWorkspace, refusalOf, textIn } from "./helpers.ts";

const NOW = "2026-12-01T10:00:00.000Z";

/** A list field of an answer's data, as objects. */
function listOf(data: JsonObject, name: string): readonly JsonObject[] {
  const list = data[name];
  if (!Array.isArray(list)) throw new Error(`no list ${name}`);
  return list as readonly JsonObject[];
}

/** A quiz made with the core's own edits: what a person builds by hand, empty questions included. */
function handMade(build: (quiz: Quiz, env: { ids: () => string; registries: ReturnType<typeof createRegistries> }) => Quiz): Quiz {
  const env = { ids: sequentialIds("h"), registries: createRegistries() };
  return build(createQuiz({ name: "By hand", language: "en", now: NOW }, env), env);
}

describe("get_guide", () => {
  it("returns the draft format with the note about tools, without the pasting part", async () => {
    const result = await call(fakeWorkspace(), "get_guide", {});
    expect(result.ok).toBe(true);
    expect(result.text).toContain("# Working in Quizmage through tools");
    expect(result.text).toContain("## The format");
    expect(result.text).toContain("Round type `pyramid`");
    expect(result.text).toContain("## Write good questions");
    expect(result.text).not.toContain("## Hand it over");
    expect(result.text.length).toBeLessThan(RESULT_MAX);
  });

  it("teaches audio and video, the two tools about them, and that they are part of the one closed create_quiz", async () => {
    const { text } = await call(fakeWorkspace(), "get_guide", {});
    for (const part of ["## Audio and video", "find_free_media", "set_media changes ONE question", "check_quiz says which arrived", "“Add files”", "with Restore in the app", "`audio` and `video` still work, find_free_media and set_media do not"]) expect(text).toContain(part);
    expect(text).not.toContain("added by the person, not by you");
    // It is read at the start of every session (10,048 characters before audio and video).
    expect(text.length).toBeLessThan(13_500);
  });

  it("without audio and video, for an app that takes none: nothing in it names them as something to send", () => {
    const { ok, text } = guideWithoutClips({});
    expect(ok).toBe(true);
    expect(text).toContain("Audio and video files are added by the person, not by you.");
    for (const part of ["set_media", "find_free_media", "`audio`", "`video`", "## Audio and video"]) expect(text).not.toContain(part);
    for (const input of [{ more: 1 }, "x"]) expect(guideWithoutClips(input).ok).toBe(false);
  });
});

describe("list_quizzes", () => {
  it("says so when there are none", async () => {
    const result = await call(fakeWorkspace(), "list_quizzes", {});
    expect(result.text).toBe("The person has no quizzes yet. Make one with create_quiz.");
    expect(dataOf(result)).toEqual({ quizzes: [] });
  });

  it("lists each quiz with its sizes and which one is open", async () => {
    const { workspace, quizId } = await exampleWorkspace({ openId: "other" });
    const result = await call(workspace, "list_quizzes", {});
    expect(result.text).toBe("Quizzes: 1.");
    expect(dataOf(result)).toEqual({ quizzes: [{ id: quizId, name: "Friday quiz", language: "en", updatedAt: workspace.quiz(quizId).updatedAt, isOpen: false, rounds: 4, questions: 20, unfinished: 0 }] });
    const open = fakeWorkspace({ quizzes: [workspace.quiz(quizId)], openId: quizId });
    expect(listOf(dataOf(await call(open, "list_quizzes", {})), "quizzes")[0]?.["isOpen"]).toBe(true);
  });

  it("lists only what fits and says how many", async () => {
    const env = { ids: sequentialIds("many"), registries: createRegistries() };
    const quizzes = Array.from({ length: 300 }, () => createQuiz({ name: "N".repeat(80), language: "en", now: NOW }, env));
    const result = await call(fakeWorkspace({ quizzes }), "list_quizzes", {});
    const listed = listOf(dataOf(result), "quizzes").length;
    expect(listed).toBeGreaterThan(50);
    expect(listed).toBeLessThan(300);
    expect(result.text).toBe(`Quizzes: 300. Only the first ${String(listed)} are listed: the answer was full.`);
    expect(JSON.stringify(result).length).toBeLessThan(RESULT_MAX);
  });
});

describe("get_quiz", () => {
  it("gives the outline: rounds with counts, no questions", async () => {
    const { workspace, quizId, round } = await exampleWorkspace({ openId: "x" });
    const result = await call(workspace, "get_quiz", { quizId });
    expect(result.text).toBe("The quiz has 4 played rounds and 20 questions; not finished: 0.");
    const data = dataOf(result);
    expect(data).toMatchObject({ id: quizId, name: "Friday quiz", language: "en", teams: 4, isOpen: false, media: { files: 0, bytes: 0 } });
    const rounds = listOf(data, "rounds");
    expect(rounds.map((one) => one["type"])).toEqual(["standard", "pyramid", "safe", "laugh", "tiebreak"]);
    expect(rounds[0]).toEqual({ id: round("standard").id, position: 1, type: "standard", name: "Warm-up", questions: 5, unfinished: 0, seconds: 30, points: 1, hasRules: false });
    expect(rounds[2]).toMatchObject({ type: "safe", fixedShape: true, values: { bonus: 3 }, questions: 5 });
    expect(rounds[3]).toMatchObject({ type: "laugh", values: { first: 3, second: 1 } });
    expect(rounds[4]).toMatchObject({ type: "tiebreak", isTiebreak: true });
    expect(JSON.stringify(data)).not.toContain("Seine");
  });

  it("shows a round's own choices and counts the files without their stills", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    await call(workspace, "update_round", { quizId, roundId: round("standard").id, rules: "No phones.", pointsNote: "per answer", answersTogether: true, manualAdvance: true });
    const media: MediaEntry[] = [{ id: "m1", type: "image", mime: "image/png", name: "cat.png", bytes: 2048, poster: "data:image/png;base64,AAAA" }];
    const seeded = fakeWorkspace({ quizzes: [workspace.quiz(quizId)], media: { [quizId]: media } });
    const result = await call(seeded, "get_quiz", { quizId });
    expect(listOf(dataOf(result), "rounds")[0]).toMatchObject({ hasRules: true, pointsNote: "per answer", answersTogether: true, manualAdvance: true });
    expect(dataOf(result)["media"]).toEqual({ files: 1, bytes: 2048 });
    expect(JSON.stringify(result)).not.toContain("data:");
  });
});

describe("get_round", () => {
  it("gives each question with its answer in the draft's fields", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const standard = dataOf(await call(workspace, "get_round", { quizId, roundId: round("standard").id }));
    const questions = listOf(standard, "questions");
    expect(questions[0]).toEqual({ id: round("standard").questions[0]?.id, position: 1, kind: "text", q: "Which river flows through Paris?", a: "The Seine", explanation: "It splits around two islands in the city centre." });
    expect(questions[1]).toMatchObject({ options: ["Mars", "Europa", "Venus", "Titan"], correct: [1, 3] });
    expect(questions[3]).toMatchObject({ a: false });
    expect(questions[4]).toMatchObject({ seconds: 45, points: 2, pointsNote: "1 for the band, 1 for the song" });
    expect(listOf(dataOf(await call(workspace, "get_round", { quizId, roundId: round("pyramid").id })), "questions")[1]).toMatchObject({ accepted: ["Red", "Green", "Blue"] });
    expect(listOf(dataOf(await call(workspace, "get_round", { quizId, roundId: round("safe").id })), "questions")[0]).toMatchObject({ digit: 3 });
    expect(listOf(dataOf(await call(workspace, "get_round", { quizId, roundId: round("tiebreak").id })), "questions")[2]).toMatchObject({ position: 3, number: 8848.86, unit: "m" });
    const laugh = listOf(dataOf(await call(workspace, "get_round", { quizId, roundId: round("laugh").id })), "questions")[0];
    expect(laugh).toMatchObject({ position: 1, q: "" });
    expect(laugh).not.toHaveProperty("a");
  });

  it("gives the rules with the round", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    await call(workspace, "update_round", { quizId, roundId: round("standard").id, rules: "No phones." });
    expect(dataOf(await call(workspace, "get_round", { quizId, roundId: round("standard").id }))["round"]).toMatchObject({ rules: "No phones.", hasRules: true });
  });

  it("refuses a round that is not there and a start past the end", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    expect(refusalOf(await call(workspace, "get_round", { quizId, roundId: "nope" }))).toBe("The quiz has no round with id \"nope\". Call get_quiz for the ids of its rounds.");
    for (const from of [0, 6, 1.5]) expect(refusalOf(await call(workspace, "get_round", { quizId, roundId: round("standard").id, from }))).toBe("\"from\" must be a whole number from 1 to 5: the round has 5 questions.");
    expect(refusalOf(await call(workspace, "get_round", { quizId, roundId: round("standard").id, from: "2" }))).toContain("\"from\" must be a number");
    expect(listOf(dataOf(await call(workspace, "get_round", { quizId, roundId: round("standard").id, from: 5 })), "questions")).toHaveLength(1);
  });

  it("gives a long round in parts and says where to read on", async () => {
    const long = { q: "Q".repeat(500), a: "A".repeat(300), explanation: "E".repeat(700), note: "N".repeat(500) };
    const workspace = fakeWorkspace();
    const made = dataOf(await call(workspace, "create_quiz", { quiz: { name: "Long", rounds: [{ name: "R", questions: Array.from({ length: 50 }, () => long) }] } }));
    const quizId = textIn(made, "quizId");
    const roundId = workspace.quiz(quizId).rounds[0]?.id;
    const first = await call(workspace, "get_round", { quizId, roundId });
    const count = listOf(dataOf(first), "questions").length;
    expect(count).toBeGreaterThan(5);
    expect(count).toBeLessThan(50);
    expect(first.text).toBe(`The round has 50 questions. Questions 1 to ${String(count)} are here: call again with "from": ${String(count + 1)} for the rest.`);
    expect(JSON.stringify(first).length).toBeLessThan(RESULT_MAX);
    const second = await call(workspace, "get_round", { quizId, roundId, from: count + 1 });
    expect(listOf(dataOf(second), "questions")[0]?.["position"]).toBe(count + 1);
    expect(JSON.stringify(second).length).toBeLessThan(RESULT_MAX);
  });

  it("names a question's files, never their bytes or stills, and says what is missing", async () => {
    const quiz = handMade((start, env) => {
      let next = addRound(start, "R", env);
      const roundId = next.rounds[0]?.id ?? "";
      next = addQuestion(next, roundId, { kind: "picture" }, env);
      next = addQuestion(next, roundId, { kind: "audio" }, env);
      next = addQuestion(next, roundId, { answerType: "choice" }, env);
      const [picture, audio] = next.rounds[0]?.questions ?? [];
      next = editQuestion(next, picture?.id ?? "", { media: { id: "m1" }, answerMedia: { id: "gone" }, music: { id: "m2" }, answer: { type: "open", text: "A cat" } });
      return editQuestion(next, audio?.id ?? "", { answer: { type: "mystery" } });
    });
    const media: MediaEntry[] = [
      { id: "m1", type: "image", mime: "image/png", name: "cat.png", bytes: 10, poster: "data:image/png;base64,AAAA", credit: "Jane · CC BY" },
      { id: "m2", type: "audio", mime: "audio/mpeg", name: "song.mp3", bytes: 10, seconds: 12 },
    ];
    const workspace = fakeWorkspace({ quizzes: [quiz], media: { [quiz.id]: media } });
    const result = await call(workspace, "get_round", { quizId: quiz.id, roundId: quiz.rounds[0]?.id });
    const [picture, audio, choice] = listOf(dataOf(result), "questions");
    expect(picture).toMatchObject({ kind: "picture", a: "A cat", file: { type: "image", name: "cat.png", credit: "Jane · CC BY" }, answerPicture: { missing: true }, hasMusic: true });
    expect(picture).not.toHaveProperty("missing");
    // An answer type this version does not know is text from a file: named "unknown", never shown back (SPEC R6).
    expect(audio).toMatchObject({ kind: "audio", answerType: "unknown", notSupported: true });
    expect(choice).toMatchObject({ options: ["", ""], correct: [], missing: ["text", "options", "correct"] });
    expect(JSON.stringify(result)).not.toContain("data:");
  });

  it("cuts a very long list of accepted answers and says how many were left out", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const accepted = Array.from({ length: 60 }, (_unused, index) => `${String(index)}-${"x".repeat(290)}`);
    expect((await call(workspace, "update_question", { quizId, questionId: round("pyramid").questions[3]?.id, accepted })).ok).toBe(true);
    const result = await call(workspace, "get_round", { quizId, roundId: round("pyramid").id });
    const last = listOf(dataOf(result), "questions")[3];
    expect((last?.["accepted"] as readonly string[]).length).toBeLessThan(60);
    expect(last?.["acceptedLeftOut"]).toBe(60 - (last?.["accepted"] as readonly string[]).length);
    expect(JSON.stringify(result).length).toBeLessThan(RESULT_MAX);
  });
});

describe("check_quiz", () => {
  it("says a finished quiz is ready", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const result = await call(workspace, "check_quiz", { quizId });
    expect(result.text).toBe("Every question is finished: the quiz is ready to be played.");
    expect(dataOf(result)).toEqual({ canPlay: true, unfinished: [], emptyRounds: [], tiebreak: { roundId: round("tiebreak").id, playable: 5 } });
  });

  it("says a quiz without rounds has none", async () => {
    const quiz = handMade((start) => start);
    const result = await call(fakeWorkspace({ quizzes: [quiz] }), "check_quiz", { quizId: quiz.id });
    expect(result.text).toBe("The quiz has no rounds yet: add one with add_round.");
    expect(dataOf(result)).toEqual({ canPlay: false, unfinished: [], emptyRounds: [] });
  });

  it("lists what each unfinished question lacks, with the words explained, and the empty rounds", async () => {
    const quiz = handMade((start, env) => {
      let next = addRound(start, "One", env);
      next = addQuestion(next, next.rounds[0]?.id ?? "", {}, env);
      next = addQuestion(next, next.rounds[0]?.id ?? "", { kind: "picture", answerType: "choice" }, env);
      next = addQuestion(next, next.rounds[0]?.id ?? "", { answerType: "number" }, env);
      next = addRoundOfKind(next, { kind: "pyramid", name: "P" }, env);
      next = addRoundOfKind(next, { kind: "safe", name: "S" }, env);
      next = addRound(next, "Empty", env);
      next = editQuestion(next, next.rounds[1]?.questions[1]?.id ?? "", { prompt: "Name 2", answer: { type: "list", items: ["one"] } });
      return addTiebreak(next, "Tiebreak", env);
    });
    const result = await call(fakeWorkspace({ quizzes: [quiz] }), "check_quiz", { quizId: quiz.id });
    const data = dataOf(result);
    const unfinished = listOf(data, "unfinished");
    expect(data["canPlay"]).toBe(false);
    expect(unfinished).toHaveLength(15);
    expect(unfinished[0]).toEqual({ roundId: quiz.rounds[0]?.id, round: 1, questionId: quiz.rounds[0]?.questions[0]?.id, question: 1, missing: ["text", "answer"] });
    expect(unfinished[1]?.["missing"]).toEqual(["file", "options", "correct"]);
    expect(unfinished[2]?.["missing"]).toEqual(["text", "number"]);
    expect(unfinished[3]).toMatchObject({ round: 2, question: 1, missing: ["text", "accepted"] });
    expect(unfinished[4]).toMatchObject({ round: 2, question: 2, missing: ["accepted"] });
    expect(unfinished[7]).toMatchObject({ round: 3, missing: ["text", "digit"] });
    expect(data["emptyRounds"]).toEqual([{ roundId: quiz.rounds[3]?.id, round: 4 }]);
    expect(data["tiebreak"]).toEqual({ roundId: quiz.rounds[4]?.id, playable: 0 });
    expect(result.text).toContain("The quiz cannot be played yet: it has no finished question.");
    expect(result.text).toContain("Questions not finished: 15.");
    expect(result.text).toContain("Rounds without questions: 1 (add_questions, or remove_item).");
    for (const part of ["text", "file", "answer", "options", "correct", "accepted", "digit", "number"]) expect(result.text).toContain(`- "${part}": `);
  });

  it("says a quiz with some questions finished can be played", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const next = editQuestion(workspace.quiz(quizId), round("standard").questions[0]?.id ?? "", { answer: { type: "open", text: "" } });
    const result = await call(fakeWorkspace({ quizzes: [next] }), "check_quiz", { quizId });
    expect(result.text).toBe("The quiz can be played, but not all of it is finished.\nQuestions not finished: 1.\n- \"answer\": no answer (update_question `a`).");
  });

  it("lists only the unfinished questions that fit", async () => {
    const quiz = handMade((start, env) => {
      let next = start;
      for (let round = 0; round < 20; round += 1) {
        next = addRound(next, `R${String(round)}`, env);
        const roundId = next.rounds.at(-1)?.id ?? "";
        for (let question = 0; question < 50; question += 1) next = addQuestion(next, roundId, {}, env);
      }
      return next;
    });
    const result = await call(fakeWorkspace({ quizzes: [quiz] }), "check_quiz", { quizId: quiz.id });
    const listed = listOf(dataOf(result), "unfinished").length;
    expect(listed).toBeLessThan(1000);
    expect(result.text).toContain(`Questions not finished: 1000 (the first ${String(listed)} are listed: the answer was full).`);
    expect(JSON.stringify(result).length).toBeLessThan(RESULT_MAX);
  });
});
