// The creator's real workspace for the assistant's tools (agent/workspace.ts, write.ts; agents PLAN AG-02): the open
// quiz changes through the screen's state and is drawn, any other through the store with its files' descriptions,
// pictures come first or nothing changes, a game is never touched, the person is asked in the app's own words and
// gets the Undo a tap would, and what they typed meanwhile is kept.
import { type MediaEntry, type Quiz, deleteQuestion, deleteRound, editQuestion, renameQuiz, touch } from "@simeonts/quizzard-quiz-core";
import type { PendingPicture } from "@simeonts/quizzard-quiz-core/draft";
import { describe, expect, it } from "vitest";
import { type CallWorkspace, createWorkspace } from "../src/agent/workspace.ts";
import { freeName } from "../src/app/library-load.ts";
import { AGENT_WORDS } from "../src/i18n/agent.ts";
import type { PictureOutcome } from "../src/screens/ai/pictures.ts";
import { takeGame } from "../src/storage/game.ts";
import { type FakeApp, fakeApp, openOn, pubNight } from "./agent-app.ts";

const PICTURE: PendingPicture = { id: "pic-1", ref: { from: "file", title: "File:Paris.jpg" }, path: "picture", place: { round: 1, question: 1 } };
const FETCHED: PictureOutcome = { ok: true, issues: [], entries: [{ id: "pic-1", type: "image", mime: "image/jpeg", name: "Paris.jpg", bytes: 3, width: 4, height: 3 }], files: new Map([["pic-1", new Blob(["abc"], { type: "image/jpeg" })]]) };

/** What a test's own fetcher is handed: the pictures and the signal that stops the fetch. */
type Fetcher = (list: readonly PendingPicture[], signal: AbortSignal) => Promise<PictureOutcome>;

/** A workspace over a fake creator; `stop()` ends its session, `pictures` is what fetching gives (or does). */
function setUp(pictures: PictureOutcome | Fetcher = FETCHED, waits: { readonly confirm?: number; readonly pictures?: number } = {}): {
  readonly fake: FakeApp; readonly workspace: CallWorkspace; readonly stop: () => void; readonly fetched: PendingPicture[][]; readonly disconnects: () => number;
} {
  const fake = fakeApp();
  const session = new AbortController();
  const fetched: PendingPicture[][] = [];
  let disconnects = 0;
  const workspace = createWorkspace(fake.app, {
    services: { freeName, takeGame }, keeper: fake.keeper, words: () => AGENT_WORDS.en, isStopped: () => session.signal.aborted, signal: session.signal, now: () => "2026-12-23T12:00:00.000Z", waits,
    disconnect: () => { disconnects += 1; },
    fetch: (list, _used, signal) => {
      fetched.push([...list]);
      return typeof pictures === "function" ? pictures(list, signal) : Promise.resolve(pictures);
    },
  });
  return { fake, workspace, stop: () => { session.abort(); }, fetched, disconnects: () => disconnects };
}

/** A fetch that never answers and does not listen to its signal either. */
const NEVER: Fetcher = () => new Promise<PictureOutcome>(() => undefined);
/** The ids of a quiz's stored files. */
const filesOf = async (fake: FakeApp, quizId: string): Promise<string[]> => [...(await fake.store.media(quizId)).keys()];

describe("reading", () => {
  it("lists every quiz, the open one as the screen holds it", async () => {
    const { fake, workspace } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    await fake.store.put(pubNight(fake.env, "Music night"), []);
    await openOn(fake, { screen: "quiz", quiz: quiz.id });
    fake.app.change(renameQuiz(quiz, "Typed a moment ago"));
    const list = await workspace.list();
    expect(list.map((line) => [line.name, line.isOpen, line.questions])).toEqual([["Music night", false, 2], ["Typed a moment ago", true, 2]]);
    expect((await workspace.read(quiz.id))?.quiz.name).toBe("Typed a moment ago");
    expect(await workspace.read("no such quiz")).toBeUndefined();
    expect(workspace.nameOf(quiz.id)).toBe("Typed a moment ago");
  });

  it("does not take a sample being played for one of the person's quizzes", async () => {
    const { fake, workspace } = setUp();
    const sample = pubNight(fake.env, "Sample");
    fake.app.current = { quiz: sample, media: [] };
    fake.app.route = { screen: "sample", quiz: sample.id };
    expect(await workspace.read(sample.id)).toBeUndefined();
  });
});

