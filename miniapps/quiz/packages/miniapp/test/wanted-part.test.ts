// @vitest-environment jsdom
// A cut that does not work (wanted/part.ts, free.ts; the reviews of 2026-12-24, A2 and A7): what broke is told apart from
// what the file is. A cutter that breaks on a file it can read says nothing about the file — nothing final is written in
// the quiz, and it is tried later; a part that this browser cannot cut is never replaced by the whole file.
import type { Question } from "@simeonts/quizzard-quiz-core";
import { type WantedFile, setWanted } from "@simeonts/quizzard-quiz-core/wanted";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as Convert from "../src/media/cut/convert.ts";
import { type FreeResult, fillFree } from "../src/wanted/free.ts";
import { cutPart } from "../src/wanted/part.ts";
import { type FakeApp, fakeApp, pubNight } from "./agent-app.ts";
import { clipFile } from "./clip-files.ts";
import { OGG_SOUND, commonsApi, wikimedia } from "./wikimedia.ts";

const { copyPart, canRead } = vi.hoisted(() => ({ copyPart: vi.fn<typeof Convert.copyPart>(), canRead: vi.fn<typeof Convert.canRead>() }));

vi.mock("../src/media/cut/convert.ts", async (original) => ({ ...(await original<typeof Convert>()), copyPart, canRead }));
vi.mock("../src/media/clip.ts", async () => ({ prepareClip: (await import("./clip-files.ts")).tried }));

const RODINO = "File:Mila Rodino.ogg";
const ANTHEM: WantedFile = { type: "audio", what: "The anthem of Bulgaria", from: 2, to: 5, free: { file: RODINO } };
const mp3 = (): File => clipFile("ten-seconds.mp3", "audio/mpeg");

beforeEach(() => {
  copyPart.mockReset();
  canRead.mockReset().mockResolvedValue(true);
});

/** The creator on a quiz whose first question waits for the anthem's part, with Commons having it. */
async function waiting(): Promise<{ readonly fake: FakeApp; readonly question: () => Question; readonly fill: () => Promise<FreeResult>; readonly stored: Map<string, Blob> }> {
  const fake = fakeApp();
  Object.assign(fake.app, { view: { hasAskedToKeep: true } });
  const quiz = pubNight(fake.env);
  const questionId = quiz.rounds[0]?.questions[0]?.id ?? "";
  fake.app.current = { quiz: setWanted(quiz, questionId, "question", ANTHEM, fake.env), media: [] };
  const stored = new Map<string, Blob>();
  vi.spyOn(fake.store, "putMedia").mockImplementation((_quizId, id, blob) => {
    stored.set(id, blob);
    return Promise.resolve();
  });
  const body = new Uint8Array(await mp3().arrayBuffer());
  wikimedia({ "commons.wikimedia.org": commonsApi({ [RODINO]: OGG_SOUND }), "upload.wikimedia.org": () => new Response(body, { headers: { "content-type": "audio/mpeg" } }) });
  const question = (): Question => {
    const found = fake.app.current?.quiz.rounds[0]?.questions[0];
    if (!found) throw new Error("no question");
    return found;
  };
  return { fake, question, stored, fill: () => fillFree({ app: fake.app, questionId, place: "question" }) };
}

describe("a cut that breaks (review A2)", () => {
  it("on a file this browser can read is not about the file: `broken`, reported", async () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const gone = new Error("out of memory");
    copyPart.mockRejectedValue(gone);
    expect(await cutPart({ file: mp3(), type: "audio", from: 2, to: 5, signal: new AbortController().signal })).toEqual({ ok: false, reason: "broken" });
    expect(report).toHaveBeenCalledExactlyOnceWith(expect.any(String), gone);
  });

  it("on a file this browser cannot read is about the file: `failed`", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    copyPart.mockRejectedValue(new Error("no such format"));
    canRead.mockResolvedValue(false);
    expect(await cutPart({ file: mp3(), type: "audio", from: 2, to: 5, signal: new AbortController().signal })).toEqual({ ok: false, reason: "failed" });
  });

  it("writes nothing final for a free clip: the question waits as it did, and the clip can be tried later", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    copyPart.mockRejectedValue(new Error("the encoder went away"));
    const slot = await waiting();
    expect(await slot.fill()).toEqual({ ok: false, reason: "failed" });
    expect(slot.question().wanted).toEqual(ANTHEM);
    expect(slot.stored.size).toBe(0);
  });

  it("is final for a free clip only when the file is what cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    copyPart.mockRejectedValue(new Error("no such format"));
    canRead.mockResolvedValue(false);
    const slot = await waiting();
    expect(await slot.fill()).toEqual({ ok: false, reason: "cannot-convert" });
    expect(slot.question().wanted).toMatchObject({ freeState: "cannot-convert" });
  });
});

describe("a part that this browser cannot cut (review A7)", () => {
  it("is not replaced by the whole free clip: the file is not taken, and the question says why it waits", async () => {
    // No packets to copy and no encoder (as in Node): the cut gives the file back whole.
    copyPart.mockResolvedValue(null);
    const slot = await waiting();
    expect(await slot.fill()).toEqual({ ok: false, reason: "cannot-cut" });
    expect(slot.question()).toMatchObject({ wanted: { freeState: "cannot-cut" } });
    expect(slot.question().media).toBeUndefined();
    expect(slot.stored.size).toBe(0);
  });
});
