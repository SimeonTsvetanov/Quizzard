// @vitest-environment jsdom
// What the library keeps and drops beside a quiz (screens/library-moves.ts; the legal review of 0.80.0, points 1 and 7): the
// copy of a quiz that came from a file waits for the person's tap like the quiz itself — nothing is downloaded for it
// either —, no quiz the person still has loses that wait, and a deleted quiz takes with it the changes an assistant made
// to it that could still be taken back, with the beta switch on or off; a week ends them on both kinds of device.
import { type MediaEntry, type Quiz, editQuestion, setQuestionKind } from "@simeonts/quizzard-quiz-core";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UNDO_KEPT_MS, purgeUndos, takeQuizUndos } from "../src/agent/agent-kept.ts";
import { type AgentState, createAgentState, startAgentSession } from "../src/agent/session.ts";
import { mountUndos } from "../src/agent/undos.ts";
import { freeName } from "../src/app/library-load.ts";
import { openQuizFile } from "../src/quizfile/open.ts";
import { buildQuizFile } from "../src/quizfile/write.ts";
import { duplicate, remove } from "../src/screens/library-moves.ts";
import { type InboxStore, type KeptUndo, inboxStore } from "../src/storage/agent-inbox.ts";
import { AGENT_UNDOS_KEY } from "../src/storage/agent-switch.ts";
import { CLIPS_ASK_KEY, askBeforeClips, waitsForTap } from "../src/storage/clip-consent.ts";
import { takeGame } from "../src/storage/game.ts";
import type { QuizSummary } from "../src/storage/store.ts";
import { queueOf } from "../src/wanted/queue.ts";
import { pubNight } from "./agent-app.ts";
import { stubDialogs } from "./agent-remote-door.ts";
import { type ClipsApp, clipsApp, commonsWith, free, questionIds, tenSeconds, waitingQuiz } from "./clips-app.ts";
import { OGG_SOUND } from "./wikimedia.ts";

vi.mock("../src/media/clip.ts", async () => ({ prepareClip: (await import("./clip-files.ts")).tried }));

stubDialogs();
afterEach(() => { vi.unstubAllGlobals(); });

const services = { freeName, takeGame };
const SONG: MediaEntry = { id: "song", type: "audio", mime: "audio/mpeg", name: "Song.mp3", bytes: 160_000, seconds: 10 };

/** The library's line of a stored quiz. */
async function lineOf({ fake }: ClipsApp, quizId: string): Promise<QuizSummary> {
  const line = (await fake.store.list()).find((one) => one.id === quizId);
  if (!line) throw new Error("no such quiz in the library");
  return line;
}

const prefsOf = (app: ClipsApp): ClipsApp["fake"]["app"]["context"]["storage"]["prefs"] => app.fake.app.context.storage.prefs;

