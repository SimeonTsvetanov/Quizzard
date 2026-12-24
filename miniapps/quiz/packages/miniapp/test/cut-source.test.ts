// @vitest-environment jsdom
// What a clip is a part of (`MediaEntry.source`, agents media SPEC §4) is written by every cut: the cut window's and the
// playlist's (the cut without a window: wanted-fill.test.ts). And the window opened with the part to keep already chosen.
import { type MediaEntry, type MediaSource, type Question, changeQuestion, editQuestion, setQuestionKind, withMedia } from "@simeonts/quizzard-quiz-core";
import { type WantedFile, setWanted } from "@simeonts/quizzard-quiz-core/wanted";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTranslator } from "../src/i18n/translate.ts";
import type * as Convert from "../src/media/cut/convert.ts";
import type { CutDialogOptions } from "../src/media/cut/dialog.ts";
import type { CutMade } from "../src/media/cut/made.ts";
import { withinSource } from "../src/media/cut/made.ts";
import { createTrim } from "../src/media/cut/trim.ts";
import { addPlaylist } from "../src/media/playlist.ts";
import { questionFiles } from "../src/screens/editor-files.ts";
import { type FakeApp, fakeApp, pubNight } from "./agent-app.ts";
import { clipFile } from "./clip-files.ts";

const { opened, answer } = vi.hoisted(() => ({ opened: [] as CutDialogOptions[], answer: { made: null as CutMade | null } }));

vi.mock("../src/media/cut/dialog.ts", () => ({
  openCutDialog: (options: CutDialogOptions) => {
    opened.push(options);
    return Promise.resolve(answer.made);
  },
}));
vi.mock("../src/media/clip.ts", async () => ({ prepareClip: (await import("./clip-files.ts")).tried }));
vi.mock("../src/media/cut/strip.ts", () => ({ drawStrip: () => Promise.resolve() }));
vi.mock("../src/media/cut/convert.ts", async (original) => {
  const real = await original<typeof Convert>();
  return { ...real, cutClip: ({ file }: Convert.CutOptions) => Promise.resolve({ ok: true, blob: new Blob([file], { type: "audio/mp4" }) }) };
});

const CREDIT = "Jane Doe · CC BY-SA 4.0 · Wikimedia Commons";
const OLD: MediaEntry = { id: "old", type: "audio", mime: "audio/mpeg", name: "anthem.mp3", bytes: 10, seconds: 20, credit: CREDIT, source: { name: "Mila Rodino.ogg", seconds: 185, from: 45, to: 65, commons: "File:Mila Rodino.ogg" } };
const ANOTHER: WantedFile = { type: "audio", what: "A better recording" };
const signal = new AbortController().signal;

/** A creator on a quiz whose first question plays {@link OLD}. */
function playing(): { readonly fake: FakeApp; readonly question: () => Question; readonly entry: () => MediaEntry | undefined } {
  const fake = fakeApp();
  Object.assign(fake.app, { view: { hasAskedToKeep: true } });
  const quiz = pubNight(fake.env);
  const id = quiz.rounds[0]?.questions[0]?.id ?? "";
  fake.app.current = { quiz: editQuestion(setQuestionKind(quiz, id, "audio", fake.env), id, { media: { id: OLD.id } }), media: withMedia([], OLD) };
  Object.assign(fake.app.media, { blob: (one: string) => (one === OLD.id ? clipFile("ten-seconds.mp3", "audio/mpeg") : undefined), url: () => null });
  const question = (): Question => {
    const found = fake.app.current?.quiz.rounds[0]?.questions[0];
    if (!found) throw new Error("no question");
    return found;
  };
  return { fake, question, entry: () => fake.app.current?.media.find((one) => one.id === question().media?.id) };
}

/** What the window answers with: a clip cut out of `file` at `source`. */
function windowMakes(source: MediaSource): void {
  answer.made = { file: clipFile("ten-seconds.mp3", "audio/mpeg"), source };
}

beforeEach(() => {
  opened.length = 0;
  answer.made = null;
  vi.stubGlobal("AudioEncoder", () => undefined);
});