describe("changing the open quiz", () => {
  it("goes through the screen's state, is drawn, and gives the Undo a tap would after a question is removed", async () => {
    const { fake, workspace } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    await openOn(fake, { screen: "quiz", quiz: quiz.id });
    const read = await workspace.read(quiz.id);
    const first = read?.quiz.rounds[0]?.questions[0]?.id ?? "";
    expect(await workspace.replace(deleteQuestion(read?.quiz ?? quiz, first))).toEqual({ ok: true });
    expect(fake.app.current?.quiz.rounds[0]?.questions).toHaveLength(1);
    expect(fake.redraws).toBe(1);
    expect(fake.toasts.map((toast) => toast.message)).toEqual(["Question 1 deleted"]);
    fake.toasts[0]?.undo?.();
    expect(fake.app.current?.quiz.rounds[0]?.questions.map((question) => question.id)).toEqual(read?.quiz.rounds[0]?.questions.map((question) => question.id));
  });

  it("offers Undo after a round too, and none after any other change", async () => {
    const { fake, workspace } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    await openOn(fake, { screen: "round", quiz: quiz.id, round: quiz.rounds[0]?.id ?? "" });
    await workspace.read(quiz.id);
    await workspace.replace(renameQuiz(quiz, "Renamed by the tool"));
    expect(fake.toasts).toEqual([]);
    const read = await workspace.read(quiz.id);
    await workspace.replace(deleteRound(read?.quiz ?? quiz, quiz.rounds[0]?.id ?? ""));
    expect(fake.toasts.map((toast) => toast.message)).toEqual(["“History” deleted"]);
    fake.toasts[0]?.undo?.();
    expect(fake.app.current?.quiz.rounds.map((round) => round.name)).toEqual(["History"]);
    expect(fake.app.current?.quiz.name).toBe("Renamed by the tool");
  });

  it("keeps what the person typed while the pictures were fetched, and refuses when both changed the same question", async () => {
    const { fake, workspace } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    await openOn(fake, { screen: "editor", quiz: quiz.id, question: quiz.rounds[0]?.questions[0]?.id ?? "" });
    const [first, second] = (quiz.rounds[0]?.questions ?? []).map((question) => question.id);
    const read = await workspace.read(quiz.id);
    const next = touch(editQuestion(read?.quiz ?? quiz, second ?? "", { prompt: "From the tool" }), workspace.now());
    fake.app.change(editQuestion(fake.app.current?.quiz ?? quiz, first ?? "", { prompt: "Typed meanwhile" }));
    expect(await workspace.replace(next, [PICTURE])).toEqual({ ok: true });
    expect(fake.app.current?.quiz.rounds[0]?.questions.map((question) => question.prompt)).toEqual(["Typed meanwhile", "From the tool"]);
    expect(fake.app.current?.media.map((entry) => entry.id)).toEqual(["pic-1"]);
    expect([...(await fake.store.media(quiz.id)).keys()]).toEqual(["pic-1"]);

    const again = await workspace.read(quiz.id);
    fake.app.change(editQuestion(fake.app.current?.quiz ?? quiz, first ?? "", { prompt: "Typed again" }));
    expect(await workspace.replace(editQuestion(again?.quiz ?? quiz, first ?? "", { prompt: "The tool's words" }))).toEqual({ ok: false, reason: "busy" });
    expect(fake.app.current?.quiz.rounds[0]?.questions[0]?.prompt).toBe("Typed again");
    expect(workspace.note).toBe("busy");
  });

  it("is refused while its game is on, and nothing is drawn", async () => {
    const { fake, workspace } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    await openOn(fake, { screen: "play", quiz: quiz.id });
    await workspace.read(quiz.id);
    expect(await workspace.replace(renameQuiz(quiz, "During the game"))).toEqual({ ok: false, reason: "busy" });
    expect(await workspace.remove(quiz.id)).toEqual({ ok: false, reason: "busy" });
    expect([fake.app.current?.quiz.name, fake.redraws, fake.asked.length]).toEqual(["Pub night", 0, 0]);
    // Nobody is asked over a game: "busy", never the person's "no".
    expect(await workspace.confirm({ what: "quiz", quizId: quiz.id })).toBe("busy");
    expect(await workspace.open({ quizId: quiz.id })).toBe(false);
  });
});

