// `set_media` (docs/agents/media/SPEC.md §5a): asking the person for a file, taking a free clip, cutting the clip a
// question has and taking it off — each with its answer, every refusal and every limit; and fence 5 of the media PLAN:
// an address is refused with a sentence, and nothing is fetched.
import { type MediaEntry, type Question, QUIZ_MEDIA_MAX_BYTES, WANTED_PER_QUIZ_MAX, addQuestion, addRound, editQuestion, setQuestionKind } from "@simeonts/quizzard-quiz-core";
import { setWanted, wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import { describe, expect, it, vi } from "vitest";
import { type FakeOptions, type FakeWorkspace, fakeWorkspace } from "../src/fake.ts";
import type { JsonObject, ToolResult } from "../src/index.ts";
import { call, dataOf, exampleWorkspace, refusalOf } from "./helpers.ts";

const ANTHEM = "The first 20 s of the Bulgarian anthem";
const CLIP: MediaEntry = { id: "clip", type: "audio", mime: "audio/mpeg", name: "song.mp3", bytes: 3_000_000, seconds: 185, credit: "Jane Doe · CC BY-SA 4.0 · Wikimedia Commons" };

interface Setting {
  readonly workspace: FakeWorkspace;
  readonly quizId: string;
  readonly questionId: string;
  readonly question: () => Question;
  /** Calls the tool about the first question of the standard round. */
  readonly set: (input: JsonObject) => Promise<ToolResult>;
}

/** The example quiz; with `clip`, its first question plays that file. */
async function setting(options: Omit<FakeOptions, "quizzes"> = {}, clip?: MediaEntry, place: "question" | "answer" = "question"): Promise<Setting> {
  const { workspace: first, quizId, round } = await exampleWorkspace();
  const questionId = round("standard").questions[0]?.id ?? "";
  let quiz = first.quiz(quizId);
  if (clip && place === "question") quiz = editQuestion(setQuestionKind(quiz, questionId, clip.type === "image" ? "picture" : clip.type), questionId, { media: { id: clip.id } });
  if (clip && place === "answer") quiz = editQuestion(quiz, questionId, { answerMedia: { id: clip.id } });
  const workspace = fakeWorkspace({ ...options, quizzes: [quiz], media: { [quizId]: clip ? [clip] : [], ...options.media } });
  const question = (): Question => {
    const found = workspace.quiz(quizId).rounds.flatMap((one) => one.questions).find((one) => one.id === questionId);
    if (!found) throw new Error("no question");
    return found;
  };
  return { workspace, quizId, questionId, question, set: (input) => call(workspace, "set_media", { quizId, questionId, ...input }) };
}

describe("asking the person", () => {
  it("makes the question wait for the file, with the words to match it by and the part to keep", async () => {
    const { workspace, question, set } = await setting();
    const result = await set({ type: "audio", want: ANTHEM, name: "Mila Rodino", from: 0, to: 20 });
    expect(result.text).toBe("The person is now asked for this file. They see it in Quizmage as a file to add.");
    expect(question()).toMatchObject({ kind: "audio", prompt: "Which river flows through Paris?", wanted: { type: "audio", what: ANTHEM, name: "Mila Rodino", from: 0, to: 20 } });
    expect(dataOf(result)).toMatchObject({ questionId: question().id, wanted: { type: "audio", what: ANTHEM, state: "waiting for the person" } });
    expect(dataOf(result)).not.toHaveProperty("file");
    expect(workspace.writes).toBe(1);
  });

  it("for the answer's place leaves the question's own file alone", async () => {
    const { question, set } = await setting({}, CLIP);
    expect((await set({ type: "video", want: "The goal", place: "answer" })).ok).toBe(true);
    expect(question()).toMatchObject({ kind: "audio", media: { id: "clip" }, answerWanted: { type: "video", what: "The goal" } });
  });

  it("over a clip it has keeps that one until the new file is there, and says so", async () => {
    const { question, set } = await setting({}, CLIP);
    const result = await set({ want: "The whole song again", from: 40, to: 60 });
    expect(result.text).toContain("The clip it has stays until then.");
    expect(question()).toMatchObject({ media: { id: "clip" }, wanted: { type: "audio", from: 40, to: 60 } });
  });

  it("changes the wait it has when `want` is left out, and starts anew when it is there", async () => {
    const { question, set } = await setting();
    await set({ type: "audio", want: ANTHEM, name: "Mila Rodino", from: 0, to: 20 });
    expect((await set({ from: 5, to: 25 })).ok).toBe(true);
    expect(question().wanted).toEqual({ type: "audio", what: ANTHEM, name: "Mila Rodino", from: 5, to: 25 });
    expect((await set({ want: "Another song" })).ok).toBe(true);
    expect(question().wanted).toEqual({ type: "audio", what: "Another song" });
  });

  it("cuts a long description at a word, and says so", async () => {
    const { question, set } = await setting();
    const result = await set({ type: "audio", want: "word ".repeat(60) });
    expect(question().wanted?.what.length).toBeLessThanOrEqual(200);
    expect(result.text).toContain("longer than 200 characters");
  });

  it("refuses what cannot be asked for, in one go, and changes nothing", async () => {
    const { workspace, set } = await setting();
    const cases: readonly (readonly [JsonObject, string])[] = [
      [{}, "Say what to do"],
      [{ want: ANTHEM }, "\"type\" is needed: \"audio\" or \"video\""],
      [{ from: 1, to: 5 }, "\"type\" is needed"],
      [{ type: "audio", want: "  " }, "Say in \"want\" what the person should add"],
      [{ type: "audio", free: "File:Mila Rodino.ogg" }, "it is needed beside \"free\" too"],
      [{ type: "audio", want: ANTHEM, from: 5, to: 5.4 }, "must be at least 0.5 s long"],
      [{ type: "audio", want: ANTHEM, from: -1 }, "must not start before 0 s"],
      [{ type: "song", want: ANTHEM }, "\"type\" must be one of: audio, video"],
      [{ type: "audio", want: ANTHEM, place: "round" }, "\"place\" must be one of: question, answer"],
      [{ type: "audio", want: 5, name: 6, from: "0:05" }, "\"want\" must be a text."],
      [{ remove: true, want: ANTHEM }, "\"remove\" goes alone"],
    ];
    for (const [input, sentence] of cases) expect(refusalOf(await set(input)), JSON.stringify(input)).toContain(sentence);
    expect(refusalOf(await set({ type: "audio", want: 5, name: 6, from: "0:05" })).split("\n- ")).toHaveLength(4);
    expect(refusalOf(await set({ remove: false }))).toContain("Say what to do");
    expect(workspace.writes).toBe(0);
    expect(workspace.mediaCalls).toEqual([]);
  });

  it("only where files are shown: not in a Golden pyramid, a free game or the tiebreak; in a Safe too", async () => {
    const { workspace, quizId, round } = await exampleWorkspace();
    for (const kind of ["pyramid", "laugh", "tiebreak"]) {
      const text = refusalOf(await call(workspace, "set_media", { quizId, questionId: round(kind).questions[0]?.id, type: "audio", want: ANTHEM }));
      expect(text, kind).toBe("Nothing was changed: audio and video play only in standard and Safe rounds, not in this round.");
    }
    expect((await call(workspace, "set_media", { quizId, questionId: round("safe").questions[0]?.id, type: "audio", want: ANTHEM })).ok).toBe(true);
  });

  it("no more files than a quiz may wait for, but one already waited for can change", async () => {
    const start = fakeWorkspace();
    const env = { ids: start.ids, registries: (await import("@simeonts/quizzard-quiz-core")).defaultRegistries };
    const { workspace: seed, quizId } = await exampleWorkspace();
    let quiz = seed.quiz(quizId);
    for (let round = 0; round < 3; round += 1) {
      quiz = addRound(quiz, `Songs ${String(round)}`, env);
      const roundId = quiz.rounds.filter((one) => one.kind === "standard").at(-1)?.id ?? "";
      for (let index = 0; index < 40; index += 1) quiz = addQuestion(quiz, roundId, { kind: "audio" }, env);
    }
    const audio = quiz.rounds.flatMap((round) => round.questions).filter((question) => question.kind === "audio");
    for (const { id } of audio.slice(0, WANTED_PER_QUIZ_MAX)) quiz = setWanted(quiz, id, "question", { type: "audio", what: "A song" });
    const workspace = fakeWorkspace({ quizzes: [quiz] });
    expect(wantedFiles(quiz)).toHaveLength(WANTED_PER_QUIZ_MAX);
    expect(refusalOf(await call(workspace, "set_media", { quizId, questionId: audio.at(-1)?.id, want: "One more", type: "audio" }))).toBe("Nothing was changed: the quiz already waits for 100 files, the most it can. The person adds some first, or take a wait back with `remove`.");
    expect((await call(workspace, "set_media", { quizId, questionId: audio[0]?.id, want: "Another one" })).ok).toBe(true);
  });

  it("refuses a question that is not there, one of an unknown kind, and passes on that the app is busy or the quiz gone", async () => {
    const { workspace, quizId, question } = await setting();
    expect(refusalOf(await call(workspace, "set_media", { quizId, questionId: "nope", type: "audio", want: ANTHEM }))).toContain("no question with id \"nope\"");
    const strange = fakeWorkspace({ quizzes: [setQuestionKindRaw(workspace, quizId, question().id)] });
    expect(refusalOf(await call(strange, "set_media", { quizId, questionId: question().id, type: "audio", want: ANTHEM }))).toContain("of a kind this version of Quizmage does not know");
    const busy = await setting({ refuses: "busy" });
    expect(refusalOf(await busy.set({ type: "audio", want: ANTHEM }))).toContain("a game is being played");
    const gone = await setting({ refuses: "gone" });
    expect(refusalOf(await gone.set({ type: "audio", want: ANTHEM }))).toContain("Nothing was changed: the quiz or the question is no longer in the app");
  });
});

/** The quiz with a question of a kind no version knows. */
function setQuestionKindRaw(workspace: FakeWorkspace, quizId: string, questionId: string): ReturnType<FakeWorkspace["quiz"]> {
  const quiz = workspace.quiz(quizId);
  return { ...quiz, rounds: quiz.rounds.map((round) => ({ ...round, questions: round.questions.map((one) => (one.id === questionId ? { ...one, kind: "hologram" } : one)) })) };
}

describe("a free clip", () => {
  it("is fetched now: how long, whose it is and how large", async () => {
    const { workspace, question, set } = await setting();
    const result = await set({ type: "audio", want: ANTHEM, free: "File:Mila Rodino.ogg", from: 0, to: 20 });
    expect(result.text).toBe("Fetched from Wikimedia Commons: 0:20 of “Mila Rodino.ogg”, 412 kB. Credit: Jane Doe · CC BY-SA 4.0 · Wikimedia Commons. The person can undo this in Quizmage for 7 days: with Restore in the assistant's list of what was done.");
    expect(question()).toMatchObject({ kind: "audio", media: { id: expect.any(String) as string } });
    expect(question().wanted).toBeUndefined();
    expect(dataOf(result)["file"]).toMatchObject({ type: "audio", seconds: 20, source: { commons: "File:Mila Rodino.ogg", from: 0, to: 20 } });
    expect(workspace.mediaCalls).toEqual(["set"]);
  });

  it("named by an article's anthem, with what was not as asked", async () => {
    const minute = await setting({ freeClip: { note: null, isFirstMinute: true } });
    expect((await minute.set({ type: "audio", want: ANTHEM, free: { of: "Bulgaria", play: "anthem" } })).text).toContain("Only its first minute was kept: no part was asked for.");
    const shorter = await setting({ freeClip: { note: "shorter", isFirstMinute: false } });
    expect((await shorter.set({ type: "audio", want: ANTHEM, free: "File:Mila Rodino.ogg", to: 200 })).text).toContain("The file is shorter than the part you asked for.");
    // A part that this browser cannot cut is never taken whole in its place (review A7).
    const whole = await setting({ freeClip: "cannot-cut" });
    const answer = await whole.set({ type: "audio", want: ANTHEM, free: "File:Mila Rodino.ogg", to: 9 });
    expect(answer.text).toBe("The free clip was not taken: a part of it was asked for, and this browser cannot cut clips. The person can add the file on a computer, or add a file that is cut already. The person is now asked for a file of their own.");
    expect(whole.question()).toMatchObject({ wanted: { freeState: "cannot-cut" } });
    expect(whole.question().media).toBeUndefined();
  });

  it.each([
    ["not-found", "Wikimedia Commons has no such free audio", "The person is now asked for a file of their own.", "not found for free"],
    ["cannot-convert", "cannot be used on this device", "The person is now asked for a file of their own.", "cannot convert on this device"],
    ["too-big", "too big", "The person is now asked for a file of their own.", "too big"],
    ["busy", "Wikimedia Commons asks to wait", "Quizmage tries again by itself", "fetching"],
    ["offline", "the device is offline", "Quizmage tries again by itself", "fetching"],
    ["space", "no room left on the device", "Quizmage tries again by itself", "fetching"],
    ["slow", "takes longer than a call may", "Quizmage tries again by itself", "fetching"],
    // What the two reviews of 2026-12-24 told apart (A1, A3, A5, B3): none of these is "nothing was changed", none is "not found".
    ["too-short", "ends before the part you asked for starts", "The person is now asked for a file of their own.", "the free clip ends before the part that was asked for"],
    ["quiz-full", "The clip was not kept: there is no room for the clip. The quiz has", "Quizmage tries again by itself", "fetching"],
    ["failed", "something went wrong on the device", "The question waits for it: the person sees it in Quizmage as a file to add", "fetching"],
    ["stopped", "the fetch was stopped", "The question waits for it: the person sees it in Quizmage as a file to add", "fetching"],
    ["tap", "downloads nothing more for this quiz until the person says so", "Ask them to press it.", "fetching"],
  ] as const)("that cannot be had now (%s) leaves the wait, and says why", async (reason, why, next, state) => {
    const { question, set } = await setting({ freeClip: reason });
    const result = await set({ type: "audio", want: ANTHEM, free: "File:Mila Rodino.ogg" });
    expect(result.ok).toBe(true);
    expect(result.text).toContain(why);
    expect(result.text).toContain(next);
    expect(question().wanted).toMatchObject({ what: ANTHEM });
    expect(dataOf(result)["wanted"]).toMatchObject({ state, free: "File:Mila Rodino.ogg" });
  });

  it("never answers \"Nothing was changed\" once the question waits, whatever became of the clip (review A1)", async () => {
    for (const reason of ["not-found", "cannot-convert", "too-big", "too-short", "cannot-cut", "busy", "offline", "space", "quiz-full", "slow", "failed", "stopped", "changed", "tap"] as const) {
      const { question, set } = await setting({ freeClip: reason });
      const result = await set({ type: "audio", want: ANTHEM, free: "File:Mila Rodino.ogg" });
      expect(result.ok, reason).toBe(true);
      expect(result.text, reason).not.toContain("Nothing was changed");
      expect(question().wanted, reason).toMatchObject({ what: ANTHEM });
    }
  });

  it("is refused while the quiz has no room, with how much is left", async () => {
    const { set, workspace } = await setting({}, { ...CLIP, bytes: QUIZ_MEDIA_MAX_BYTES });
    expect(refusalOf(await set({ want: ANTHEM, free: "File:Mila Rodino.ogg", type: "audio" }))).toBe("Nothing was changed: there is no room for the clip. The quiz has 0 kB left of its 250 MB of media. Take a clip off first, or cut one.");
    expect(workspace.mediaCalls).toEqual([]);
  });

  it.each([
    "https://youtube.com/watch?v=abc.mp3", "http://192.168.0.1/clip.mp3", "192.168.0.1/clip.mp3", "file:///etc/clip.mp3", "//evil.example/clip.ogg", "https://upload.wikimedia.org/a/ab/Mila.ogg", "Mila Rodino",
    { of: "https://evil.example/Bulgaria", play: "anthem" }, { of: "Bulgaria", play: "speech" }, { file: "http://10.0.0.1/a.ogg" }, 7, ["File:Mila Rodino.ogg"],
  ])("fence 5: %j names nothing Quizmage may fetch — a sentence, and no request", async (free) => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    const { workspace, question, set } = await setting();
    const text = refusalOf(await set({ type: "audio", want: ANTHEM, free }));
    expect(text).toContain("names no free audio Quizmage can fetch");
    expect(text).toContain("never a web address");
    expect(refusalOf(await set({ type: "audio", want: "https://youtube.com/watch?v=abc" }))).toContain("never a web address");
    expect(workspace.mediaCalls).toEqual([]);
    expect(fetched).not.toHaveBeenCalled();
    expect(question().wanted).toBeUndefined();
  });
});

