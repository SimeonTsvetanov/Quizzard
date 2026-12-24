// @vitest-environment jsdom
// The creator's side of `set_media` and `find_free_media` (agent/media.ts, media-cut.ts; agents media PLAN MD-08): run as
// an assistant runs them, through the tool, in the open quiz and in a stored one. Fence 5: an address an assistant names
// is refused and never fetched. The cut is the real one; Wikimedia is a stand-in.
import { type MediaEntry, type Question, type Quiz, editQuestion, findQuestion, setQuestionKind } from "@simeonts/quizzard-quiz-core";
import { type ToolResult, runTool } from "@simeonts/quizzard-quiz-agent-tools";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type CallWorkspace, createWorkspace } from "../src/agent/workspace.ts";
import { freeName } from "../src/app/library-load.ts";
import { AGENT_WORDS } from "../src/i18n/agent.ts";
import { takeGame } from "../src/storage/game.ts";
import { type ClipsApp, clipsApp, commonsWith, questionIds, tenSeconds } from "./clips-app.ts";
import { openOn, pubNight } from "./agent-app.ts";
import { MP3_COPY, NO_SOUNDS, OGG_SOUND, commonsApi, failed, wikimedia } from "./wikimedia.ts";

vi.mock("../src/media/clip.ts", async () => ({ prepareClip: (await import("./clip-files.ts")).tried }));

afterEach(() => { vi.unstubAllGlobals(); });

const RODINO = "File:Mila Rodino.ogg";
const SONG: MediaEntry = { id: "song", type: "audio", mime: "audio/mpeg", name: "Song.mp3", bytes: 160_000, seconds: 10.03, credit: "Queen", source: { name: "Album.mp3", seconds: 300, from: 60, to: 70.03 } };

interface Session extends ClipsApp {
  readonly quiz: Quiz;
  readonly questionId: string;
  readonly workspace: CallWorkspace;
  readonly stop: () => void;
  readonly call: (name: string, input: Readonly<Record<string, unknown>>) => Promise<ToolResult>;
  /** `set_media` on the first question. */
  readonly set: (input: Readonly<Record<string, unknown>>) => Promise<ToolResult>;
  /** The first question and the quiz's files now, wherever the quiz is. */
  readonly now: () => Promise<{ readonly question: Question; readonly media: readonly MediaEntry[] }>;
}

/** An assistant's workspace over a quiz whose first question plays a song (`clip`), open on its screen unless `isStored`. */
async function session({ clip = true, isStored = false, waits = {} }: { readonly clip?: boolean; readonly isStored?: boolean; readonly waits?: { readonly pictures?: number; readonly cut?: number } } = {}): Promise<Session> {
  const app = clipsApp();
  const { fake, files } = app;
  const plain = pubNight(fake.env);
  const [questionId = ""] = questionIds(plain);
  const withClip = editQuestion(setQuestionKind(plain, questionId, "audio", fake.env), questionId, { media: { id: SONG.id } });
  const quiz = await fake.store.put(clip ? withClip : plain, clip ? [SONG] : []);
  if (clip) files.set(`${quiz.id}/${SONG.id}`, tenSeconds());
  if (!isStored) await openOn(fake, { screen: "quiz", quiz: quiz.id });
  const ended = new AbortController();
  const workspace = createWorkspace(fake.app, { services: { freeName, takeGame }, keeper: fake.keeper, words: () => AGENT_WORDS.en, isStopped: () => ended.signal.aborted, signal: ended.signal, waits });
  const call: Session["call"] = (name, input) => {
    workspace.begin();
    return runTool(name, input, workspace, { registries: fake.env.registries });
  };
  return {
    ...app, quiz, questionId, workspace, call, stop: () => { ended.abort(); },
    set: (input) => call("set_media", { quizId: quiz.id, questionId, ...input }),
    now: async () => {
      const stored = await workspace.read(quiz.id);
      const question = stored && findQuestion(stored.quiz, questionId)?.question;
      if (!stored || !question) throw new Error("no question");
      return { question, media: stored.media };
    },
  };
}

/** The device takes no file before `open` is called; then it takes it, or refuses it. */
function gate({ fake, files }: Session): (outcome?: "full") => void {
  const { promise, resolve } = Promise.withResolvers<"full" | undefined>();
  vi.spyOn(fake.store, "putMedia").mockImplementationOnce(async (quizId, id, blob) => {
    if ((await promise) === "full") throw new DOMException("full", "QuotaExceededError");
    files.set(`${quizId}/${id}`, blob);
  });
  return (outcome) => { resolve(outcome); };
}