describe("changing a quiz that is not open", () => {
  it("writes the store and keeps the descriptions of its files; the library on show is drawn again", async () => {
    const { fake, workspace } = setUp();
    const entry = { id: "old", type: "image", mime: "image/png", name: "old.png", bytes: 1, width: 1, height: 1 } as const;
    const quiz = await fake.store.put(pubNight(fake.env), [entry]);
    const read = await workspace.read(quiz.id);
    expect(await workspace.replace(renameQuiz(read?.quiz ?? quiz, "Renamed"), [PICTURE])).toEqual({ ok: true });
    const stored = await fake.store.get(quiz.id);
    expect(stored.ok && [stored.quiz.name, stored.media.map((one) => one.id)]).toEqual(["Renamed", ["old", "pic-1"]]);
    expect((await fake.store.list()).map((line) => line.name)).toEqual(["Renamed"]);
    expect(Array.isArray(fake.app.library)).toBe(true);
    expect(fake.redraws).toBe(1);
    expect(fake.app.current).toBeNull();
  });

  it("says gone when the quiz is no longer there", async () => {
    const { fake, workspace } = setUp();
    expect(await workspace.replace(pubNight(fake.env))).toEqual({ ok: false, reason: "gone" });
  });

  it("gives the Undo a tap would after a question is removed (SPEC R2), and Undo puts it back in the store at its place", async () => {
    const { fake, workspace } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const read = await workspace.read(quiz.id);
    const ids = quiz.rounds[0]?.questions.map((question) => question.id) ?? [];
    expect(await workspace.replace(deleteQuestion(read?.quiz ?? quiz, ids[0] ?? ""))).toEqual({ ok: true });
    expect(fake.toasts.map((toast) => [toast.message, toast.undo !== undefined])).toEqual([["Question 1 deleted", true]]);
    // Meanwhile the assistant renames the quiz: Undo works on the quiz as it is by then.
    const again = await workspace.read(quiz.id);
    await workspace.replace(renameQuiz(again?.quiz ?? quiz, "Renamed since"));
    fake.toasts[0]?.undo?.();
    await expect.poll(async () => {
      const stored = await fake.store.get(quiz.id);
      return stored.ok ? [stored.quiz.name, stored.quiz.rounds[0]?.questions.map((question) => question.id)] : null;
    }).toEqual(["Renamed since", ids]);
    await expect.poll(() => fake.toasts.at(-1)?.message).toBe("Undone");
    expect(fake.app.current).toBeNull();
  });

  it("gives that Undo after a round too; pressed once the quiz is open, it puts the round back on the screen", async () => {
    const { fake, workspace } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const read = await workspace.read(quiz.id);
    expect(await workspace.replace(deleteRound(read?.quiz ?? quiz, quiz.rounds[0]?.id ?? ""))).toEqual({ ok: true });
    expect(fake.toasts.map((toast) => toast.message)).toEqual(["“History” deleted"]);
    const stored = await fake.store.get(quiz.id);
    expect(stored.ok && stored.quiz.rounds).toEqual([]);
    await openOn(fake, { screen: "quiz", quiz: quiz.id });
    fake.toasts[0]?.undo?.();
    await expect.poll(() => fake.app.current?.quiz.rounds.map((round) => round.name)).toEqual(["History"]);
    // No other change offers one.
    const after = await workspace.read(quiz.id);
    await workspace.replace(renameQuiz(after?.quiz ?? quiz, "Renamed"));
    expect(fake.toasts.filter((toast) => toast.undo !== undefined)).toHaveLength(1);
  });

  it("reads a quiz that was closed a moment ago as it was typed, not as the store still has it", async () => {
    const { fake, workspace } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    await openOn(fake, { screen: "quiz", quiz: quiz.id });
    fake.app.change(renameQuiz(quiz, "Typed, not written yet"));
    // The person leaves for the library before the saver wrote.
    fake.app.current = null;
    fake.app.route = { screen: "library" };
    expect((await workspace.read(quiz.id))?.quiz.name).toBe("Typed, not written yet");
  });
});

