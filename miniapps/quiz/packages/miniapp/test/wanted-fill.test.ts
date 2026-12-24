// @vitest-environment jsdom
// Filling a slot without a window (wanted/fill.ts; agents media SPEC §6): the wanted part is cut out of the picked file —
// by copying packets, else by encoding, else the file goes in whole — and the question stops waiting. The copying is the
// real one (Mediabunny needs no encoder for it); the encoder's side and the browser's try of a clip are stood in for.
import { type MediaEntry, type Question, editQuestion, setQuestionKind, withMedia } from "@simeonts/quizzard-quiz-core";
import { type WantedFile, type WantedPlace, clearWanted, setWanted } from "@simeonts/quizzard-quiz-core/wanted";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as Convert from "../src/media/cut/convert.ts";
import { type FillRequest, type FillResult, fillSlot, offerFillUndo, undoFill } from "../src/wanted/fill.ts";
import { type FakeApp, fakeApp, pubNight } from "./agent-app.ts";
import { clipFile } from "./clip-files.ts";

const { cutClip } = vi.hoisted(() => ({ cutClip: vi.fn<typeof Convert.cutClip>() }));

vi.mock("../src/media/cut/convert.ts", async (original) => ({
  ...(await original<typeof Convert>()),
  cutClip,
  canWriteMp4: () => Promise.resolve(true),
  canRead: () => Promise.resolve(true),
}));
vi.mock("../src/media/clip.ts", async () => ({ prepareClip: (await import("./clip-files.ts")).tried }));

const MB = 1024 * 1024;
const ANTHEM: WantedFile = { type: "audio", what: "The anthem of Bulgaria" };
const SCENE: WantedFile = { type: "video", what: "The last scene", from: 0.5, to: 1.5 };
const SHORTER = "The file is shorter than the part that was asked for.";
const WHOLE = "This browser cannot cut clips. The file plays whole.";

const mp3 = (): File => clipFile("ten-seconds.mp3", "audio/mpeg");
const m4a = (): File => clipFile("ten-seconds.m4a", "audio/mp4");
const mp4 = (): File => clipFile("clip.mp4", "video/mp4");

/** Gives the browser its encoders; without this there are none, as in Node. */
function withEncoders(): void {
  for (const name of ["AudioEncoder", "VideoEncoder"]) vi.stubGlobal(name, () => undefined);
}

interface Slot {
  readonly fake: FakeApp;
  readonly question: () => Question;
  /** Picks a file for the slot. */
  readonly fill: (file: File, more?: Partial<FillRequest>) => Promise<FillResult>;
  /** The files put on the device, by id. */
  readonly stored: Map<string, Blob>;
}

/** The creator on a quiz whose first question waits for a file. */
function waiting(wanted: WantedFile, place: WantedPlace = "question"): Slot {
  const fake = fakeApp();
  Object.assign(fake.app, { view: { hasAskedToKeep: true } });
  const quiz = pubNight(fake.env);
  const questionId = quiz.rounds[0]?.questions[0]?.id ?? "";
  fake.app.current = { quiz: setWanted(quiz, questionId, place, wanted, fake.env), media: [] };
  const stored = new Map<string, Blob>(); // the fake database cannot hold jsdom's Blobs
  vi.spyOn(fake.store, "putMedia").mockImplementation((_quizId, id, blob) => {
    stored.set(id, blob);
    return Promise.resolve();
  });
  const question = (): Question => {
    const found = fake.app.current?.quiz.rounds[0]?.questions[0];
    if (!found) throw new Error("no question");
    return found;
  };
  return {
    fake,
    question,
    fill: (file, more) => fillSlot({ app: fake.app, questionId, place, file, ...more }),
    stored,
  };
}

/** The entry a fill made; the test fails when there is none. */
function entryOf(result: FillResult): MediaEntry {
  if (!result.ok) throw new Error(`not filled: ${result.reason} ${result.text ?? ""}`);
  return result.entry;
}

beforeEach(() => { cutClip.mockReset(); });

