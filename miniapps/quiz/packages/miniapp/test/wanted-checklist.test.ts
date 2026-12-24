// @vitest-environment jsdom
// The checklist behind "Files to add" (wanted/checklist.ts; agents media SPEC §7): which rows it has, where several picked
// files go, one fill after another, and what a row does after it. Filling itself is tested in wanted-fill.test.ts; here
// the cut is the real copy of packets and the browser's try of a clip is stood in for.
import { type Quiz, addQuestion, editQuestion, setQuestionKind } from "@simeonts/quizzard-quiz-core";
import { type WantedFile, setWanted, wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import { afterEach, describe, expect, it, vi } from "vitest";
import type * as Convert from "../src/media/cut/convert.ts";
import type { Route } from "../src/app/routes.ts";
import { type Checklist, checklistOf, tellChecklist } from "../src/wanted/checklist.ts";
import type { WantedRow } from "../src/wanted/rows.ts";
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

const sound = (what: string, more: Partial<WantedFile> = {}): WantedFile => ({ type: "audio", what, ...more });
const SCENE: WantedFile = { type: "video", what: "The last scene of Casablanca" };
const mp3 = (name: string): File => new File([clipFile("ten-seconds.mp3", "audio/mpeg")], name, { type: "audio/mpeg" });
const mp4 = (name: string): File => new File([clipFile("clip.mp4", "video/mp4")], name, { type: "video/mp4" });

interface Night {
  readonly fake: FakeApp;
  readonly list: Checklist;
  readonly quiz: () => Quiz;
  /** The rows as "number state words". */
  readonly shown: () => string[];
  readonly row: (index: number) => WantedRow;
  /** Settles once nothing is being added. */
  readonly idle: () => Promise<void>;
}

/** The creator on a quiz of one round that waits for the given files, one question each. */
function night(...wanted: readonly WantedFile[]): Night {
  const fake = fakeApp();
  let quiz = pubNight(fake.env);
  const round = quiz.rounds[0]?.id ?? "";
  while ((quiz.rounds[0]?.questions.length ?? 0) < wanted.length) quiz = addQuestion(quiz, round, {}, fake.env);
  wanted.forEach((file, index) => { quiz = setWanted(quiz, quiz.rounds[0]?.questions[index]?.id ?? "", "question", file, fake.env); });
  const route: Route = { screen: "quiz", quiz: quiz.id };
  Object.assign(fake.app, { view: { hasAskedToKeep: true }, route, current: { quiz, media: [] } });
  vi.spyOn(fake.store, "putMedia").mockResolvedValue(undefined);
  const list = checklistOf(fake.app, quiz.id);
  return {
    fake, list,
    quiz: () => fake.app.current?.quiz ?? quiz,
    shown: () => list.rows().map((row) => `${String(row.number)} ${row.state.kind} ${row.slot.wanted.what}`),
    row: (index) => {
      const row = list.rows()[index];
      if (!row) throw new Error(`no row ${String(index)}`);
      return row;
    },
    idle: () => vi.waitFor(() => { expect(list.rows().filter((row) => row.state.kind === "waiting" || row.state.kind === "working")).toEqual([]); }),
  };
}

afterEach(() => { cutClip.mockReset(); });

describe("several files picked at once", () => {
  it("go to the rows their names fit; the others wait for the person's tap, and a file no row waits for is named", async () => {
    const { list, shown, row, idle } = night(sound("Mila Rodino"), sound("The opera part", { name: "Bohemian Rhapsody" }), SCENE, sound("Something slow"));
    list.pickMany([mp3("mila rodino.mp3"), mp4("Casablanca last scene.mp4"), mp3("track07.mp3"), new File(["x"], "notes.pdf", { type: "application/pdf" })]);
    expect(list.unplaced().map((file) => file.name)).toEqual(["track07.mp3"]);
    expect(list.unfit()).toEqual(["notes.pdf"]);
    expect(list.rowsFor(mp3("track07.mp3")).map((one) => one.number)).toEqual([2, 4]);
    await idle();
    expect(shown()).toEqual(["1 filled Mila Rodino", "2 open The opera part", "3 filled The last scene of Casablanca", "4 open Something slow"]);

    const [unplaced] = list.unplaced();
    if (unplaced) list.fill(row(3).key, unplaced);
    expect(list.unplaced()).toEqual([]);
    await idle();
    expect(row(3).state).toMatchObject({ kind: "filled", entry: { name: "track07.mp3" } });
  });

  it("a leading number is the place in the whole checklist, the filled rows too", async () => {
    const { list, row, idle } = night(sound("Alpha"), sound("Beta"), sound("Gamma"));
    list.pickMany([mp3("alpha.mp3")]);
    await idle();
    list.pickMany([mp3("03.mp3")]);
    await idle();
    expect(row(2).state).toMatchObject({ kind: "filled", entry: { name: "03.mp3" } });
  });

  it("a file for a row that has its file already is not put anywhere, and is named", async () => {
    const { list, shown, idle } = night(sound("Alpha"), sound("Beta"));
    list.pickMany([mp3("alpha.mp3")]);
    await idle();
    list.pickMany([mp3("alpha.mp3"), mp3("beta.mp3")]);
    await idle();
    expect(list.unfit()).toEqual(["alpha.mp3"]);
    expect(shown()).toEqual(["1 filled Alpha", "2 filled Beta"]);
  });

  it("a file left out is gone from the question; a file nothing waits for any more is not asked about", async () => {
    const { list, row, idle } = night(sound("Alpha"));
    list.pickMany([mp3("one.mp3"), mp3("two.mp3"), mp3("three.mp3")]);
    const [one] = list.unplaced();
    if (one) list.skip(one);
    expect(list.unplaced().map((file) => file.name)).toEqual(["two.mp3", "three.mp3"]);
    const [two] = list.unplaced();
    if (two) list.fill(row(0).key, two);
    await idle();
    expect(list.unplaced()).toEqual([]);
    expect(list.unfit()).toEqual(["three.mp3"]);
  });
});

describe("one after another", () => {
  it("the updates are held off while files are added, and a row says how far its cut is", async () => {
    for (const name of ["AudioEncoder", "VideoEncoder"]) vi.stubGlobal(name, () => undefined);
    const { fake, list, row, idle } = night({ ...SCENE, from: 0, to: 1 }, sound("Alpha"));
    const seen: unknown[] = [];
    cutClip.mockImplementation(({ onProgress }) => {
      onProgress(0.4);
      seen.push(row(0).state, row(1).state.kind, fake.held > 0);
      return Promise.resolve({ ok: true, blob: mp4("scene.mp4") });
    });
    list.fill(row(0).key, mp4("scene.mp4"));
    list.fill(row(1).key, mp3("alpha.mp3"));
    await idle();
    expect(seen).toEqual([expect.objectContaining({ kind: "working", share: 0.4 }), "waiting", true]);
    await vi.waitFor(() => { expect(fake.held).toBe(0); });
  });

  it("a file that is not taken leaves its row open with why; one the cut window can still save is kept for it", async () => {
    vi.stubGlobal("AudioEncoder", () => undefined);
    const { list, row, idle } = night(sound("Alpha", { from: 12, to: 20 }), sound("Beta"));
    const short = mp3("alpha.mp3");
    list.fill(row(0).key, short);
    list.fill(row(1).key, new File(["x"], "beta.pdf", { type: "application/pdf" }));
    await idle();
    expect(row(0).state).toEqual({ kind: "open", text: "The file is shorter than the part that was asked for.", cut: short });
    expect(row(1).state).toMatchObject({ kind: "open", cut: null });
    expect(row(1).state).toHaveProperty("text", expect.stringContaining("beta.pdf"));
  });

  it("without an encoder there is no window to offer", async () => {
    const { list, row, idle } = night(sound("Alpha", { from: 12, to: 20 }));
    list.fill(row(0).key, mp3("alpha.mp3"));
    await idle();
    expect(row(0).state).toMatchObject({ kind: "open", cut: null });
  });

  it("a fill that breaks is said in its row, and the next one still goes in", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { fake, list, row, idle } = night(sound("Alpha"), sound("Beta"));
    vi.spyOn(fake.app.env, "ids").mockImplementationOnce(() => { throw new Error("broken"); });
    list.fill(row(0).key, mp3("alpha.mp3"));
    list.fill(row(1).key, mp3("beta.mp3"));
    await idle();
    expect(row(0).state).toEqual({ kind: "open", text: "The file could not be added. Try again.", cut: null });
    expect(row(1).state.kind).toBe("filled");
  });

  it("cancelled while it waits or works: the row is open again", async () => {
    vi.stubGlobal("AudioEncoder", () => undefined);
    vi.stubGlobal("VideoEncoder", () => undefined);
    const { list, row, idle } = night({ ...SCENE, from: 0, to: 1 }, sound("Beta"));
    cutClip.mockImplementation(({ signal }) => {
      list.cancel(row(1).key);
      list.cancel(row(0).key);
      return Promise.resolve(signal.aborted ? { ok: false, reason: "cancelled" } : { ok: true, blob: mp4("scene.mp4") });
    });
    list.fill(row(0).key, mp4("scene.mp4"));
    list.fill(row(1).key, mp3("beta.mp3"));
    await idle();
    expect([row(0).state, row(1).state]).toEqual([{ kind: "open", text: null, cut: null }, { kind: "open", text: null, cut: null }]);
  });

  it("the quiz was left meanwhile, or a game is on: what is left waits and goes on when its screen is back", async () => {
    const { fake, list, row, shown, idle } = night(sound("Alpha"), sound("Beta"));
    const mine = fake.app.current;
    list.fill(row(0).key, mp3("alpha.mp3"));
    list.fill(row(1).key, mp3("beta.mp3"));
    fake.app.current = null;
    await vi.waitFor(() => { expect(fake.held).toBe(0); });
    expect(list.rows()).toEqual([]);
    fake.app.current = mine;
    fake.app.route = { screen: "play", quiz: list.quizId };
    list.resume();
    expect(shown()).toEqual(["1 waiting Alpha", "2 waiting Beta"]);
    fake.app.route = { screen: "quiz", quiz: list.quizId };
    list.resume();
    await idle();
    expect(shown()).toEqual(["1 filled Alpha", "2 filled Beta"]);
  });
});