describe("a quiz opened while the tool was at work", () => {
  it("takes the change on the screen when the move to it was on its way", async () => {
    const { fake, workspace } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const read = await workspace.read(quiz.id);
    // The move lands when it is waited for: before that the creator still shows the library.
    Object.assign(fake.app, {
      shown: () => {
        fake.app.current = { quiz, media: [] };
        fake.app.route = { screen: "quiz", quiz: quiz.id };
        return Promise.resolve();
      },
    });
    expect(await workspace.replace(deleteQuestion(read?.quiz ?? quiz, quiz.rounds[0]?.questions[0]?.id ?? ""))).toEqual({ ok: true });
    expect(fake.app.current?.quiz.rounds[0]?.questions).toHaveLength(1);
    expect(fake.redraws).toBe(1);
  });

  /** Opens the quiz in the moment the tool's write starts, with what the person did there at once. */
  function openDuringWrite(fake: FakeApp, quizId: string, typed: (quiz: Quiz) => Quiz): void {
    const put = fake.store.put.bind(fake.store);
    Object.assign(fake.store, {
      put: async (next: Quiz, media?: readonly MediaEntry[]) => {
        await openOn(fake, { screen: "quiz", quiz: quizId });
        Object.assign(fake.app.media, { quizId });
        const open = fake.app.current;
        if (open) fake.app.change(typed(open.quiz), [...open.media, OWN]);
        return put(next, media);
      },
    });
  }
  const OWN: MediaEntry = { id: "own", type: "image", mime: "image/png", name: "own.png", bytes: 1, width: 1, height: 1 };

  it("puts both changes together: the person's words and files stay, the tool's come in, and its files are on the screen", async () => {
    const { fake, workspace } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const [first, second] = (quiz.rounds[0]?.questions ?? []).map((question) => question.id);
    const read = await workspace.read(quiz.id);
    openDuringWrite(fake, quiz.id, (open) => editQuestion(open, first ?? "", { prompt: "Typed meanwhile" }));
    expect(await workspace.replace(editQuestion(read?.quiz ?? quiz, second ?? "", { prompt: "From the tool" }), [PICTURE])).toEqual({ ok: true });
    expect(fake.app.current?.quiz.rounds[0]?.questions.map((question) => question.prompt)).toEqual(["Typed meanwhile", "From the tool"]);
    expect(fake.app.current?.media.map((entry) => entry.id)).toEqual(["own", "pic-1"]);
    expect((fake.app.media as unknown as { added: string[] }).added).toEqual(["pic-1"]);
    expect(fake.redraws).toBeGreaterThan(0);
  });

  it("refuses when both changed the same question: the screen and the store keep the person's quiz, and the tool's files go", async () => {
    const { fake, workspace } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const first = quiz.rounds[0]?.questions[0]?.id ?? "";
    const read = await workspace.read(quiz.id);
    openDuringWrite(fake, quiz.id, (open) => editQuestion(open, first, { prompt: "Typed meanwhile" }));
    expect(await workspace.replace(editQuestion(read?.quiz ?? quiz, first, { prompt: "From the tool" }), [PICTURE])).toEqual({ ok: false, reason: "busy" });
    expect(fake.app.current?.quiz.rounds[0]?.questions[0]?.prompt).toBe("Typed meanwhile");
    const stored = await fake.store.get(quiz.id);
    expect(stored.ok && [stored.quiz.rounds[0]?.questions[0]?.prompt, stored.media.map((entry) => entry.id)]).toEqual(["Typed meanwhile", ["own"]]);
    expect(await filesOf(fake, quiz.id)).toEqual([]);
    expect(workspace.note).toBe("busy");
  });
});