/** The data of an answer; none for a refusal. */
const dataOf = (result: ToolResult): Readonly<Record<string, unknown>> => (result.ok ? (result.data as Readonly<Record<string, unknown>>) : {});

/** Presses Undo on the last toast and waits until it says so. */
async function undo({ fake }: Session): Promise<void> {
  fake.toasts.at(-1)?.undo?.();
  await vi.waitFor(() => { expect(fake.toasts.at(-1)?.message).toBe("Undone"); });
}

describe("cutting the clip a question has", () => {
  it.each([["open", false], ["only stored", true]])("in a quiz that is %s: a shorter clip that knows its first file, with Undo", async (_name, isStored) => {
    const one = await session({ isStored });
    const answer = await one.set({ from: 2, to: 5 });
    expect(answer).toMatchObject({ ok: true });
    expect(answer.text).toMatch(/^The clip is now 0:03 long \(it was 0:10\)\./);
    expect(one.workspace.act).toBe("cut");
    const { question, media } = await one.now();
    const entry = media.find((file) => file.id === question.media?.id);
    expect(entry).toMatchObject({ credit: "Queen", source: { name: "Album.mp3", seconds: 300, from: 62, to: 65 } });
    expect(entry?.seconds).toBeLessThan(3.4);
    expect(one.files.has(`${one.quiz.id}/${entry?.id ?? ""}`)).toBe(true);
    expect(one.fake.toasts.map((toast) => toast.message)).toEqual(["Your assistant cut this clip to 0:02–0:05"]);
    await undo(one);
    expect((await one.now()).question.media).toEqual({ id: "song" });
    expect(one.fake.held).toBe(0);
  });

  it("that takes longer than a call may answers and goes on; the clip is in place when it is done", async () => {
    const one = await session({ waits: { cut: 1 } });
    const open = gate(one);
    expect((await one.set({ from: 2, to: 5 })).text).toMatch(/^Still cutting/);
    expect(one.workspace.act).toBeNull();
    expect(one.fake.held).toBe(1);
    open();
    await vi.waitFor(() => { expect(one.fake.toasts.map((toast) => toast.message)).toEqual(["Your assistant cut this clip to 0:02–0:05"]); });
    expect((await one.now()).question.media?.id).not.toBe("song");
  });

  it("that takes long and then does not work tells the person: nobody else waits for it", async () => {
    const one = await session({ waits: { cut: 1 } });
    const open = gate(one);
    expect((await one.set({ from: 2, to: 5 })).text).toMatch(/^Still cutting/);
    open("full");
    await vi.waitFor(() => { expect(one.fake.toasts.map((toast) => toast.message)).toEqual([one.fake.app.t("cut.failed")]); });
    expect((await one.now()).question.media).toEqual({ id: "song" });
  });

  it("goes nowhere when the person put another clip there meanwhile", async () => {
    const one = await session();
    const { app } = one.fake;
    vi.spyOn(one.fake.store, "putMedia").mockImplementationOnce(() => {
      if (app.current) app.change(editQuestion(app.current.quiz, one.questionId, { media: { id: "other" } }));
      return Promise.resolve();
    });
    expect((await one.set({ from: 2, to: 5 })).text).toContain("the question has another clip by now");
    expect((await one.now()).question.media).toEqual({ id: "other" });
    expect(one.fake.toasts).toEqual([]);
  });

  it("ends with the session, and says that the file cannot be read when it is gone", async () => {
    const one = await session();
    const running = one.set({ from: 2, to: 5 });
    one.stop();
    expect((await running).ok).toBe(false);
    expect((await one.now()).question.media).toEqual({ id: "song" });
    const other = await session();
    other.files.clear();
    expect((await other.set({ from: 2, to: 5 })).text).toContain("could not be cut on this device");
  });
});