describe("the wait for the person's tap before free clips are downloaded (legal review, point 1)", () => {
  it("is handed on to a copy of the quiz: opening the copy downloads nothing", async () => {
    const app = clipsApp();
    const asked = await commonsWith({ "File:A.ogg": OGG_SOUND });
    const quiz = await waitingQuiz(app, [free("A.ogg")]);
    askBeforeClips(prefsOf(app), quiz.id); // as quizfile/open.ts does
    await duplicate(app.fake.app, await lineOf(app, quiz.id));
    const copy = (await app.fake.store.list()).find((one) => one.id !== quiz.id);
    if (!copy) throw new Error("no copy");
    expect(app.fake.toasts.at(-1)?.message).toBe("Copied as “Pub night (copy)”");
    expect(waitsForTap(prefsOf(app), copy.id)).toBe(true);
    expect(waitsForTap(prefsOf(app), quiz.id)).toBe(true);
    // The copy is opened: its clip waits for the tap, and Wikimedia is not asked.
    const loaded = await app.fake.store.get(copy.id);
    if (!loaded.ok) throw new Error("no copy to open");
    const queue = queueOf(app.fake.app);
    const [questionId = ""] = questionIds(loaded.quiz);
    queue.fetchAll(loaded.quiz, new AbortController().signal);
    await vi.waitFor(() => { expect(queue.waitOf({ quizId: copy.id, questionId, place: "question" })).toBe("tap"); });
    expect(asked).toEqual([]);
  });

  it("is not made up for the copy of a quiz that never waited, or whose clips the person has asked for", async () => {
    const app = clipsApp();
    const quiz = await waitingQuiz(app, [free("A.ogg")]);
    await duplicate(app.fake.app, await lineOf(app, quiz.id));
    expect(prefsOf(app).get<unknown>(CLIPS_ASK_KEY, null)).toBeNull();
  });

  it("is kept for every quiz the person still has, however many came from files; only quizzes that are gone are forgotten", () => {
    const app = clipsApp();
    const prefs = prefsOf(app);
    const ids = Array.from({ length: 120 }, (_, index) => `quiz-${String(index)}`);
    for (const id of ids) askBeforeClips(prefs, id);
    expect(ids.every((id) => waitsForTap(prefs, id))).toBe(true);
    // The next quiz from a file knows the library: the first hundred quizzes were deleted meanwhile.
    askBeforeClips(prefs, "new", new Set([...ids.slice(100), "new"]));
    expect(prefs.get<readonly string[]>(CLIPS_ASK_KEY, [])).toEqual([...ids.slice(100), "new"]);
  });

  it("opening a quiz file forgets the quizzes that are no longer in the library, and none that is", async () => {
    const app = clipsApp();
    Object.assign(app.fake.app.view, { swept: new Set<string>() });
    Object.assign(app.fake.app, { open: () => undefined });
    const prefs = prefsOf(app);
    const mine = await waitingQuiz(app, [free("A.ogg")]);
    askBeforeClips(prefs, mine.id);
    askBeforeClips(prefs, "deleted-long-ago");
    const other = await waitingQuiz(app, [free("B.ogg")]);
    const file = buildQuizFile({ ...other, id: "from-a-file", name: "From a file" }, [], () => undefined, "quiz");
    if (!file) throw new Error("no quiz file");
    await openQuizFile(app.fake.app, file);
    expect(app.fake.toasts.map((toast) => toast.message)).toEqual(["“From a file” was added to your quizzes"]);
    expect(prefs.get<readonly string[]>(CLIPS_ASK_KEY, [])).toEqual([mine.id, "from-a-file"]);
  });

  it("goes with a deleted quiz, and comes back with the Undo of the delete", async () => {
    const app = clipsApp();
    const quiz = await waitingQuiz(app, [free("A.ogg")]);
    askBeforeClips(prefsOf(app), quiz.id);
    await remove(app.fake.app, await lineOf(app, quiz.id));
    expect(prefsOf(app).get<unknown>(CLIPS_ASK_KEY, null)).toBeNull();
    app.fake.toasts.at(-1)?.undo?.();
    await vi.waitFor(async () => { expect(await app.fake.store.list()).toHaveLength(1); });
    expect(waitsForTap(prefsOf(app), quiz.id)).toBe(true);
  });
});

/** A change as an assistant's `set_media` keeps it. */
const change = (id: string, quizId: string, at: number): KeptUndo => ({ id, at, quizId, quiz: "Pub night", what: "Audio removed", before: { id: "q1" }, place: "question", now: null, old: { id: "song" } });

interface WithChange extends ClipsApp {
  readonly quiz: Quiz;
  readonly store: InboxStore;
  readonly state: AgentState;
}

/** A creator with the assistant on, whose assistant took the song off a stored quiz's first question. */
async function withChange(store: InboxStore = inboxStore(new IDBFactory())): Promise<WithChange> {
  const app = clipsApp();
  const { fake, files } = app;
  const plain = pubNight(fake.env);
  const [questionId = ""] = questionIds(plain);
  const quiz = await fake.store.put(editQuestion(setQuestionKind(plain, questionId, "audio", fake.env), questionId, { media: { id: SONG.id } }), [SONG]);
  files.set(`${quiz.id}/${SONG.id}`, tenSeconds());
  const state = createAgentState(fake.app, services);
  await mountUndos(state, store);
  await startAgentSession(fake.app).run("set_media", { quizId: quiz.id, questionId, remove: true });
  await vi.waitFor(async () => { expect(await store.undos()).toHaveLength(1); });
  return { ...app, quiz, store, state };
}