describe("a change to the question the person is writing in", () => {
  it("is refused while their cursor is in its editor: the fields hold the old words and would write them back", async () => {
    const { fake, workspace } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const [first, second] = (quiz.rounds[0]?.questions ?? []).map((question) => question.id);
    await openOn(fake, { screen: "editor", quiz: quiz.id, question: first ?? "" });
    fake.inField = true;
    const read = await workspace.read(quiz.id);
    expect(await workspace.replace(editQuestion(read?.quiz ?? quiz, first ?? "", { prompt: "The tool's words" }))).toEqual({ ok: false, reason: "busy" });
    expect(await workspace.replace(deleteQuestion(read?.quiz ?? quiz, first ?? ""))).toEqual({ ok: false, reason: "busy" });
    expect([fake.app.current?.quiz.rounds[0]?.questions[0]?.prompt, fake.redraws, workspace.note]).toEqual(["Which river flows through Paris?", 0, "busy"]);
    // Another question of the same quiz, and the same question once the field is left, are changed.
    expect(await workspace.replace(editQuestion(read?.quiz ?? quiz, second ?? "", { prompt: "Changed beside it" }))).toEqual({ ok: true });
    fake.inField = false;
    const again = await workspace.read(quiz.id);
    expect(await workspace.replace(editQuestion(again?.quiz ?? quiz, first ?? "", { prompt: "The tool's words" }))).toEqual({ ok: true });
    expect(fake.app.current?.quiz.rounds[0]?.questions.map((question) => question.prompt)).toEqual(["The tool's words", "Changed beside it"]);
  });
});

describe("pictures and a quiz that goes or refuses", () => {
  it("stores no file for a quiz that was deleted while its pictures were fetched", async () => {
    // The person deletes the quiz while the fetch is on its way.
    const meanwhile: { run: () => Promise<void> } = { run: () => Promise.resolve() };
    const { fake, workspace } = setUp(async () => {
      await meanwhile.run();
      return FETCHED;
    });
    const quiz = await fake.store.put(pubNight(fake.env), []);
    meanwhile.run = () => fake.store.delete(quiz.id);
    await workspace.read(quiz.id);
    expect(await workspace.replace(renameQuiz(quiz, "With a picture"), [PICTURE])).toEqual({ ok: false, reason: "gone" });
    expect(await filesOf(fake, quiz.id)).toEqual([]);
  });

  it("takes the stored files back whenever the change is refused after them", async () => {
    const { fake, workspace, stop } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const first = quiz.rounds[0]?.questions[0]?.id ?? "";
    await openOn(fake, { screen: "quiz", quiz: quiz.id });
    // Both changed the same question.
    const read = await workspace.read(quiz.id);
    fake.app.change(editQuestion(fake.app.current?.quiz ?? quiz, first, { prompt: "Typed" }));
    expect(await workspace.replace(editQuestion(read?.quiz ?? quiz, first, { prompt: "The tool's" }), [PICTURE])).toEqual({ ok: false, reason: "busy" });
    expect(await filesOf(fake, quiz.id)).toEqual([]);
    // The session ended while the files were written.
    const again = await workspace.read(quiz.id);
    const putMedia = fake.store.putMedia.bind(fake.store);
    Object.assign(fake.store, { putMedia: async (...given: Parameters<typeof putMedia>) => { await putMedia(...given); stop(); } });
    expect(await workspace.replace(renameQuiz(again?.quiz ?? quiz, "After the end"), [PICTURE])).toEqual({ ok: false, reason: "busy" });
    expect(await filesOf(fake, quiz.id)).toEqual([]);
    expect(fake.app.current?.media).toEqual([]);
  });
});

