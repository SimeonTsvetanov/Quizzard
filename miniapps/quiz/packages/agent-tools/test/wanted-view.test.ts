// What the reading and the bulk tools say of the files a quiz waits for (docs/agents/media/SPEC.md §5c): a question's
// wait with its state, the counts in the outline, the person's list in `check_quiz`, and how many files a new quiz, round
// or list of questions leaves to the person and to Wikimedia Commons.
import { type MediaEntry, QUIZ_MEDIA_MAX_BYTES, editQuestion, setQuestionKind } from "@simeonts/quizzard-quiz-core";
import { setFreeState, setWanted, wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import { describe, expect, it } from "vitest";
import { fakeWorkspace } from "../src/fake.ts";
import { type JsonObject, RESULT_MAX, defaultToolEnv, isFailure, readNewQuiz } from "../src/index.ts";
import { placeOut, stateOf } from "../src/view-media.ts";
import { call, dataOf, exampleWorkspace, textIn } from "./helpers.ts";

const FREE = { want: "The anthem", free: "File:Mila Rodino.ogg", from: 0, to: 20 };
const listOf = (data: JsonObject, name: string): readonly JsonObject[] => data[name] as readonly JsonObject[];

/** A quiz of songs as an assistant writes it: `free` of them name a free clip, `own` ask the person. */
const songs = (free: number, own: number): JsonObject => ({
  name: "Songs",
  rounds: [{ name: "Songs", questions: [...Array.from({ length: free }, () => ({ q: "Which anthem?", a: "Bulgaria", audio: FREE })), ...Array.from({ length: own }, (_unused, index) => ({ q: "Which song?", a: "This one", audio: `Song ${String(index + 1)}` }))] }],
});

describe("get_round", () => {
  it("shows a clip's size and what it is a part of", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const id = round("standard").questions[0]?.id ?? "";
    const quiz = editQuestion(setQuestionKind(workspace.quiz(quizId), id, "audio"), id, { media: { id: "m1" } });
    const media: MediaEntry[] = [{ id: "m1", type: "audio", mime: "audio/mpeg", name: "song.mp3", bytes: 400_000, seconds: 20, source: { name: "whole.mp3", seconds: 185, from: 45, to: 65, commons: "File:Song.ogg" } }];
    const seeded = fakeWorkspace({ quizzes: [quiz], media: { [quizId]: media } });
    const [first] = listOf(dataOf(await call(seeded, "get_round", { quizId, roundId: round("standard").id })), "questions");
    expect(first?.["file"]).toEqual({ type: "audio", name: "song.mp3", bytes: 400_000, seconds: 20, source: { name: "whole.mp3", seconds: 185, from: 45, to: 65, commons: "File:Song.ogg" } });
  });

  it("shows what a question waits for, for both places, and how its free clip stands", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const ids = round("standard").questions.map((question) => question.id);
    const free = { file: "File:Mila Rodino.ogg" };
    let quiz = workspace.quiz(quizId);
    quiz = setWanted(quiz, ids[0] ?? "", "question", { type: "audio", what: "The anthem", name: "Mila Rodino", from: 0, to: 20 });
    quiz = setWanted(quiz, ids[0] ?? "", "answer", { type: "video", what: "The goal", free: { wiki: "en", of: "Goal", play: "video" } });
    for (const [index, state] of (["not-found", "cannot-convert", "too-big"] as const).entries()) {
      quiz = setWanted(quiz, ids[index + 1] ?? "", "question", { type: "audio", what: "X", free });
      const slot = wantedFiles(quiz).find((one) => one.questionId === ids[index + 1]);
      if (slot) quiz = setFreeState(quiz, slot, state);
    }
    const seeded = fakeWorkspace({ quizzes: [quiz] });
    const questions = listOf(dataOf(await call(seeded, "get_round", { quizId, roundId: round("standard").id })), "questions");
    expect(questions[0]).toMatchObject({ kind: "audio", missing: ["file"], wanted: { type: "audio", what: "The anthem", name: "Mila Rodino", from: 0, to: 20, state: "waiting for the person" }, answerWanted: { type: "video", what: "The goal", free: { wiki: "en", of: "Goal", play: "video" }, state: "fetching" } });
    expect(questions.slice(1, 4).map((one) => (one["wanted"] as JsonObject)["state"])).toEqual(["not found for free", "cannot convert on this device", "too big"]);
    expect(questions[4]).not.toHaveProperty("wanted");
  });

  it("does not call a free clip \"fetching\" that waits to be tried again, for the person's yes, or for the quiz to be opened (review A8)", () => {
    const free = { file: "File:Mila Rodino.ogg" };
    expect(stateOf({ free })).toBe("fetching");
    expect(["busy", "offline", "space", "quiz-full", "failed", "tap", "idle", "something newer"].map((wait) => stateOf({ free }, wait))).toEqual([
      "waiting to try again: Wikimedia asks to wait", "waiting to try again: the device is offline", "waiting to try again: no room on the device", "waiting to try again: no room in the quiz",
      "waiting to try again: something went wrong on the device", "waiting for the person to allow the download in Quizmage", "not fetched yet: Quizmage tries when the quiz is opened", "not fetched yet: Quizmage tries when the quiz is opened",
    ]);
    // What the quiz itself holds comes first; a file that names no free clip is the person's.
    expect(stateOf({ free, freeState: "cannot-cut" }, "tap")).toBe("this browser cannot cut the free clip");
    expect(stateOf({ free, freeState: "too-short" })).toBe("the free clip ends before the part that was asked for");
    expect(stateOf({}, "tap")).toBe("waiting for the person");
  });

  it("says in a question's place what the app said of its free clip, and what a free clip is not though it was asked so (reviews A7, A8)", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const [first = "", second = ""] = round("standard").questions.map((question) => question.id);
    let quiz = setWanted(workspace.quiz(quizId), first, "question", { type: "audio", what: "The anthem", free: { file: "File:Mila Rodino.ogg" } });
    quiz = editQuestion(setQuestionKind(quiz, second, "audio"), second, { media: { id: "m1" } });
    const media: MediaEntry[] = [{ id: "m1", type: "audio", mime: "audio/mpeg", name: "long.mp3", bytes: 400_000, seconds: 60, source: { name: "Long.ogg", seconds: 600, from: 0, to: 60, commons: "File:Long.ogg", note: "first-minute" } }];
    const stored = { quiz, media, isOpen: false, clipWaits: { [`${first}:question`]: "tap" } };
    expect(placeOut(stored, first, "question", defaultToolEnv.registries)).toMatchObject({ wanted: { state: "waiting for the person to allow the download in Quizmage" } });
    expect(placeOut(stored, second, "question", defaultToolEnv.registries)).toMatchObject({ file: { source: { note: "first-minute" } } });
  });
});

