// @vitest-environment jsdom
// Taking an assistant's change of a question's file back (agent/undos.ts, wanted/clip-undo.ts; the reviews of 2026-12-24,
// B1 and A10): the Undo of the toast is gone in seconds, so each change is kept for a week in the assistant's own
// storage and listed in its sheet with "Restore" — after a reload and after "Disconnect" too — and the file the place
// had before stays on the device meanwhile: the sweep of a quiz's first opening skips it.
import { type MediaEntry, type Question, type Quiz, editQuestion, findQuestion, setQuestionKind } from "@simeonts/quizzard-quiz-core";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type AgentSession, type AgentState, createAgentState, startAgentSession } from "../src/agent/session.ts";
import { openAgentSheet } from "../src/agent/sheet.ts";
import { UNDO_KEPT_MS, mountUndos } from "../src/agent/undos.ts";
import { freeName } from "../src/app/library-load.ts";
import { openQuiz } from "../src/app/open-quiz.ts";
import { type InboxStore, inboxStore } from "../src/storage/agent-inbox.ts";
import { CLIPS_KEPT_KEY } from "../src/storage/clip-kept.ts";
import { takeGame } from "../src/storage/game.ts";
import { pubNight } from "./agent-app.ts";
import { stubDialogs } from "./agent-remote-door.ts";
import { type ClipsApp, clipsApp, commonsWith, questionIds, tenSeconds } from "./clips-app.ts";
import { OGG_SOUND } from "./wikimedia.ts";

vi.mock("../src/media/clip.ts", async () => ({ prepareClip: (await import("./clip-files.ts")).tried }));

stubDialogs();
afterEach(() => { vi.unstubAllGlobals(); });

const SONG: MediaEntry = { id: "song", type: "audio", mime: "audio/mpeg", name: "Song.mp3", bytes: 160_000, seconds: 10 };
const services = { freeName, takeGame };

interface Made extends ClipsApp {
  readonly state: AgentState;
  readonly session: AgentSession;
  readonly store: InboxStore;
  readonly quiz: Quiz;
  readonly questionId: string;
  readonly question: () => Promise<Question>;
  /** The files the sweep may not delete, by id. */
  readonly kept: () => Readonly<Record<string, number>>;
}

/** An assistant in a creator whose stored quiz plays a song in its first question. */
async function made(store: InboxStore = inboxStore(new IDBFactory())): Promise<Made> {
  const app = clipsApp();
  const { fake, files } = app;
  const plain = pubNight(fake.env);
  const [questionId = ""] = questionIds(plain);
  const quiz = await fake.store.put(editQuestion(setQuestionKind(plain, questionId, "audio", fake.env), questionId, { media: { id: SONG.id } }), [SONG]);
  files.set(`${quiz.id}/${SONG.id}`, tenSeconds());
  const state = createAgentState(fake.app, services);
  await mountUndos(state, store);
  const session = startAgentSession(fake.app);
  const question = async (): Promise<Question> => {
    await fake.app.saver.flush();
    const loaded = await fake.store.get(quiz.id);
    const found = loaded.ok ? findQuestion(loaded.quiz, questionId)?.question : undefined;
    if (!found) throw new Error("no question");
    return found;
  };
  return { ...app, state, session, store, quiz, questionId, question, kept: () => fake.app.context.storage.prefs.get<Record<string, number>>(CLIPS_KEPT_KEY, {}) };
}

const takeOff = (one: Made) => one.session.run("set_media", { quizId: one.quiz.id, questionId: one.questionId, remove: true });

/** The first opening of the quiz in a visit, with its sweep (app/open-quiz.ts). */
async function firstOpening({ fake, quiz }: Made): Promise<void> {
  Object.assign(fake.app.media, { hold: () => undefined });
  Object.assign(fake.app.view, { swept: new Set<string>(), lastRound: null });
  fake.app.current = null;
  expect(await openQuiz(fake.app, quiz.id)).toBe(true);
}