describe("a fetch of pictures that does not end", () => {
  it("is given up after the workspace's wait, and says so: nothing is changed", async () => {
    const { fake, workspace } = setUp(NEVER, { pictures: 20 });
    const quiz = await fake.store.put(pubNight(fake.env), []);
    await workspace.read(quiz.id);
    expect(await workspace.replace(renameQuiz(quiz, "With a picture"), [PICTURE])).toEqual({ ok: false, reason: "slow" });
    expect(await workspace.create(pubNight(fake.env, "New"), [PICTURE])).toEqual({ ok: false, reason: "slow" });
    expect((await fake.store.list()).map((line) => line.name)).toEqual(["Pub night"]);
  });

  it("ends at once with the session — its signal reaches the fetch — and with the caller's own signal", async () => {
    const signals: AbortSignal[] = [];
    const { fake, workspace, stop } = setUp((_list, signal) => {
      signals.push(signal);
      return new Promise<PictureOutcome>(() => undefined);
    });
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const caller = new AbortController();
    workspace.begin(caller.signal);
    await workspace.read(quiz.id);
    const cancelled = workspace.replace(renameQuiz(quiz, "Cancelled"), [PICTURE]);
    await expect.poll(() => signals.length).toBe(1);
    caller.abort();
    expect(await cancelled).toEqual({ ok: false, reason: "busy" });
    workspace.begin();
    const waiting = workspace.replace(renameQuiz(quiz, "With a picture"), [PICTURE]);
    await expect.poll(() => signals.length).toBe(2);
    expect(signals[1]?.aborted).toBe(false);
    stop();
    expect(await waiting).toEqual({ ok: false, reason: "busy" });
    expect(signals.map((signal) => signal.aborted)).toEqual([true, true]);
    expect(fake.app.signal.aborted).toBe(false);
  });
});

describe("pictures that cannot be had", () => {
  const issue = { level: "error", path: "picture", code: "picture-not-found", values: { round: 1, question: 1, title: "File:Paris.jpg" } } as const;
  it.each([
    [{ ok: false, reason: "offline" }, { ok: false, reason: "offline" }],
    [{ ok: false, reason: "space" }, { ok: false, reason: "space" }],
    [{ ok: false, reason: "busy" }, { ok: false, reason: "busy" }],
    [{ ok: false, reason: "stopped" }, { ok: false, reason: "busy" }],
    [{ ok: true, entries: [], files: new Map(), issues: [issue] }, { ok: false, reason: "pictures", issues: [issue] }],
  ] as const)("%j changes nothing: %j", async (outcome, expected) => {
    const { fake, workspace, fetched } = setUp(outcome);
    const quiz = await fake.store.put(pubNight(fake.env), []);
    await workspace.read(quiz.id);
    expect(await workspace.replace(renameQuiz(quiz, "With a picture"), [PICTURE])).toEqual(expected);
    expect(await workspace.create(pubNight(fake.env, "New"), [PICTURE])).toEqual(expected);
    expect(fetched).toEqual([[PICTURE], [PICTURE]]);
    expect((await fake.store.list()).map((line) => line.name)).toEqual(["Pub night"]);
  });
});

describe("a new quiz", () => {
  it("is kept with its pictures under a name no other quiz has, and is not opened", async () => {
    const { fake, workspace } = setUp();
    await fake.store.put(pubNight(fake.env), []);
    const made = pubNight(fake.env);
    expect(await workspace.create(made, [PICTURE])).toEqual({ ok: true });
    const stored = await fake.store.get(made.id);
    expect(stored.ok && [stored.quiz.name, stored.media.map((entry) => entry.id)]).toEqual(["Pub night 2", ["pic-1"]]);
    expect([...(await fake.store.media(made.id)).keys()]).toEqual(["pic-1"]);
    expect([fake.app.current, fake.app.route.screen, workspace.nameOf(made.id)]).toEqual([null, "library", "Pub night 2"]);
  });
});