describe("get_quiz", () => {
  it("counts what is waited for and says how much room is left", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    const quiz = setWanted(workspace.quiz(quizId), round("standard").questions[0]?.id ?? "", "question", { type: "audio", what: "X" });
    const seeded = fakeWorkspace({ quizzes: [quiz], media: { [quizId]: [{ id: "unused", type: "audio", mime: "audio/mpeg", name: "x.mp3", bytes: 7 }] } });
    expect(dataOf(await call(seeded, "get_quiz", { quizId }))["media"]).toEqual({ files: 1, bytes: 7, wanted: 1, roomBytes: QUIZ_MEDIA_MAX_BYTES });
  });
});

describe("check_quiz", () => {
  it("lists the files the person still has to add, and which are being fetched", async () => {
    const workspace = fakeWorkspace();
    const quizId = textIn(dataOf(await call(workspace, "create_quiz", { quiz: songs(1, 2) })), "quizId");
    const [round] = workspace.quiz(quizId).rounds;
    const result = await call(workspace, "check_quiz", { quizId });
    expect(result.text).toContain("Files the person still has to add: 2 — tell them to open the quiz in Quizmage and press “Add files”.");
    expect(result.text).toContain("Free clips being fetched: 1.");
    expect(result.text).toContain("audio or video: set_media (a free clip, or `want` to ask the person)");
    expect(listOf(dataOf(result), "wanted")).toEqual([
      { roundId: round?.id, round: 1, questionId: round?.questions[0]?.id, question: 1, type: "audio", what: "The anthem", state: "fetching" },
      { roundId: round?.id, round: 1, questionId: round?.questions[1]?.id, question: 2, type: "audio", what: "Song 1", state: "waiting for the person" },
      { roundId: round?.id, round: 1, questionId: round?.questions[2]?.id, question: 3, type: "audio", what: "Song 2", state: "waiting for the person" },
    ]);
  });

  it("names the answer's place, and stays under the size of an answer with a hundred long descriptions", async () => {
    const workspace = fakeWorkspace();
    const what = "ш".repeat(190);
    const questions = Array.from({ length: 50 }, () => ({ q: "?", a: "!", audio: what }));
    const quizId = textIn(dataOf(await call(workspace, "create_quiz", { quiz: { name: "Long", rounds: [{ name: "A", questions }, { name: "B", questions }] } })), "quizId");
    const result = await call(workspace, "check_quiz", { quizId });
    expect(JSON.stringify(result).length).toBeLessThan(RESULT_MAX);
    expect(result.text).toContain("Files the person still has to add: 100");
    expect(listOf(dataOf(result), "wanted").length).toBeGreaterThan(10);
    const { workspace: other, quizId: id, round } = await exampleWorkspace();
    await call(other, "set_media", { quizId: id, questionId: round("standard").questions[0]?.id, place: "answer", type: "video", want: "The goal" });
    expect(listOf(dataOf(await call(other, "check_quiz", { quizId: id })), "wanted")[0]).toMatchObject({ place: "answer", type: "video" });
  });
});