describe("a cut in the window", () => {
  it("of a picked file: the clip says which part of which file it is", async () => {
    const { fake, question, entry } = playing();
    windowMakes({ name: "song.wav", seconds: 100, from: 3, to: 13 });
    expect(await questionFiles(fake.app, question().id).cut(new File(["RIFF"], "song.wav", { type: "audio/wav" }), signal)).toBeNull();
    expect(entry()).toMatchObject({ source: { name: "song.wav", seconds: 100, from: 3, to: 13 } });
    expect(entry()?.credit).toBeUndefined();
    expect(opened[0]).toMatchObject({ fits: false });
  });

  it("of the clip the question has: told by the file that one came from, with its credit; a file still waited for is waited for", async () => {
    const { fake, question, entry } = playing();
    if (fake.app.current) fake.app.change(setWanted(fake.app.current.quiz, question().id, "question", ANOTHER, fake.env));
    windowMakes({ name: "anthem.mp3", seconds: 20, from: 5, to: 15 });
    expect(await questionFiles(fake.app, question().id).cut(null, signal)).toBeNull();
    expect(entry()).toMatchObject({ credit: CREDIT, source: { name: "Mila Rodino.ogg", seconds: 185, from: 50, to: 60, commons: "File:Mila Rodino.ogg" } });
    expect(question().wanted).toEqual(ANOTHER);
    fake.toasts.at(-1)?.undo?.();
    expect(question()).toMatchObject({ media: { id: OLD.id }, wanted: ANOTHER });
  });

  it("of the clip the question had: another one took its place meanwhile and stays", async () => {
    const { fake, question } = playing();
    const files = questionFiles(fake.app, question().id);
    windowMakes({ from: 5, to: 15 });
    const cutting = files.cut(null, signal);
    if (fake.app.current) fake.app.change(changeQuestion(fake.app.current.quiz, question().id, (one) => ({ ...one, media: { id: "newer" } })));
    expect(await cutting).toBeNull();
    expect(question().media).toEqual({ id: "newer" });
  });

  it("opens with the part asked for; a file that fits can be left uncut without a word", async () => {
    const { fake, question } = playing();
    const before = question();
    expect(await questionFiles(fake.app, before.id).cut(clipFile("ten-seconds.mp3", "audio/mpeg"), signal, { from: 2, to: 5 })).toBeNull();
    expect(opened[0]).toMatchObject({ keep: { from: 2, to: 5 }, fits: true });
    expect(question()).toBe(before);
  });
});

describe("a part of a part", () => {
  it("is told by the first file; a piece that came out a little longer than asked never reaches past what was kept", () => {
    expect(withinSource({ name: "b.mp3", seconds: 3.2, from: 1, to: 3.2 }, { name: "a.mp3", seconds: 10, from: 2, to: 5 })).toEqual({ name: "a.mp3", seconds: 10, from: 3, to: 5 });
    expect(withinSource({ name: "b.mp3", seconds: 3.2, from: 1, to: 3.2 }, undefined)).toEqual({ name: "b.mp3", seconds: 3.2, from: 1, to: 3.2 });
  });
});

describe("the trim bar", () => {
  const partOf = async (seconds: number, keep?: { readonly from?: number; readonly to?: number }): Promise<readonly [number, number, number]> => {
    const trim = createTrim(document.createElement("audio"), new Blob(), false, createTranslator("en"), Promise.resolve(seconds), keep);
    await trim.ready;
    return [trim.start(), trim.end(), trim.length()];
  };

  it("opens on the whole clip, or on the part given", async () => {
    expect(await partOf(10)).toEqual([0, 10, 10]);
    expect(await partOf(10, { from: 2, to: 5 })).toEqual([2, 5, 10]);
    expect(await partOf(10, { from: 2 })).toEqual([2, 10, 10]);
  });

  it("an end past the clip's stands at its end; a part the clip does not have is the whole clip", async () => {
    expect(await partOf(10, { from: 2, to: 30 })).toEqual([2, 10, 10]);
    expect(await partOf(10, { from: 12, to: 30 })).toEqual([0, 10, 10]);
    expect(await partOf(10, { from: 5, to: 5.2 })).toEqual([0, 10, 10]);
  });
});

describe("a playlist", () => {
  it("a song cut to its question's time says so; one taken as it is has nothing to say", async () => {
    const fake = fakeApp();
    fake.app.current = { quiz: pubNight(fake.env), media: [] };
    const short = clipFile("ten-seconds.mp3", "audio/mpeg");
    const wav = new File([clipFile("ten-seconds.m4a", "audio/mp4")], "2 take.wav", { type: "audio/wav" });
    await addPlaylist(fake.app, [new File([short], "1 song.mp3", { type: "audio/mpeg" }), wav], () => undefined);
    const [whole, cut] = fake.app.current.media;
    expect(whole).toMatchObject({ name: "1 song.mp3" });
    expect(whole?.source).toBeUndefined();
    expect(cut).toMatchObject({ name: "2 take.m4a", source: { name: "2 take.wav", seconds: 10, from: 0, to: 10 } });
  });
});