describe("asking the person", () => {
  it("asks in the app's own sheet, in words that say the assistant asks; no is noted", async () => {
    const { fake, workspace } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    expect(await workspace.confirm({ what: "round", quizId: quiz.id, roundId: quiz.rounds[0]?.id ?? "" })).toBe("yes");
    fake.answer = false;
    expect(await workspace.confirm({ what: "quiz", quizId: quiz.id })).toBe("no");
    expect(fake.asked).toMatchObject([
      { title: "The assistant wants to delete the round “History”", text: "The round and its 2 questions will be deleted.", confirm: "Delete round", danger: true },
      { title: "The assistant wants to delete the quiz “Pub night”", text: "Its rounds and questions will be deleted from this device.", confirm: "Delete quiz", danger: true },
    ]);
    expect(workspace.note).toBe("declined");
    workspace.begin();
    expect(workspace.note).toBeNull();
  });

  it("keeps a no for the session: the same thing is not asked about again, another thing is (SPEC R1)", async () => {
    const { fake, workspace } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const roundId = quiz.rounds[0]?.id ?? "";
    fake.answer = false;
    expect(await workspace.confirm({ what: "round", quizId: quiz.id, roundId })).toBe("no");
    expect(workspace.saidNo).toBe(true);
    fake.answer = true;
    workspace.begin();
    expect(await workspace.confirm({ what: "round", quizId: quiz.id, roundId })).toBe("no");
    expect([fake.asked.length, workspace.note, workspace.saidNo]).toEqual([1, "declined", false]);
    expect(await workspace.confirm({ what: "quiz", quizId: quiz.id })).toBe("yes");
    expect(fake.asked).toHaveLength(2);
  });

  it("has a third, quiet way out on the question: Disconnect the assistant, which ends the session", async () => {
    const { fake, workspace, disconnects } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    await workspace.confirm({ what: "quiz", quizId: quiz.id });
    expect(fake.asked[0]?.other?.label).toBe("Disconnect the assistant");
    fake.asked[0]?.other?.run();
    expect(disconnects()).toBe(1);
  });

  it("closes the question when nobody answers in time: nobody said no, and the same thing may be asked again", async () => {
    const { fake, workspace } = setUp(FETCHED, { confirm: 20 });
    const quiz = await fake.store.put(pubNight(fake.env), []);
    fake.answer = "later";
    expect(await workspace.confirm({ what: "quiz", quizId: quiz.id })).toBe("busy");
    expect([fake.asked[0]?.signal?.aborted, workspace.note, workspace.saidNo]).toEqual([true, "busy", false]);
    fake.answer = true;
    expect(await workspace.confirm({ what: "quiz", quizId: quiz.id })).toBe("yes");
  });

  it("closes the question at once when the session ends or the caller cancels, and asks nothing for a call that was cancelled", async () => {
    const { fake, workspace, stop } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    fake.answer = "later";
    const caller = new AbortController();
    workspace.begin(caller.signal);
    const cancelled = workspace.confirm({ what: "quiz", quizId: quiz.id });
    await expect.poll(() => fake.asked.length).toBe(1);
    caller.abort();
    expect(await cancelled).toBe("busy");
    expect(await workspace.confirm({ what: "quiz", quizId: quiz.id })).toBe("busy");
    expect(fake.asked).toHaveLength(1);
    workspace.begin();
    const open = workspace.confirm({ what: "quiz", quizId: quiz.id });
    await expect.poll(() => fake.asked.length).toBe(2);
    stop();
    expect(await open).toBe("busy");
    expect(fake.asked.map((asked) => asked.signal?.aborted)).toEqual([true, true]);
  });

  it("asks nothing for a round or a quiz that is gone, or once the session ended", async () => {
    const { fake, workspace, stop } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    expect(await workspace.confirm({ what: "round", quizId: quiz.id, roundId: "gone" })).toBe("gone");
    expect(await workspace.confirm({ what: "quiz", quizId: "gone" })).toBe("gone");
    expect(workspace.note).toBeNull();
    stop();
    expect(await workspace.confirm({ what: "quiz", quizId: quiz.id })).toBe("busy");
    expect(workspace.note).toBe("busy");
    expect(fake.asked).toEqual([]);
    expect(await workspace.replace(renameQuiz(quiz, "After the end"))).toEqual({ ok: false, reason: "busy" });
    expect(await workspace.create(pubNight(fake.env, "After the end"))).toEqual({ ok: false, reason: "busy" });
    expect(await workspace.remove(quiz.id)).toEqual({ ok: false, reason: "busy" });
    expect(await workspace.open({ quizId: quiz.id })).toBe(false);
  });
});