describe("a change an assistant made to a question's file (review B1)", () => {
  it("is kept beyond its toast: listed in the sheet with Restore, which gives the clip back", async () => {
    const one = await made();
    expect((await takeOff(one)).text).toContain("for 7 days");
    expect(await one.question()).toMatchObject({ kind: "text" });
    expect(one.state.undos).toMatchObject([{ quizId: one.quiz.id, quiz: "Pub night", what: "Audio removed", place: "question", now: null, old: { id: "song" } }]);
    // A later toast took the Undo's place, as every toast does.
    one.fake.app.context.shell.toast("Something else");
    openAgentSheet(one.state);
    const button = one.fake.app.host.querySelector<HTMLButtonElement>("[data-agent-restore]");
    expect(button?.textContent).toBe("Restore");
    expect(one.fake.app.host.querySelector("[data-agent-undos]")?.textContent).toContain("Audio removed · Pub night");
    button?.click();
    await vi.waitFor(() => { expect(one.fake.toasts.at(-1)?.message).toBe("Restored"); });
    expect(await one.question()).toMatchObject({ kind: "audio", media: { id: "song" } });
    expect(one.state.undos).toEqual([]);
    expect(one.fake.app.host.querySelector("[data-agent-undos]")).toBeNull();
    expect(one.kept()).toEqual({});
    await vi.waitFor(async () => { expect(await one.store.undos()).toEqual([]); });
  });

  it("keeps the old file on the device: the quiz's next first opening does not sweep it away — until the week is over", async () => {
    const one = await made();
    await takeOff(one);
    expect(Object.keys(one.kept())).toEqual(["song"]);
    await firstOpening(one);
    expect(one.files.has(`${one.quiz.id}/song`)).toBe(true);
    expect(one.fake.app.current?.media.map((entry) => entry.id)).toEqual(["song"]);
    // A week later nothing holds it any more, on a device where the assistant's switch is off as well.
    const later = Date.now() + UNDO_KEPT_MS + 1;
    vi.spyOn(Date, "now").mockReturnValue(later);
    await firstOpening(one);
    expect(one.files.has(`${one.quiz.id}/song`)).toBe(false);
    expect(one.fake.app.current?.media).toEqual([]);
    vi.restoreAllMocks();
  });

  it("is there again after a reload, and after Disconnect and the end of the pair; a week later it is gone", async () => {
    const factory = new IDBFactory();
    const one = await made(inboxStore(factory));
    await takeOff(one);
    await vi.waitFor(async () => { expect(await one.store.undos()).toHaveLength(1); });
    one.session.stop();
    expect(one.state.undos).toHaveLength(1);
    await one.store.clear();
    expect(await inboxStore(factory).undos()).toHaveLength(1);
    // The reload: another creator on the same device, with the same quiz in its library (a change whose quiz is gone
    // would be dropped: library-keeps.test.ts).
    const again = clipsApp();
    await again.fake.store.put(one.quiz, []);
    const state = createAgentState(again.fake.app, services);
    await mountUndos(state, inboxStore(factory));
    expect(state.undos).toMatchObject([{ what: "Audio removed", old: { id: "song" } }]);
    const late = clipsApp();
    await late.fake.store.put(one.quiz, []);
    const lateState = createAgentState(late.fake.app, services);
    await mountUndos(lateState, inboxStore(factory), Date.now() + UNDO_KEPT_MS + 1);
    expect(lateState.undos).toEqual([]);
    await vi.waitFor(async () => { expect(await inboxStore(factory).undos()).toEqual([]); });
  });

  it("is forgotten when the toast's own Undo took it back", async () => {
    const one = await made();
    await takeOff(one);
    one.fake.toasts.at(-1)?.undo?.();
    await vi.waitFor(() => { expect(one.fake.toasts.at(-1)?.message).toBe("Undone"); });
    expect(one.state.undos).toEqual([]);
    expect(one.kept()).toEqual({});
  });
});

describe("an Undo that cannot give anything back (review A10)", () => {
  it("is not offered when the old clip's bytes cannot be read: the toast says what was done, and nothing is listed", async () => {
    const one = await made();
    one.files.clear();
    // The assistant is told the same: no Restore is promised where there is none.
    const { text } = await takeOff(one);
    expect(text).toContain("This cannot be undone: Quizmage could not read the file that was there before.");
    expect(text).not.toContain("7 days");
    expect(one.fake.toasts.map((toast) => [toast.message, toast.undo === undefined])).toEqual([["Audio removed", true]]);
    expect(one.state.undos).toEqual([]);
  });

  it("nor when a wanted file took the place of a picture that cannot be read, or a free clip that of a clip", async () => {
    const one = await made();
    const { fake, quiz, questionId } = one;
    await fake.store.put(editQuestion(setQuestionKind(quiz, questionId, "picture", fake.env), questionId, { media: { id: "cat" } }), [{ id: "cat", type: "image", mime: "image/png", name: "cat.png", bytes: 5 }]);
    const asked = await one.session.run("set_media", { quizId: quiz.id, questionId, type: "audio", want: "A cat" });
    expect(asked.text).toContain("The picture the question had was taken off it. This cannot be undone:");
    const two = await made();
    two.files.clear();
    await commonsWith({ "File:A.ogg": OGG_SOUND });
    const fetched = await two.session.run("set_media", { quizId: two.quiz.id, questionId: two.questionId, type: "audio", want: "A bird", free: "File:A.ogg" });
    expect(fetched.text).toContain("Fetched from Wikimedia Commons");
    expect(fetched.text).toContain("This cannot be undone:");
    expect(two.state.undos).toEqual([]);
  });

  it("says that nothing was undone when the place was changed since", async () => {
    const one = await made();
    await takeOff(one);
    const loaded = await one.fake.store.get(one.quiz.id);
    if (!loaded.ok) throw new Error("no quiz");
    await one.fake.store.put(editQuestion(setQuestionKind(loaded.quiz, one.questionId, "audio", one.fake.env), one.questionId, { media: { id: "other" } }), loaded.media);
    one.fake.toasts.at(-1)?.undo?.();
    await vi.waitFor(() => { expect(one.fake.toasts.at(-1)?.message).toBe("Nothing was undone: this place has changed since."); });
    expect(await one.question()).toMatchObject({ media: { id: "other" } });
  });
});