describe("the changes an assistant made that can still be taken back (legal review, point 7)", () => {
  it("go with their quiz when it is deleted in the library, and come back with the Undo of the delete", async () => {
    const one = await withChange();
    const prefs = prefsOf(one);
    expect(prefs.get<unknown>(AGENT_UNDOS_KEY, null)).toBe(true);
    await remove(one.fake.app, await lineOf(one, one.quiz.id));
    expect(one.state.undos).toEqual([]);
    await vi.waitFor(async () => { expect(await one.store.undos()).toEqual([]); });
    expect(prefs.get<unknown>(AGENT_UNDOS_KEY, null)).toBeNull();
    one.fake.toasts.at(-1)?.undo?.();
    await vi.waitFor(async () => { expect(await one.fake.store.list()).toHaveLength(1); });
    expect(one.state.undos).toMatchObject([{ quizId: one.quiz.id, what: "Audio removed", old: { id: "song" } }]);
    await vi.waitFor(async () => { expect(await one.store.undos()).toHaveLength(1); });
    expect(prefs.get<unknown>(AGENT_UNDOS_KEY, null)).toBe(true);
  });

  it("go with their quiz when the assistant itself deletes it", async () => {
    const one = await withChange();
    const answer = await one.state.session?.run("remove_item", { quizId: one.quiz.id, what: "quiz" });
    expect(answer?.ok).toBe(true);
    expect(one.state.undos).toEqual([]);
    await vi.waitFor(async () => { expect(await one.store.undos()).toEqual([]); });
    one.fake.toasts.at(-1)?.undo?.();
    await vi.waitFor(async () => { expect(await one.fake.store.list()).toHaveLength(1); });
    expect(one.state.undos).toHaveLength(1);
  });

  it("with the beta switch off: the deleted quiz's go, the other quizzes' stay, and Undo puts them back", async () => {
    const app = clipsApp();
    const store = inboxStore(new IDBFactory());
    const [first, second] = [await app.fake.store.put(pubNight(app.fake.env, "First"), []), await app.fake.store.put(pubNight(app.fake.env, "Second"), [])];
    const now = Date.now();
    await store.keepUndos([change("a", first.id, now - 3), change("b", second.id, now - 2), change("c", first.id, now - 1)]);
    const putBack = await takeQuizUndos(app.fake.app, first.id, store);
    expect((await store.undos()).map((one) => one.id)).toEqual(["b"]);
    expect(prefsOf(app).get<unknown>(AGENT_UNDOS_KEY, null)).toBe(true);
    putBack();
    await vi.waitFor(async () => { expect((await store.undos()).map((one) => one.id)).toEqual(["a", "b", "c"]); });
    // The last quiz with a change: nothing is left to keep, and the device no longer asks for this code.
    await takeQuizUndos(app.fake.app, first.id, store);
    await takeQuizUndos(app.fake.app, second.id, store);
    expect(await store.undos()).toEqual([]);
    expect(prefsOf(app).get<unknown>(AGENT_UNDOS_KEY, null)).toBeNull();
  });

  it("with the beta switch off: a week ends them when the Quiz creator opens, and so does a quiz that is gone", async () => {
    const app = clipsApp();
    const store = inboxStore(new IDBFactory());
    const quiz = await app.fake.store.put(pubNight(app.fake.env), []);
    const now = Date.now();
    prefsOf(app).set(AGENT_UNDOS_KEY, true);
    await store.keepUndos([change("old", quiz.id, now - UNDO_KEPT_MS - 1), change("gone", "a-deleted-quiz", now - 5), change("fresh", quiz.id, now - 4)]);
    await purgeUndos(app.fake.app, store, now);
    expect((await store.undos()).map((one) => one.id)).toEqual(["fresh"]);
    expect(prefsOf(app).get<unknown>(AGENT_UNDOS_KEY, null)).toBe(true);
    await purgeUndos(app.fake.app, store, now + UNDO_KEPT_MS);
    expect(await store.undos()).toEqual([]);
    expect(prefsOf(app).get<unknown>(AGENT_UNDOS_KEY, null)).toBeNull();
  });

  it("a library that cannot be read drops no change for its quiz", async () => {
    const app = clipsApp();
    const store = inboxStore(new IDBFactory());
    const now = Date.now();
    await store.keepUndos([change("a", "some-quiz", now - 1)]);
    vi.spyOn(app.fake.store, "list").mockRejectedValue(new Error("storage refused"));
    await purgeUndos(app.fake.app, store, now);
    expect(await store.undos()).toHaveLength(1);
  });

  it("with the switch on, a mount drops the changes of quizzes that are gone as well", async () => {
    const factory = new IDBFactory();
    const one = await withChange(inboxStore(factory));
    await one.store.keepUndos([...(await one.store.undos()), change("gone", "a-deleted-quiz", Date.now())]);
    const again = createAgentState(one.fake.app, services);
    await mountUndos(again, inboxStore(factory));
    expect(again.undos.map((undo) => undo.quizId)).toEqual([one.quiz.id]);
    await vi.waitFor(async () => { expect(await inboxStore(factory).undos()).toHaveLength(1); });
  });
});