describe("deleting a quiz", () => {
  it("deletes it with its game and offers the library's Undo, which brings both back", async () => {
    const { fake, workspace } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    fake.app.context.storage.prefs.set(`game.${quiz.id}`, { index: 3 });
    const keys = (): boolean => fake.app.context.storage.prefs.get<unknown>(`game.${quiz.id}`, null) !== null;
    expect(await workspace.remove(quiz.id)).toEqual({ ok: true });
    expect([await fake.store.list(), fake.toasts.map((toast) => toast.message)]).toEqual([[], ["“Pub night” deleted"]]);
    expect(await workspace.remove(quiz.id)).toEqual({ ok: false, reason: "gone" });
    fake.toasts[0]?.undo?.();
    await expect.poll(async () => (await fake.store.list()).map((line) => line.name)).toEqual(["Pub night"]);
    expect(keys()).toBe(true);
  });

  it("leaves the open quiz for the library first", async () => {
    const { fake, workspace } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    await openOn(fake, { screen: "quiz", quiz: quiz.id });
    expect(await workspace.remove(quiz.id)).toEqual({ ok: true });
    expect([fake.app.route.screen, fake.app.current, (await fake.store.list()).length]).toEqual(["library", null, 0]);
  });
});

describe("showing something", () => {
  it("opens the quiz, the round or the question with the creator's routes", async () => {
    const { fake, workspace } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    const round = quiz.rounds[0]?.id ?? "";
    const question = quiz.rounds[0]?.questions[1]?.id ?? "";
    expect(await workspace.open({ quizId: quiz.id })).toBe(true);
    expect(fake.app.route).toEqual({ screen: "quiz", quiz: quiz.id });
    expect(await workspace.open({ quizId: quiz.id, roundId: round })).toBe(true);
    expect(fake.app.route).toEqual({ screen: "round", quiz: quiz.id, round });
    expect(await workspace.open({ quizId: quiz.id, roundId: round, questionId: question })).toBe(true);
    expect(fake.app.route).toEqual({ screen: "editor", quiz: quiz.id, question });
  });

  it("says no when the app cannot change its screen, or the quiz is gone", async () => {
    const { fake, workspace } = setUp();
    const quiz = await fake.store.put(pubNight(fake.env), []);
    fake.canMove = false;
    expect(await workspace.open({ quizId: quiz.id })).toBe(false);
    expect(fake.app.route.screen).toBe("library");
    fake.canMove = true;
    expect(await workspace.open({ quizId: "gone" })).toBe(false);
  });
});

describe("what a tool leaves out", () => {
  it("is named in the app's language, the tiebreak in the quiz's", async () => {
    const { workspace } = setUp();
    expect([workspace.language, workspace.names.quiz, workspace.names.round(2), workspace.now()]).toEqual(["en", "New quiz", "Round 2", "2026-12-23T12:00:00.000Z"]);
    const tiebreak = (language: string): Promise<string> => workspace.names.tiebreak(language);
    expect(await tiebreak("bg")).not.toBe(await tiebreak("en"));
  });
});