describe("cutting the clip it has", () => {
  it("keeps the part, in seconds of the clip, and says both lengths", async () => {
    const { question, set, workspace } = await setting({}, CLIP);
    const result = await set({ from: 12, to: 40 });
    expect(result.text).toBe("The clip is now 0:28 long (it was 3:05). The person can undo this in Quizmage for 7 days: with Restore in the assistant's list of what was done.");
    expect(question().media?.id).not.toBe("clip");
    expect(dataOf(result)["file"]).toMatchObject({ seconds: 28, credit: CLIP.credit, source: { from: 12, to: 40, seconds: 185 } });
    expect(workspace.mediaCalls).toEqual(["cut"]);
  });

  it("from a point to its end, up to a point, and at the answer's place", async () => {
    expect((await (await setting({}, CLIP)).set({ from: 180 })).text).toContain("now 0:05 long");
    expect((await (await setting({}, CLIP)).set({ to: 7 })).text).toContain("now 0:07 long");
    const answer = await setting({}, CLIP, "answer");
    expect((await answer.set({ place: "answer", to: 7 })).text).toContain("now 0:07 long");
    expect(answer.question().answerMedia?.id).not.toBe("clip");
  });

  it("that takes too long goes on by itself", async () => {
    const { set, question } = await setting({ cuts: "late" }, CLIP);
    const result = await set({ from: 12, to: 40 });
    expect(result).toMatchObject({ ok: true, text: "Still cutting: it takes longer than a call may. It will be in place when it is done; read the round again." });
    expect(question().media?.id).toBe("clip");
  });

  it.each([[{ from: 12, to: 12.4 }], [{ from: 185 }], [{ from: 400, to: 420 }], [{ from: 100, to: 300 }], [{ from: -2, to: 10 }]])("%j is no part of it: the length, and how to get more", async (part) => {
    const { set, workspace } = await setting({}, CLIP);
    expect(refusalOf(await set(part))).toBe("Nothing was changed: the clip is 185 s long, and the part to keep must lie inside it and be at least 0.5 s long. For more of the original file the person must add it again: call with `want` and the `from` and `to` you need.");
    expect(workspace.mediaCalls).toEqual([]);
  });

  it("refuses to cut nothing off", async () => {
    const { set, workspace } = await setting({}, CLIP);
    expect(refusalOf(await set({ from: 0, to: 185 }))).toBe("Nothing was changed: the clip is 185 s long already, so there is nothing to cut off.");
    expect(workspace.mediaCalls).toEqual([]);
  });

  it.each([
    ["cannot-cut", "this browser cannot cut clips, so the clip stays whole. The person can cut it on a computer"],
    ["too-short", "must lie inside it"],
    ["too-big", "over the limit even when cut"],
    ["failed", "could not be cut on this device"],
    ["changed", "the question has another clip by now"],
    ["space", "The quiz has 247 MB left of its 250 MB of media"],
    ["busy", "a game is being played"],
    ["gone", "is no longer in the app"],
  ] as const)("not done: %s", async (cuts, sentence) => {
    const { set, question } = await setting({ cuts }, CLIP);
    const text = refusalOf(await set({ from: 12, to: 40 }));
    expect(text).toContain("Nothing was changed: ");
    expect(text).toContain(sentence);
    expect(question().media?.id).toBe("clip");
  });

  it("does not take a picture for a clip", async () => {
    const { set } = await setting({}, { id: "cat", type: "image", mime: "image/png", name: "cat.png", bytes: 5 });
    expect(refusalOf(await set({ from: 1, to: 5 }))).toContain("\"type\" is needed");
  });

  it("tries a clip whose length is not known", async () => {
    const bare: MediaEntry = { id: CLIP.id, type: CLIP.type, mime: CLIP.mime, name: CLIP.name, bytes: CLIP.bytes };
    const { set, workspace } = await setting({}, bare);
    expect((await set({ from: 1, to: 5 })).text).toBe("The clip is now 0:04 long. The person can undo this in Quizmage for 7 days: with Restore in the assistant's list of what was done.");
    expect(workspace.mediaCalls).toEqual(["cut"]);
  });
});

