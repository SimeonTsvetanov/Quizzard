// @vitest-environment jsdom
// The editor's own picker on a question that waits for a part of a file (agents media SPEC §7): the part is cut out of the
// picked file with no window, the question stops waiting, and what cannot be taken offers the cut window when that helps.
import { type MediaEntry, type Question, editQuestion } from "@simeonts/quizzard-quiz-core";
import { type WantedFile, type WantedPlace, setWanted } from "@simeonts/quizzard-quiz-core/wanted";
import { describe, expect, it, vi } from "vitest";
import type * as Convert from "../src/media/cut/convert.ts";
import type * as Picture from "../src/media/picture.ts";
import { questionFiles } from "../src/screens/editor-files.ts";
import type { QuestionFiles } from "../src/ui-registry.ts";
import { type FakeApp, fakeApp, pubNight } from "./agent-app.ts";
import { clipFile } from "./clip-files.ts";

const { openCutDialog } = vi.hoisted(() => ({ openCutDialog: vi.fn() }));
vi.mock("../src/media/cut/dialog.ts", () => ({ openCutDialog }));
vi.mock("../src/media/cut/convert.ts", async (original) => ({ ...(await original<typeof Convert>()), canWriteMp4: () => Promise.resolve(true), canRead: () => Promise.resolve(true) }));
vi.mock("../src/media/clip.ts", async () => ({ prepareClip: (await import("./clip-files.ts")).tried }));
// jsdom draws no picture: one is taken as it is.
vi.mock("../src/media/picture.ts", async (original) => ({ ...(await original<typeof Picture>()), preparePicture: (file: Blob) => Promise.resolve({ blob: file, width: 1, height: 1 }) }));

const PART: WantedFile = { type: "audio", what: "The anthem", from: 2, to: 5 };
const mp3 = (): File => clipFile("ten-seconds.mp3", "audio/mpeg");
const say = (): void => undefined;

interface Editor {
  readonly draw: () => void;
  readonly fake: FakeApp;
  readonly files: QuestionFiles;
  readonly question: () => Question;
  readonly media: () => readonly MediaEntry[];
}

/** The editor on the first question, which waits for a file at a place. */
function editing(wanted: WantedFile, place: WantedPlace = "question"): Editor {
  const fake = fakeApp();
  const draw = vi.fn();
  const quiz = pubNight(fake.env);
  const id = quiz.rounds[0]?.questions[0]?.id ?? "";
  Object.assign(fake.app, { view: { hasAskedToKeep: true }, draw, route: { screen: "editor", quiz: quiz.id, round: quiz.rounds[0]?.id, question: id } });
  fake.app.current = { quiz: setWanted(quiz, id, place, wanted, fake.env), media: [] };
  vi.spyOn(fake.store, "putMedia").mockResolvedValue(undefined);
  const question = (): Question => {
    const found = fake.app.current?.quiz.rounds[0]?.questions[0];
    if (!found) throw new Error("no question");
    return found;
  };
  return { fake, draw, files: questionFiles(fake.app, id, place), question, media: () => fake.app.current?.media ?? [] };
}

describe("a file picked in the editor for a place that waits for a part of one", () => {
  it.each(["question", "answer"] as const)("the %s's: the part is cut out, the place stops waiting, Undo makes it wait again", async (place) => {
    const { fake, draw, files, question, media } = editing(PART, place);
    expect(files.needsCut(mp3())).toBe(false);
    expect(await files.pick(mp3(), say)).toBeNull();
    expect(media().at(-1)?.source).toMatchObject({ from: 2, to: 5 });
    expect(question()[place === "question" ? "media" : "answerMedia"]?.id).toBe(media().at(-1)?.id);
    expect(question()[place === "question" ? "wanted" : "answerWanted"]).toBeUndefined();
    expect(draw).toHaveBeenCalledOnce();
    expect(fake.toasts.at(-1)?.message).toBe("Audio added");
    fake.toasts.at(-1)?.undo?.();
    expect(question()[place === "question" ? "wanted" : "answerWanted"]).toEqual(PART);
  });

  it("a picture for the answer is taken as ever: it is not what the answer waits for", () => {
    vi.stubGlobal("AudioEncoder", () => undefined);
    const { files } = editing(PART, "answer");
    expect(files.needsCut(new File(["x"], "a.wav", { type: "audio/wav" }))).toBe(false);
    expect(files.needsCut(new File(["x"], "a.png", { type: "image/png" }))).toBe(false);
  });

  it("a clip that must be cut is cut without the window only where a part is waited for", () => {
    vi.stubGlobal("AudioEncoder", () => undefined);
    const wav = new File(["x"], "a.wav", { type: "audio/wav" });
    const { fake, files, question } = editing(PART);
    expect(files.needsCut(wav)).toBe(false);
    const quiz = fake.app.current?.quiz;
    if (quiz) fake.app.change(editQuestion(quiz, question().id, { media: { id: "m1" } }));
    expect(files.needsCut(wav)).toBe(true);
  });

  it("a file that ends before the part is not taken; the cut window is offered where this browser can cut, around the part", async () => {
    const wanted = { ...PART, from: 12, to: 20 };
    const refusal = { text: "The file is shorter than the part that was asked for." };
    expect(await editing(wanted).files.pick(mp3(), say)).toEqual({ ...refusal, canBeCut: false });
    vi.stubGlobal("AudioEncoder", () => undefined);
    const { files, question } = editing(wanted);
    expect(await files.pick(mp3(), say)).toEqual({ ...refusal, canBeCut: true });
    expect(question().wanted).toEqual(wanted);
    openCutDialog.mockResolvedValue({ file: mp3(), source: { name: "ten-seconds.mp3", seconds: 10, from: 0, to: 10 } });
    expect(await files.cut(mp3(), new AbortController().signal)).toBeNull();
    expect(openCutDialog).toHaveBeenCalledWith(expect.objectContaining({ keep: expect.objectContaining({ from: 12, to: 20 }) as unknown }));
    expect(question().wanted).toBeUndefined();
  });
});

