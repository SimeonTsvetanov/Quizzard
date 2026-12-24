// @vitest-environment jsdom
// The queue of free clips (wanted/queue.ts, shelf.ts; agents media SPEC §6, PLAN MD-09): one at a time into a quiz that is
// open or only stored, never over a game; one that cannot be had is noted and the next is tried; Wikimedia asking to wait
// is tried three times; it stops with whoever asked and with the quiz.
import { type MediaEntry, type Quiz, editQuestion, renameQuiz } from "@simeonts/quizzard-quiz-core";
import { wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import { afterEach, describe, expect, it, vi } from "vitest";
import { inTurn } from "../src/app/in-turn.ts";
import { GAME_CHECK_MS, type Wait } from "../src/wanted/calm.ts";
import { RETRY_WAIT_MS, queueOf } from "../src/wanted/queue.ts";
import { shelfOf } from "../src/wanted/shelf.ts";
import { type ClipsApp, clipsApp, commonsWith, free, questionIds, tenSeconds, waitingQuiz } from "./clips-app.ts";
import { openOn } from "./agent-app.ts";
import { MP3_COPY, OGG_SOUND, commonsApi, failed } from "./wikimedia.ts";

vi.mock("../src/media/clip.ts", async () => ({ prepareClip: (await import("./clip-files.ts")).tried }));

afterEach(() => { vi.unstubAllGlobals(); });

const A = "File:A.ogg";
const B = "File:B.ogg";
const BOTH = { [A]: OGG_SOUND, [B]: OGG_SOUND };
const OWN = { type: "audio", what: "The opera part of Bohemian Rhapsody" } as const;

/** A wait that is over at once, and what it was asked for; `during` runs in each. */
function noWait(during: () => void = () => undefined): { readonly wait: Wait; readonly waited: number[] } {
  const waited: number[] = [];
  return { waited, wait: (ms) => { waited.push(ms); during(); return Promise.resolve(); } };
}

/** The quiz as it is stored now, once what the screen changed is written. */
async function stored({ fake }: ClipsApp, quizId: string): Promise<{ readonly quiz: Quiz; readonly media: readonly MediaEntry[] }> {
  await fake.app.saver.flush();
  const loaded = await fake.store.get(quizId);
  if (!loaded.ok) throw new Error("no quiz");
  return loaded;
}

/** The questions that have a clip, by their number from 0. */
const filled = (quiz: Quiz): number[] => quiz.rounds.flatMap((round) => round.questions).flatMap((question, index) => (question.media ? [index] : []));
const states = (quiz: Quiz): unknown[] => wantedFiles(quiz).map(({ wanted }) => wanted.freeState ?? (wanted.free ? "free" : "own"));
const signal = (): AbortSignal => new AbortController().signal;
const drained = ({ fake }: ClipsApp): Promise<void> => vi.waitFor(() => { expect(fake.held).toBe(0); });

describe("a quiz that is not open", () => {
  it("gets its free clips one after another; the person's own files are left alone", async () => {
    const app = clipsApp();
    const asked = await commonsWith(BOTH);
    const quiz = await waitingQuiz(app, [free("A.ogg"), OWN, free("B.ogg", { from: 2, to: 5 })]);
    queueOf(app.fake.app).fetchAll(quiz, signal());
    expect(app.fake.held).toBe(1);
    await drained(app);
    const now = await stored(app, quiz.id);
    expect(filled(now.quiz)).toEqual([0, 2]);
    expect(states(now.quiz)).toEqual(["own"]);
    expect(now.media.map((entry) => entry.source?.commons)).toEqual([A, B]);
    expect([...app.files.keys()]).toEqual(now.media.map((entry) => `${quiz.id}/${entry.id}`));
    // The second clip is not asked for before the first is in.
    expect(asked.map(({ url }) => url.href.split("?")[0])).toEqual(["https://commons.wikimedia.org/w/api.php", MP3_COPY, "https://commons.wikimedia.org/w/api.php", MP3_COPY]);
    expect(app.fake.toasts).toEqual([]);
  });

  it("opened while its clip is on the way gets it on the screen, beside what was typed there", async () => {
    const app = clipsApp();
    const quiz = await waitingQuiz(app, [free("A.ogg")]);
    const second = questionIds(quiz)[1] ?? "";
    let opening: Promise<void> | undefined;
    await commonsWith(BOTH, { "commons.wikimedia.org": (url, init) => {
      opening ??= openOn(app.fake, { screen: "quiz", quiz: quiz.id }).then(() => { app.fake.app.change(editQuestion(quiz, second, { prompt: "Typed by the person" })); });
      return commonsApi(BOTH)(url, init);
    } });
    queueOf(app.fake.app).fetchAll(quiz, signal());
    await drained(app);
    await opening;
    const now = app.fake.app.current;
    expect(now && filled(now.quiz)).toEqual([0]);
    expect(now?.quiz.rounds[0]?.questions[1]?.prompt).toBe("Typed by the person");
    expect(now?.media).toHaveLength(1);
    expect(app.draws()).toBeGreaterThan(0);
  });

  it("deleted meanwhile keeps nothing on the device", async () => {
    const app = clipsApp();
    const quiz = await waitingQuiz(app, [free("A.ogg"), free("B.ogg")]);
    let deleting: Promise<void> | undefined;
    await commonsWith(BOTH, { "commons.wikimedia.org": (url, init) => {
      deleting ??= app.fake.store.delete(quiz.id);
      return commonsApi(BOTH)(url, init);
    } });
    queueOf(app.fake.app).fetchAll(quiz, signal());
    await drained(app);
    await deleting;
    expect(app.files.size).toBe(0);
    expect((await app.fake.store.get(quiz.id)).ok).toBe(false);
  });

  it("is changed in turn with an assistant's own write: neither undoes the other", async () => {
    const app = clipsApp();
    const quiz = await waitingQuiz(app, [OWN]);
    const { app: creator, store } = app.fake;
    const slow = inTurn(creator, async () => {
      const read = await store.get(quiz.id);
      await Promise.resolve();
      if (read.ok) await store.put(renameQuiz(read.quiz, "Renamed"), read.media);
    });
    await shelfOf(creator, quiz.id).edit((now) => editQuestion(now, questionIds(now)[1] ?? "", { prompt: "New words" }));
    await slow;
    const now = await stored(app, quiz.id);
    expect([now.quiz.name, now.quiz.rounds[0]?.questions[1]?.prompt]).toEqual(["Renamed", "New words"]);
  });
});

describe("a clip that cannot be had", () => {
  it("is noted as the person's to add, and the next one is still fetched", async () => {
    const app = clipsApp();
    await commonsWith({ [B]: OGG_SOUND });
    const quiz = await waitingQuiz(app, [free("A.ogg"), free("B.ogg")]);
    queueOf(app.fake.app).fetchAll(quiz, signal());
    await drained(app);
    const now = await stored(app, quiz.id);
    expect(states(now.quiz)).toEqual(["not-found"]);
    expect(filled(now.quiz)).toEqual([1]);
  });

  it("because Wikimedia asks to wait is tried three times, five seconds apart, and then noted", async () => {
    const app = clipsApp();
    const asked = await commonsWith(BOTH, { "commons.wikimedia.org": () => new Response(null, { status: 429 }) });
    const quiz = await waitingQuiz(app, [free("A.ogg")]);
    const { wait, waited } = noWait();
    queueOf(app.fake.app, wait).fetchAll(quiz, signal());
    await drained(app);
    expect(waited).toEqual([RETRY_WAIT_MS, RETRY_WAIT_MS]);
    expect(asked).toHaveLength(3);
    expect(states((await stored(app, quiz.id)).quiz)).toEqual(["not-found"]);
  });

  it("without a connection is left as it was, and fetched when there is one again", async () => {
    const app = clipsApp();
    vi.stubGlobal("navigator", { onLine: false });
    await commonsWith(BOTH, { "commons.wikimedia.org": failed });
    const quiz = await waitingQuiz(app, [free("A.ogg")]);
    const queue = queueOf(app.fake.app);
    const [questionId = ""] = questionIds(quiz);
    queue.fetchAll(quiz, signal());
    expect(queue.isComing({ quizId: quiz.id, questionId, place: "question" })).toBe(true);
    await drained(app);
    expect(states((await stored(app, quiz.id)).quiz)).toEqual(["free"]);
    expect(queue.isComing({ quizId: quiz.id, questionId, place: "question" })).toBe(false);
    await commonsWith(BOTH);
    window.dispatchEvent(new Event("online"));
    expect(queue.isComing({ quizId: quiz.id, questionId, place: "question" })).toBe(true);
    await drained(app);
    expect(filled((await stored(app, quiz.id)).quiz)).toEqual([0]);
  });

  it("because the device is full is left as it was", async () => {
    const app = clipsApp();
    await commonsWith(BOTH);
    vi.spyOn(app.fake.store, "putMedia").mockRejectedValue(new DOMException("full", "QuotaExceededError"));
    const quiz = await waitingQuiz(app, [free("A.ogg")]);
    queueOf(app.fake.app).fetchAll(quiz, signal());
    await drained(app);
    expect(states((await stored(app, quiz.id)).quiz)).toEqual(["free"]);
  });

  it("because something broke does not stop the ones after it", async () => {
    const app = clipsApp();
    const said = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await commonsWith(BOTH);
    vi.spyOn(app.fake.store, "get").mockImplementationOnce(() => { throw new Error("broken"); });
    const quiz = await waitingQuiz(app, [free("A.ogg"), free("B.ogg")]);
    queueOf(app.fake.app).fetchAll(quiz, signal());
    await drained(app);
    expect(filled((await stored(app, quiz.id)).quiz)).toEqual([1]);
    expect(said).toHaveBeenCalledOnce();
    said.mockRestore();
  });
});

describe("a game on the stage", () => {
  it("is not disturbed: nothing is fetched before it ends", async () => {
    const app = clipsApp();
    const { fake } = app;
    const asked = await commonsWith(BOTH);
    const quiz = await waitingQuiz(app, [free("A.ogg")]);
    await openOn(fake, { screen: "play", quiz: quiz.id });
    let looks = 0;
    const { wait, waited } = noWait(() => {
      expect(asked).toHaveLength(0);
      looks += 1;
      if (looks === 3) fake.app.route = { screen: "quiz", quiz: quiz.id };
    });
    queueOf(fake.app, wait).fetchAll(quiz, signal());
    await drained(app);
    expect(waited).toEqual([GAME_CHECK_MS, GAME_CHECK_MS, GAME_CHECK_MS]);
    expect(fake.app.current && filled(fake.app.current.quiz)).toEqual([0]);
  });
});

describe("whoever asked", () => {
  it("ends the fetching by leaving: nothing is changed and nothing is left behind", async () => {
    const app = clipsApp();
    const session = new AbortController();
    const quiz = await waitingQuiz(app, [free("A.ogg"), free("B.ogg")]);
    const asked = await commonsWith(BOTH, { "commons.wikimedia.org": (url, init) => { session.abort(); return commonsApi(BOTH)(url, init); } });
    queueOf(app.fake.app).fetchAll(quiz, session.signal);
    await drained(app);
    // Commons was asked about the first clip only (a fetch on an aborted signal reaches nobody).
    expect(asked.filter(({ url }) => url.hostname === "commons.wikimedia.org")).toHaveLength(1);
    expect(app.files.size).toBe(0);
    expect(states((await stored(app, quiz.id)).quiz)).toEqual(["free", "free"]);
  });

  it("is not needed any more while somebody else asked too", async () => {
    const app = clipsApp();
    const session = new AbortController();
    const quiz = await waitingQuiz(app, [free("A.ogg")]);
    await commonsWith(BOTH, { "commons.wikimedia.org": (url, init) => { session.abort(); return commonsApi(BOTH)(url, init); } });
    const queue = queueOf(app.fake.app);
    queue.fetchAll(quiz, session.signal);
    queue.fetchAll(quiz, signal());
    await drained(app);
    expect(filled((await stored(app, quiz.id)).quiz)).toEqual([0]);
  });

  it("gets a clip that was asked for by itself first, with Undo back to the question as it was", async () => {
    const app = clipsApp();
    const { fake, files } = app;
    await commonsWith(BOTH);
    const quiz = await waitingQuiz(app, [free("A.ogg"), free("B.ogg")]);
    const old: MediaEntry = { id: "old", type: "audio", mime: "audio/mpeg", name: "Old.mp3", bytes: 10, seconds: 3 };
    const [, second = ""] = questionIds(quiz);
    const withOld = await fake.store.put(editQuestion(quiz, second, { media: { id: old.id } }), [old]);
    files.set(`${quiz.id}/old`, tenSeconds());
    const waiting = wantedFiles(quiz).find((slot) => slot.questionId === second)?.wanted;
    // The clip a question has stays until the new one is there (core `setWanted`): as after `set_media`.
    await fake.store.put({ ...withOld, rounds: withOld.rounds.map((round) => ({ ...round, questions: round.questions.map((one) => (one.id === second && waiting ? { ...one, wanted: waiting } : one)) })) }, [old]);
    const before = withOld.rounds[0]?.questions[1];
    if (!before) throw new Error("no question");
    const queue = queueOf(fake.app);
    queue.fetchAll((await stored(app, quiz.id)).quiz, signal());
    const result = await queue.fetchNext({ quizId: quiz.id, questionId: second, place: "question" }, signal(), before);
    expect(result.ok).toBe(true);
    await drained(app);
    expect(fake.toasts.map((toast) => toast.message)).toEqual(["Audio replaced"]);
    files.delete(`${quiz.id}/old`); // as the quiz's first opening does with a file no question uses
    fake.toasts[0]?.undo?.();
    await vi.waitFor(() => { expect(fake.toasts.map((toast) => toast.message)).toEqual(["Audio replaced", "Undone"]); });
    const now = await stored(app, quiz.id);
    expect(now.quiz.rounds[0]?.questions[1]).toEqual(before);
    expect(files.has(`${quiz.id}/old`)).toBe(true);
  });
});