describe("taking it off", () => {
  it("the clip and the wait go, and the question is a text question again", async () => {
    const { set, question } = await setting({}, CLIP);
    await set({ want: ANTHEM });
    const result = await set({ remove: true });
    expect(result.text).toBe("The clip was taken off. The question is a text question now. The person can undo this in Quizmage for 7 days: with Restore in the assistant's list of what was done.");
    expect(question()).toMatchObject({ kind: "text" });
    expect(question().media).toBeUndefined();
    expect(question().wanted).toBeUndefined();
    expect(dataOf(result)).not.toHaveProperty("file");
  });

  it("promises no Undo where the app has none: the old file could not be read", async () => {
    const said = "This cannot be undone: Quizmage could not read the file that was there before. Tell the person: they can add it again.";
    const { set } = await setting({ isFinal: true }, CLIP);
    expect((await set({ from: 1, to: 5 })).text).toContain(said);
    expect((await set({ want: ANTHEM, free: "File:Mila Rodino.ogg" })).text).toContain(said);
    const removed = (await set({ remove: true })).text;
    expect(removed).toContain(said);
    expect(removed).not.toContain("Restore");
  });

  it("a wait alone, and an audio question with nothing in it", async () => {
    const { set, question } = await setting();
    await set({ type: "video", want: "The goal", place: "answer" });
    expect((await set({ remove: true, place: "answer" })).text).toBe("The person is no longer asked for this file. The person can undo this in Quizmage for 7 days: with Restore in the assistant's list of what was done.");
    expect(question().answerWanted).toBeUndefined();
    expect(question().kind).toBe("text");
    const { workspace, quizId, questionId } = await setting();
    const empty = fakeWorkspace({ quizzes: [setQuestionKind(workspace.quiz(quizId), questionId, "audio")] });
    expect((await call(empty, "set_media", { quizId, questionId, remove: true })).text).toBe("The question is a text question now. The person can undo this in Quizmage for 7 days: with Restore in the assistant's list of what was done.");
  });

  it("refuses where there is none, and leaves pictures to update_question", async () => {
    const { set, workspace } = await setting();
    expect(refusalOf(await set({ remove: true }))).toBe("Nothing was changed: the question has no audio or video there and waits for none.");
    const picture = await setting({}, { id: "cat", type: "image", mime: "image/png", name: "cat.png", bytes: 5 });
    expect(refusalOf(await picture.set({ remove: true }))).toBe("Nothing was changed: this file is a picture. Take it off with update_question: `clear` with \"picture\" or \"answerPicture\".");
    expect(workspace.writes).toBe(0);
    const busy = await setting({ refuses: "busy" }, CLIP);
    expect(refusalOf(await busy.set({ remove: true }))).toContain("a game is being played");
  });
});

describe("update_question points here for clips", () => {
  it("in its two refusals and in its description", async () => {
    const { workspace, quizId, questionId } = await setting({}, CLIP);
    expect(refusalOf(await call(workspace, "update_question", { quizId, questionId, clear: ["picture"] }))).toContain("set_media with `remove`");
    expect(refusalOf(await call(workspace, "update_question", { quizId, questionId, picture: "Eiffel Tower" }))).toContain("set_media with `remove`");
    await call(workspace, "set_media", { quizId, questionId, remove: true });
    expect((await call(workspace, "update_question", { quizId, questionId, picture: "Eiffel Tower" })).ok).toBe(true);
  });
});