describe("the wanted part of a picked file", () => {
  it.each([["ten-seconds.mp3", mp3, "audio/mpeg"], ["ten-seconds.m4a", m4a, "audio/mp4"]] as const)("%s: 0:02–0:05 is copied out of it, with no encoder", async (name, file, mime) => {
    const slot = waiting({ ...ANTHEM, from: 2, to: 5 });
    const result = await slot.fill(file());
    const entry = entryOf(result);
    expect(result).toMatchObject({ note: null, text: null });
    expect(entry).toMatchObject({ type: "audio", mime, name, source: { name, from: 2, to: 5 } });
    expect(entry.source?.seconds).toBeCloseTo(10, 1);
    expect(entry.seconds).toBeGreaterThanOrEqual(2.9);
    expect(entry.seconds).toBeLessThanOrEqual(3.35);
    expect(slot.question()).toMatchObject({ kind: "audio", media: { id: entry.id } });
    expect(slot.question().wanted).toBeUndefined();
    expect([...slot.stored].map(([id, blob]) => [id, blob.type, blob.size])).toEqual([[entry.id, mime, entry.bytes]]);
    expect(cutClip).not.toHaveBeenCalled();
  });

  it("an end past the file's is brought to it, and said", async () => {
    const result = await waiting({ ...ANTHEM, from: 7, to: 30 }).fill(mp3());
    expect(result).toMatchObject({ ok: true, note: "shorter", text: SHORTER });
    expect(entryOf(result).source).toMatchObject({ from: 7, to: entryOf(result).source?.seconds });
  });

  it("an end a hair past the file's is not worth a word, and the file that is the part already stays as it is", async () => {
    const result = await waiting({ ...ANTHEM, to: 10.3 }).fill(mp3());
    expect(result).toMatchObject({ ok: true, note: null });
    expect(entryOf(result).source).toBeUndefined();
    expect(entryOf(result).bytes).toBe(mp3().size);
  });

  it.each([12, 9.8])("a file that ends before a part from %d s could be kept: nothing is cut or stored, the question goes on waiting", async (from) => {
    const slot = waiting({ ...ANTHEM, from, to: from + 20 });
    const before = slot.question();
    expect(await slot.fill(mp3())).toEqual({ ok: false, reason: "too-short", text: SHORTER });
    expect(slot.question()).toBe(before);
    expect(slot.stored.size).toBe(0);
  });

  it("a video is encoded, as the cut window's defaults do", async () => {
    withEncoders();
    cutClip.mockResolvedValue({ ok: true, blob: new Blob([mp4()], { type: "video/mp4" }) });
    const onProgress = vi.fn();
    const result = await waiting(SCENE).fill(new File([mp4()], "Film.MOV", { type: "video/quicktime" }), { onProgress });
    expect(cutClip).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ isVideo: true, start: 0.5, end: 1.5, maxHeight: 720, level: "medium", maxBytes: 50 * MB, onProgress }));
    expect(entryOf(result)).toMatchObject({ type: "video", mime: "video/mp4", name: "Film.mp4", source: { name: "Film.MOV", from: 0.5, to: 1.5 } });
    expect(result).toMatchObject({ note: null });
  });

  it("a file that must be cut anyway is made one a quiz carries, all of it", async () => {
    withEncoders();
    cutClip.mockResolvedValue({ ok: true, blob: new Blob([m4a()], { type: "audio/mp4" }) });
    const result = await waiting(ANTHEM).fill(new File([mp3()], "take.ogg", { type: "audio/ogg" }));
    expect(cutClip).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ isVideo: false, start: 0 }));
    expect(entryOf(result)).toMatchObject({ name: "take.m4a", mime: "audio/mp4", source: { name: "take.ogg", from: 0 } });
  });

  it("no part asked and a file that fits: it goes in as it is, untouched", async () => {
    withEncoders();
    const result = await waiting(ANTHEM).fill(mp3());
    expect(entryOf(result)).toMatchObject({ name: "ten-seconds.mp3", bytes: mp3().size });
    expect(entryOf(result).source).toBeUndefined();
    expect(result).toMatchObject({ note: null });
  });
});