describe("after a row was filled", () => {
  it("taken off: the question waits again, at once; Undo puts the same clip back", async () => {
    const { fake, list, quiz, row, idle } = night(sound("Alpha", { from: 2, to: 5 }));
    list.fill(row(0).key, mp3("alpha.mp3"));
    await idle();
    const filled = quiz().rounds[0]?.questions[0]?.media?.id;
    list.takeOff(row(0).key);
    expect(row(0).state).toEqual({ kind: "open", text: null, cut: null });
    expect(wantedFiles(quiz())).toHaveLength(1);
    expect(fake.toasts.at(-1)?.message).toBe("Audio removed");
    fake.toasts.at(-1)?.undo?.();
    expect(quiz().rounds[0]?.questions[0]?.media?.id).toBe(filled);
    expect(row(0).state).toMatchObject({ kind: "filled", entry: { id: filled, source: { from: 2, to: 5 } } });
    expect(wantedFiles(quiz())).toEqual([]);
  });

  it("Take off takes only the clip the row was filled with: a file put there since, in the editor, stays, and the row says so", async () => {
    const { fake, list, quiz, row, idle } = night(sound("Alpha", { from: 2, to: 5 }));
    list.fill(row(0).key, mp3("alpha.mp3"));
    await idle();
    const id = quiz().rounds[0]?.questions[0]?.id ?? "";
    fake.app.change(editQuestion(quiz(), id, { media: { id: "other" } }), [...(fake.app.current?.media ?? []), { id: "other", type: "audio", mime: "audio/mpeg", name: "other.mp3", bytes: 5, seconds: 2 }]);
    const [before, toasts] = [quiz(), fake.toasts.length];
    const heard = vi.fn();
    list.subscribe(heard);
    list.takeOff(row(0).key);
    expect(quiz()).toBe(before);
    expect(quiz().rounds[0]?.questions[0]).toMatchObject({ media: { id: "other" } });
    expect(wantedFiles(quiz())).toEqual([]);
    expect(row(0).state).toMatchObject({ kind: "filled", entry: { name: "other.mp3" }, text: "Another file is here now, so nothing was taken off. Change it in the question." });
    expect(fake.toasts).toHaveLength(toasts);
    expect(heard).toHaveBeenCalledWith(null);
  });

  it("the question asks for another file by the time the clip is cut: the row is open, says so, and the new request still waits", async () => {
    const { fake, list, quiz, row, idle } = night(sound("Alpha", { from: 2, to: 5 }));
    const id = quiz().rounds[0]?.questions[0]?.id ?? "";
    vi.spyOn(fake.store, "putMedia").mockImplementation(() => {
      fake.app.change(setWanted(quiz(), id, "question", sound("Omega", { from: 1, to: 2 }), fake.env));
      return Promise.resolve();
    });
    list.fill(row(0).key, mp3("alpha.mp3"));
    await idle();
    expect(row(0).state).toEqual({ kind: "open", text: "The question asks for another file now. Choose the file again.", cut: null });
    expect(row(0).slot.wanted).toMatchObject({ what: "Omega", from: 1, to: 2 });
    expect(quiz().rounds[0]?.questions[0]?.media).toBeUndefined();
  });

  it("told that the quiz was changed from outside, it tells who shows it, and goes on with what was left", async () => {
    const { fake, list, quiz, shown, row, idle } = night(sound("Alpha"), sound("Beta"));
    const heard = vi.fn();
    list.subscribe(heard);
    const id = quiz().rounds[0]?.questions[1]?.id ?? "";
    fake.app.change(setWanted(quiz(), id, "question", sound("Gamma"), fake.env));
    expect(heard).not.toHaveBeenCalled();
    tellChecklist(fake.app, "a quiz nobody has a list for");
    expect(heard).not.toHaveBeenCalled();
    tellChecklist(fake.app, list.quizId);
    expect(heard).toHaveBeenCalledExactlyOnceWith(null);
    expect(shown()).toEqual(["1 open Alpha", "2 open Gamma"]);
    // A file left waiting when a game began goes in once somebody says the quiz moved.
    fake.app.route = { screen: "play", quiz: list.quizId };
    list.fill(row(0).key, mp3("alpha.mp3"));
    expect(row(0).state.kind).toBe("waiting");
    fake.app.route = { screen: "quiz", quiz: list.quizId };
    list.quizChanged();
    await idle();
    expect(row(0).state.kind).toBe("filled");
  });

  it("the row shows the clip the question has now, and is gone with it", async () => {
    const { fake, list, quiz, row, idle } = night(sound("Alpha"), sound("Beta"));
    list.fill(row(0).key, mp3("alpha.mp3"));
    await idle();
    const id = quiz().rounds[0]?.questions[0]?.id ?? "";
    fake.app.change(editQuestion(quiz(), id, { media: { id: "other" } }), [{ id: "other", type: "audio", mime: "audio/mpeg", name: "other.mp3", bytes: 5, seconds: 2 }]);
    expect(row(0).state).toMatchObject({ kind: "filled", entry: { name: "other.mp3" } });
    fake.app.change(setQuestionKind(quiz(), id, "text", fake.env));
    expect(list.rows().map((one) => [one.number, one.slot.wanted.what])).toEqual([[1, "Beta"]]);
  });

  it("tells who listens about every change, with the row while a cut goes on; no more once they stopped", async () => {
    const { list, row, idle } = night(sound("Alpha"));
    const heard = vi.fn();
    const stop = list.subscribe(heard);
    list.fill(row(0).key, mp3("alpha.mp3"));
    await idle();
    expect(heard).toHaveBeenCalled();
    stop();
    heard.mockClear();
    list.takeOff(row(0).key);
    expect(heard).not.toHaveBeenCalled();
  });

  it("is one list a quiz for the whole visit", () => {
    const { fake, list } = night(sound("Alpha"));
    expect(checklistOf(fake.app, list.quizId)).toBe(list);
    expect(checklistOf(fake.app, "another")).not.toBe(list);
  });
});