describe("a file that gets into a waiting, empty place another way than the wait's own", () => {
  const png = (): File => new File([Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (character) => character.charCodeAt(0))], "flag.png", { type: "image/png" });

  it("a clip cut in the window for a waiting question: the wait ends with Undo, which makes it wait again", async () => {
    const { fake, files, question, media } = editing(PART);
    vi.stubGlobal("AudioEncoder", () => undefined);
    openCutDialog.mockResolvedValue({ file: mp3(), source: { name: "ten-seconds.mp3", seconds: 10, from: 0, to: 10 } });
    expect(await files.cut(mp3(), new AbortController().signal)).toBeNull();
    expect(question().wanted).toBeUndefined();
    await vi.waitFor(() => { expect(fake.toasts.at(-1)?.message).toBe("Audio added"); });
    fake.toasts.at(-1)?.undo?.();
    expect(question()).toMatchObject({ kind: "audio", wanted: PART });
    expect(question().media).toBeUndefined();
    expect(media()).toHaveLength(1);
  });

  it("the wrong file for a waiting answer — a picture: the wait is not lost for good", async () => {
    const { fake, files, question } = editing(PART, "answer");
    expect(await files.pick(png(), say)).toBeNull();
    expect(question().answerWanted).toBeUndefined();
    expect(question().answerMedia).toBeDefined();
    await vi.waitFor(() => { expect(fake.toasts.at(-1)?.message).toBe("The question no longer waits for a file"); });
    fake.toasts.at(-1)?.undo?.();
    expect(question().answerWanted).toEqual(PART);
    expect(question().answerMedia).toBeUndefined();
  });

  it("Undo after a file was swapped goes back to the question as it was then, not as it was when the picker was drawn", async () => {
    const { fake, files, question, media } = editing(PART);
    const old: MediaEntry = { id: "old", type: "audio", mime: "audio/mpeg", name: "old.mp3", bytes: 10, seconds: 3 };
    // Since the picker was drawn: the question got a clip and a new text, and stopped waiting.
    fake.app.change(editQuestion(fake.app.current?.quiz ?? pubNight(fake.env), question().id, { media: { id: "old" }, prompt: "Typed since" }), [old]);
    const then = question();
    vi.stubGlobal("AudioEncoder", () => undefined);
    openCutDialog.mockResolvedValue({ file: mp3(), source: { name: "ten-seconds.mp3", seconds: 10, from: 0, to: 10 } });
    expect(await files.cut(mp3(), new AbortController().signal)).toBeNull();
    expect(question().media?.id).toBe(media().at(-1)?.id);
    expect(fake.toasts.at(-1)?.message).toBe("Audio replaced");
    fake.toasts.at(-1)?.undo?.();
    expect(question()).toEqual(then);
  });

  it("a file taken off is given back to the question as it was then", () => {
    const { fake, files, question } = editing(PART);
    const old: MediaEntry = { id: "old", type: "audio", mime: "audio/mpeg", name: "old.mp3", bytes: 10, seconds: 3 };
    fake.app.change(editQuestion(fake.app.current?.quiz ?? pubNight(fake.env), question().id, { media: { id: "old" } }), [old]);
    const then = question();
    files.remove();
    expect(question().media).toBeUndefined();
    expect(fake.toasts.at(-1)?.message).toBe("Audio removed");
    fake.toasts.at(-1)?.undo?.();
    expect(question()).toEqual(then);
  });
});