describe("a browser without encoders", () => {
  it("takes a fitting file whole and says so", async () => {
    const slot = waiting(SCENE);
    const result = await slot.fill(mp4());
    expect(result).toMatchObject({ ok: true, note: "whole", text: WHOLE });
    expect(entryOf(result)).toMatchObject({ name: "clip.mp4", bytes: mp4().size });
    expect(entryOf(result).source).toBeUndefined();
    expect(slot.question().wanted).toBeUndefined();
    expect(cutClip).not.toHaveBeenCalled();
  });

  it("refuses a file a quiz does not carry with the words of today", async () => {
    const slot = waiting({ ...ANTHEM, from: 1, to: 3 });
    const result = await slot.fill(clipFile("clip.webm", "audio/webm"));
    expect(result).toEqual({ ok: false, reason: "refused", text: "“clip.webm” is a WEBM file. Audio must be MP3 or M4A (AAC)." });
    expect(slot.question().wanted).toBeDefined();
  });
});

describe("a file that does not get in", () => {
  it("one of another type is refused as the editor refuses it, never cut", async () => {
    withEncoders();
    const slot = waiting({ ...ANTHEM, from: 0, to: 1 });
    expect(await slot.fill(mp4())).toMatchObject({ ok: false, reason: "refused", text: "“clip.mp4” is a MP4 file. Audio must be MP3 or M4A (AAC)." });
    expect(cutClip).not.toHaveBeenCalled();
    expect(slot.stored.size).toBe(0);
  });

  it("a part that is still too big, or a cut that breaks, says so; the question goes on waiting", async () => {
    withEncoders();
    const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const slot = waiting(SCENE);
    cutClip.mockResolvedValueOnce({ ok: false, reason: "too-big" });
    expect(await slot.fill(mp4())).toEqual({ ok: false, reason: "too-big", text: "Still over 50 MB. Keep a shorter part or pick a lower quality." });
    const broken = new Error("the encoder went away");
    cutClip.mockRejectedValueOnce(broken);
    expect(await slot.fill(mp4())).toEqual({ ok: false, reason: "failed", text: "The file could not be cut. Try a shorter part or another file." });
    expect(report).toHaveBeenCalledExactlyOnceWith(expect.any(String), broken);
    expect(slot.question().wanted).toEqual(SCENE);
    expect(slot.stored.size).toBe(0);
  });

  it("the device cannot store it: said, and the question goes on waiting", async () => {
    const slot = waiting({ ...ANTHEM, from: 2, to: 5 });
    vi.spyOn(slot.fake.store, "putMedia").mockRejectedValue(new Error("QuotaExceededError"));
    const result = await slot.fill(mp3());
    expect(result).toMatchObject({ ok: false, reason: "refused" });
    expect(result.text).toContain("There is not enough free space on this device for “ten-seconds.mp3”");
    expect(slot.question().wanted).toBeDefined();
  });

  it("a stopped cut changes nothing", async () => {
    withEncoders();
    const slot = waiting(SCENE);
    const stop = new AbortController();
    cutClip.mockImplementation(({ signal }) => {
      stop.abort();
      return Promise.resolve(signal.aborted ? { ok: false, reason: "cancelled" } : { ok: true, blob: mp4() });
    });
    expect(await slot.fill(mp4(), { signal: stop.signal })).toEqual({ ok: false, reason: "stopped", text: null });
    expect(slot.question().wanted).toEqual(SCENE);
  });

  it("the question stopped waiting while the clip was cut: it stays as it is now", async () => {
    withEncoders();
    const slot = waiting(SCENE);
    cutClip.mockImplementation(() => {
      const { app } = slot.fake;
      if (app.current) app.change(clearWanted(app.current.quiz, slot.question().id, "question"));
      return Promise.resolve({ ok: true, blob: mp4() });
    });
    expect(await slot.fill(mp4())).toEqual({ ok: false, reason: "gone", text: null });
    expect(slot.question().media).toBeUndefined();
  });

  it("another quiz was opened while the clip was cut: that one is not touched", async () => {
    withEncoders();
    const slot = waiting(SCENE);
    const other = pubNight(slot.fake.env, "Another");
    cutClip.mockImplementation(() => {
      slot.fake.app.current = { quiz: other, media: [] };
      return Promise.resolve({ ok: true, blob: mp4() });
    });
    expect(await slot.fill(mp4())).toMatchObject({ ok: false, reason: "gone" });
    expect(slot.fake.app.current?.quiz).toBe(other);
    expect(slot.stored.size).toBe(0);
  });

  it.each<[string, WantedFile]>([
    ["another song", { ...ANTHEM, what: "Shumi Maritsa", from: 0, to: 4 }],
    ["the same song, another part", { ...ANTHEM, from: 3, to: 6 }],
    ["a video", SCENE],
  ])("the question asks for something else by the time the clip is made (%s): the new request is not answered with it, and it is said", async (_, next) => {
    const slot = waiting({ ...ANTHEM, from: 2, to: 5 });
    const { app, store } = slot.fake;
    const forget = vi.spyOn(store, "deleteMedia").mockResolvedValue(undefined);
    vi.spyOn(store, "putMedia").mockImplementation((_quizId, id, blob) => {
      slot.stored.set(id, blob);
      if (app.current) app.change(setWanted(app.current.quiz, slot.question().id, "question", next, slot.fake.env));
      return Promise.resolve();
    });
    const asked = (): Question => slot.question();
    const result = await slot.fill(mp3());
    expect(result).toEqual({ ok: false, reason: "changed", text: "The question asks for another file now. Choose the file again." });
    expect(asked()).toMatchObject({ kind: next.type, wanted: next });
    expect(asked().media).toBeUndefined();
    expect(app.current?.media).toEqual([]);
    // The clip nobody points at does not stay on the device.
    expect(forget).toHaveBeenCalledExactlyOnceWith(app.current?.quiz.id, [...slot.stored.keys()]);
    expect(slot.stored.size).toBe(1);
  });

  it("the same request written again by somebody else while the clip was made is still answered", async () => {
    const wanted = { ...ANTHEM, from: 2, to: 5 };
    const slot = waiting(wanted);
    const { app, store } = slot.fake;
    vi.spyOn(store, "putMedia").mockImplementation(() => {
      if (app.current) app.change(setWanted(app.current.quiz, slot.question().id, "question", { to: 5, from: 2, ...ANTHEM }, slot.fake.env));
      return Promise.resolve();
    });
    expect(await slot.fill(mp3())).toMatchObject({ ok: true });
    expect(slot.question().wanted).toBeUndefined();
  });

  it("the question was deleted while the file was cut: nothing is put on the device", async () => {
    withEncoders();
    const slot = waiting(SCENE);
    const { app } = slot.fake;
    cutClip.mockImplementation(() => {
      if (app.current) app.change({ ...app.current.quiz, rounds: app.current.quiz.rounds.map((round) => ({ ...round, questions: round.questions.slice(1) })) });
      return Promise.resolve({ ok: true, blob: mp4() });
    });
    expect(await slot.fill(mp4())).toEqual({ ok: false, reason: "gone", text: null });
    expect(slot.stored.size).toBe(0);
  });

  it("the creator was closed while the file was stored: the stored file is taken off again", async () => {
    const slot = waiting(ANTHEM);
    const { store } = slot.fake;
    const forget = vi.spyOn(store, "deleteMedia").mockResolvedValue(undefined);
    vi.spyOn(store, "putMedia").mockImplementation((_quizId, id, blob) => {
      slot.stored.set(id, blob);
      slot.fake.close();
      return Promise.resolve();
    });
    expect(await slot.fill(mp3())).toEqual({ ok: false, reason: "gone", text: null });
    expect(forget).toHaveBeenCalledExactlyOnceWith(expect.any(String), [...slot.stored.keys()]);
    expect(slot.question()).toMatchObject({ wanted: ANTHEM });
  });

  it("a place that waits for nothing takes nothing", async () => {
    const slot = waiting(ANTHEM);
    expect(await slot.fill(mp3(), { place: "answer" })).toEqual({ ok: false, reason: "gone", text: null });
    expect(slot.question().answerMedia).toBeUndefined();
  });
});