describe("asking for a file", () => {
  it("makes the question wait, and the person sees it", async () => {
    const one = await session({ clip: false });
    expect((await one.set({ type: "audio", want: "The opera part", from: 185, to: 215 })).text).toMatch(/^The person is now asked for this file/);
    expect(one.workspace.act).toBe("asked");
    expect((await one.now()).question).toMatchObject({ kind: "audio", wanted: { type: "audio", what: "The opera part", from: 185, to: 215 } });
    expect(one.fake.redraws).toBeGreaterThan(0);
    expect(one.fake.toasts).toEqual([]);
  });

  it("in the place of a picture says that the picture went, and Undo gives it back", async () => {
    const one = await session({ clip: false });
    const picture: MediaEntry = { id: "pic", type: "image", mime: "image/jpeg", name: "Paris.jpg", bytes: 3, width: 4, height: 3 };
    const { app } = one.fake;
    if (app.current) app.change(editQuestion(setQuestionKind(app.current.quiz, one.questionId, "picture", one.fake.env), one.questionId, { media: { id: "pic" } }), [picture]);
    await one.set({ type: "audio", want: "The anthem" });
    expect(one.fake.toasts.map((toast) => toast.message)).toEqual(["Picture removed"]);
    await undo(one);
    expect((await one.now()).question).toMatchObject({ kind: "picture", media: { id: "pic" } });
  });
});

describe("a free clip", () => {
  it.each([["open", false], ["only stored", true]])("is fetched within the call into a quiz that is %s, credited, with Undo", async (_name, isStored) => {
    const one = await session({ clip: false, isStored });
    await commonsWith({ [RODINO]: OGG_SOUND });
    const answer = await one.set({ type: "audio", want: "The anthem", free: RODINO, from: 0, to: 4 });
    expect(answer.text).toMatch(/^Fetched from Wikimedia Commons: 0:04 of “Mila Rodino\.ogg”.*Credit: Jane Doe/);
    expect(one.workspace.act).toBe("free");
    expect((await one.now()).question.media).toBeDefined();
    expect(one.fake.toasts.map((toast) => toast.message)).toEqual(["Audio added"]);
    await undo(one);
    expect((await one.now()).question).toMatchObject({ kind: "text" });
    expect((await one.now()).question.wanted).toBeUndefined();
  });

  it("that does not exist leaves the question waiting for the person", async () => {
    const one = await session({ clip: false });
    await commonsWith({});
    expect((await one.set({ type: "audio", want: "The anthem", free: RODINO })).text).toMatch(/no such free audio.*asked for a file of their own/);
    expect((await one.now()).question.wanted).toMatchObject({ freeState: "not-found" });
    expect(one.workspace.act).toBe("asked");
  });

  it("slower than a call may be answers, and comes in later", async () => {
    const one = await session({ clip: false, waits: { pictures: 1 } });
    await commonsWith({ [RODINO]: OGG_SOUND });
    const open = gate(one);
    expect((await one.set({ type: "audio", want: "The anthem", free: RODINO })).text).toContain("takes longer than a call may");
    open();
    await vi.waitFor(async () => { expect((await one.now()).question.media).toBeDefined(); });
  });

  it("named by an address is refused, and nothing is fetched (fence 5)", async () => {
    const one = await session({ clip: false });
    const asked = wikimedia({});
    for (const address of ["https://evil.example/a.mp3", "http://127.0.0.1/a.mp3", "//evil.example/a.ogg", "data:audio/mpeg;base64,AAAA", "https://upload.wikimedia.org/a.mp3"]) {
      const answer = await one.set({ type: "audio", want: "A sound", free: address });
      expect(answer.ok, address).toBe(false);
    }
    const made = await one.call("create_quiz", { quiz: { name: "Pub", rounds: [{ name: "One", questions: [{ q: "What?", a: "That", audio: { want: "A sound", free: "https://evil.example/a.mp3" } }] }] } });
    expect(made.text).not.toContain("being fetched: 1");
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    expect(asked).toEqual([]);
    expect((await one.now()).question.wanted).toBeUndefined();
  });
});

describe("free clips of a whole quiz", () => {
  it("are fetched after the call was answered, and end with the session", async () => {
    const one = await session({ clip: false });
    await commonsWith({ [RODINO]: OGG_SOUND });
    const question = (audio: object): object => ({ q: "Which anthem is this?", a: "Bulgaria", audio });
    const made = await one.call("create_quiz", { quiz: { name: "Anthems", rounds: [{ name: "One", questions: [question({ want: "The anthem", free: RODINO }), question({ want: "Queen, the opera part" })] }] } });
    expect(made.ok, made.text).toBe(true);
    const quizId = String(dataOf(made)["quizId"]);
    const files = async (): Promise<boolean[]> => (await one.workspace.read(quizId))?.quiz.rounds[0]?.questions.map(({ media }) => media !== undefined) ?? [];
    expect(await files()).toEqual([false, false]);
    await vi.waitFor(async () => { expect(await files()).toEqual([true, false]); });
  });
});