describe("the bulk tools answer at once and say what is left", () => {
  const SAID = " Files the person must add: 1. Free clips being fetched: 2; check_quiz says which arrived.";

  it("create_quiz, add_round and add_questions", async () => {
    const workspace = fakeWorkspace();
    const made = await call(workspace, "create_quiz", { quiz: songs(2, 1) });
    expect(made.text).toContain(SAID);
    const quizId = textIn(dataOf(made), "quizId");
    expect((await call(workspace, "add_round", { quizId, round: (songs(2, 1)["rounds"] as readonly JsonObject[])[0] })).text).toContain(SAID);
    const roundId = workspace.quiz(quizId).rounds[0]?.id;
    expect((await call(workspace, "add_questions", { quizId, roundId, questions: (songs(2, 1)["rounds"] as readonly JsonObject[])[0]?.["questions"] })).text).toContain(SAID);
    expect((await call(workspace, "add_questions", { quizId, roundId, questions: [{ q: "?", a: "!" }] })).text).toBe("Questions added: 1; the round now has 7.");
    expect(workspace.mediaCalls).toEqual([]);
  });

  it("only the person's, or only the free ones", async () => {
    expect((await call(fakeWorkspace(), "create_quiz", { quiz: songs(0, 3) })).text).toMatch(/ Files the person must add: 3\. It is in/);
    expect((await call(fakeWorkspace(), "create_quiz", { quiz: songs(1, 0) })).text).toMatch(/questions\. Free clips being fetched: 1; check_quiz says which arrived\. It is in/);
  });

  it("a quiz read for the inbox carries its clips", async () => {
    const side = fakeWorkspace();
    const read = await readNewQuiz({ quiz: songs(1, 2) }, side);
    if (isFailure(read)) throw new Error(read.text);
    expect(read.clips.map((clip) => clip.wanted.free === undefined)).toEqual([false, true, true]);
  });
});