describe("after a slot was filled", () => {
  it("Undo empties it and the question waits again; what else was edited meanwhile stays", async () => {
    const slot = waiting({ ...ANTHEM, from: 2, to: 5 });
    const { fake, question } = slot;
    const result = await slot.fill(mp3());
    if (!result.ok) throw new Error(result.reason);
    const redraw = vi.fn();
    offerFillUndo(fake.app, result, redraw);
    expect(fake.toasts.at(-1)?.message).toBe("Audio added");
    if (fake.app.current) fake.app.change(editQuestion(fake.app.current.quiz, question().id, { prompt: "Whose anthem?" }));
    fake.toasts.at(-1)?.undo?.();
    expect(question()).toMatchObject({ prompt: "Whose anthem?", kind: "audio", wanted: { ...ANTHEM, from: 2, to: 5 } });
    expect(question().media).toBeUndefined();
    expect(redraw).toHaveBeenCalledOnce();
  });

  it("Undo gives back the clip the new one took the place of", async () => {
    const slot = waiting(ANTHEM);
    const { fake, question } = slot;
    const old: MediaEntry = { id: "old", type: "audio", mime: "audio/mpeg", name: "old.mp3", bytes: 10, seconds: 3 };
    const quiz = fake.app.current?.quiz ?? pubNight(fake.env);
    const clip = editQuestion(setQuestionKind(quiz, question().id, "audio", fake.env), question().id, { media: { id: "old" } });
    fake.app.current = { quiz: setWanted(clip, question().id, "question", ANTHEM, fake.env), media: withMedia([], old) };
    const before = question();
    const result = await slot.fill(mp3());
    if (!result.ok) throw new Error(result.reason);
    offerFillUndo(fake.app, result);
    expect(fake.toasts.at(-1)?.message).toBe("Audio replaced");
    expect(undoFill(fake.app, result)).toBe(true);
    expect(question()).toEqual(before);
  });

  it.each(["question", "answer"] as const)("Undo of a fill never takes off a file that was put in the %s's place since: nothing happens, and nothing is said", async (place) => {
    const slot = waiting({ ...ANTHEM, from: 2, to: 5 }, place);
    const { fake, question } = slot;
    const result = await slot.fill(mp3());
    if (!result.ok) throw new Error(result.reason);
    const redraw = vi.fn();
    offerFillUndo(fake.app, result, redraw);
    const later: MediaEntry = { id: "later", type: "audio", mime: "audio/mpeg", name: "later.mp3", bytes: 10, seconds: 3 };
    fake.app.change(editQuestion(fake.app.current?.quiz ?? pubNight(fake.env), question().id, { [place === "question" ? "media" : "answerMedia"]: { id: later.id } }), withMedia(fake.app.current?.media ?? [], later));
    const [chosen, toasts] = [question(), fake.toasts.length];
    expect(undoFill(fake.app, result)).toBe(false);
    fake.toasts.at(-1)?.undo?.();
    expect(question()).toBe(chosen);
    expect(question()[place === "question" ? "media" : "answerMedia"]).toEqual({ id: "later" });
    expect(redraw).not.toHaveBeenCalled();
    expect(fake.toasts).toHaveLength(toasts);
  });

  it("Undo of a fill does nothing once the file was taken off: the question is not made to wait a second time", async () => {
    const slot = waiting(ANTHEM);
    const { fake, question } = slot;
    const result = await slot.fill(mp3());
    if (!result.ok) throw new Error(result.reason);
    fake.app.change(editQuestion(fake.app.current?.quiz ?? pubNight(fake.env), question().id, { media: null }));
    const emptied = question();
    expect(undoFill(fake.app, result)).toBe(false);
    expect(question()).toBe(emptied);
  });

  it("a clip for the answer goes with the answer, and its Undo leaves the question's own file alone", async () => {
    const slot = waiting({ ...ANTHEM, from: 2, to: 5 }, "answer");
    const result = await slot.fill(mp3());
    expect(slot.question()).toMatchObject({ kind: "text", answerMedia: { id: entryOf(result).id } });
    if (result.ok) undoFill(slot.fake.app, result);
    expect(slot.question()).toMatchObject({ kind: "text", answerWanted: { from: 2, to: 5 } });
    expect(slot.question().answerMedia).toBeUndefined();
  });

  it("the app's updates are held only while it works", async () => {
    withEncoders();
    const slot = waiting(SCENE);
    const held: number[] = [];
    cutClip.mockImplementation(() => {
      held.push(slot.fake.held);
      return Promise.resolve({ ok: true, blob: mp4() });
    });
    await slot.fill(mp4());
    expect([...held, slot.fake.held]).toEqual([1, 0]);
  });
});