describe("taking a clip off", () => {
  it.each([["open", false], ["only stored", true]])("leaves a text question in a quiz that is %s; Undo brings the clip back", async (_name, isStored) => {
    const one = await session({ isStored });
    expect((await one.set({ remove: true })).text).toMatch(/^The clip was taken off\. The question is a text question now\./);
    expect(one.workspace.act).toBe("off");
    expect((await one.now()).question).toMatchObject({ kind: "text" });
    expect(one.fake.toasts.at(-1)?.message).toBe("Audio removed");
    await undo(one);
    expect((await one.now()).question).toMatchObject({ kind: "audio", media: { id: "song" } });
  });
});

describe("while a game is on the stage", () => {
  it("nothing of a clip is changed", async () => {
    const one = await session();
    one.fake.app.route = { screen: "play", quiz: one.quiz.id };
    const asked = wikimedia({});
    for (const input of [{ from: 2, to: 5 }, { remove: true }, { want: "Another", free: RODINO }]) {
      expect((await one.set(input)).text).toContain("a game is being played");
      expect(one.workspace.note).toBe("busy");
    }
    expect(asked).toEqual([]);
    expect(one.fake.app.current?.quiz.rounds[0]?.questions[0]?.media).toEqual({ id: "song" });
  });
});

describe("searching Wikimedia Commons", () => {
  const PAGES = [
    { pageid: 1, ns: 6, index: 2, title: "File:B.ogg", videoinfo: [OGG_SOUND] },
    { pageid: 2, ns: 6, index: 1, title: "File:<img src=x onerror=alert(1)>.ogg", videoinfo: [OGG_SOUND] },
    { pageid: 3, ns: 6, index: 3, title: "File:Notes.mid", videoinfo: [NO_SOUNDS.midi] },
    { pageid: 4, ns: 6, index: 4, title: "File:Film.ogv", videoinfo: [NO_SOUNDS.film] },
  ];

  it("asks Commons once and gives what a quiz can carry, the best match first", async () => {
    const one = await session({ clip: false });
    const asked = wikimedia({ "commons.wikimedia.org": () => Response.json({ batchcomplete: true, query: { pages: PAGES } }) });
    const answer = await one.call("find_free_media", { query: "Mila Rodino & titles=x", type: "audio" });
    expect(dataOf(answer)["files"]).toEqual([
      { title: "File:<img src=x onerror=alert(1)>.ogg", seconds: 10.03, bytes: 412_345, mime: "application/ogg", author: "Jane Doe", licence: "CC BY-SA 4.0" },
      { title: "File:B.ogg", seconds: 10.03, bytes: 412_345, mime: "application/ogg", author: "Jane Doe", licence: "CC BY-SA 4.0" },
    ]);
    expect(asked).toHaveLength(1);
    expect(Object.fromEntries(asked[0]?.url.searchParams ?? [])).toMatchObject({ generator: "search", gsrnamespace: "6", gsrlimit: "8", gsrsearch: "filetype:audio Mila Rodino & titles=x", prop: "videoinfo" });
    expect(asked[0]?.url.searchParams.get("titles")).toBeNull();
    const films = await one.call("find_free_media", { query: "Film", type: "video" });
    expect(dataOf(films)["files"]).toMatchObject([{ title: "File:Film.ogv" }]);
  });

  it("that finds nothing, and one that cannot be made, say so", async () => {
    const one = await session({ clip: false });
    wikimedia({ "commons.wikimedia.org": () => Response.json({ batchcomplete: true }) });
    expect((await one.call("find_free_media", { query: "zzz", type: "audio" })).text).toMatch(/^No free audio was found/);
    wikimedia({ "commons.wikimedia.org": () => Response.json({ error: { code: "ratelimited" } }) });
    expect((await one.call("find_free_media", { query: "zzz", type: "audio" })).text).toContain("asks to wait");
    wikimedia({ "commons.wikimedia.org": failed });
    expect((await one.call("find_free_media", { query: "zzz", type: "audio" })).text).toContain("offline");
  });
});

it("never tells an assistant where a clip's bytes are", async () => {
  const one = await session({ clip: false });
  await commonsWith({ [RODINO]: OGG_SOUND }, { "commons.wikimedia.org": commonsApi({ [RODINO]: OGG_SOUND }) });
  expect(JSON.stringify(await one.set({ type: "audio", want: "The anthem", free: RODINO }))).not.toContain(MP3_COPY);
});
