// @vitest-environment jsdom
// What is on show while free clips come in (agents media SPEC §7, PLAN MD-09): the quiz screen's line asks for the
// person's own files alone and says quietly how many clips are fetched — with the assistant's switch off too —, the
// library's line of a quiz from the inbox says how many files it waits for, and the list of what was done names the act.
import { fillWanted, wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountNotice } from "../src/agent/inbox-notice.ts";
import { createAgentState, startAgentSession } from "../src/agent/session.ts";
import { openAgentSheet } from "../src/agent/sheet.ts";
import { freeName } from "../src/app/library-load.ts";
import { inboxStore } from "../src/storage/agent-inbox.ts";
import { takeGame } from "../src/storage/game.ts";
import { askBeforeClips } from "../src/storage/clip-consent.ts";
import { showLine } from "../src/wanted/line.ts";
import { BUDGET_CLIPS, REST_MS } from "../src/wanted/queue.ts";
import { stubDialogs } from "./agent-remote-door.ts";
import { type ClipsApp, clipsApp, commonsWith, free, questionIds, waitingQuiz } from "./clips-app.ts";
import { openOn } from "./agent-app.ts";
import { OGG_SOUND, commonsApi, failed } from "./wikimedia.ts";

vi.mock("../src/media/clip.ts", async () => ({ prepareClip: (await import("./clip-files.ts")).tried }));

stubDialogs();
afterEach(() => { vi.unstubAllGlobals(); });

const OWN = { type: "audio", what: "The opera part" } as const;
const SOUND = { "File:A.ogg": OGG_SOUND };
const services = { freeName, takeGame };

/** The quiz screen's line of an open quiz. */
async function lineOf(app: ClipsApp, quizId: string): Promise<{ readonly text: () => string | null; readonly work: () => string }> {
  await openOn(app.fake, { screen: "quiz", quiz: quizId });
  const place = document.createElement("div");
  app.fake.app.host.append(place);
  showLine(app.fake.app, quizId, place);
  const text = (): HTMLElement | null => place.querySelector("[data-wanted-text]");
  return {
    text: () => (text()?.hidden === true ? null : (text()?.textContent ?? "")),
    work: () => place.querySelector("[data-wanted-work]")?.textContent ?? "",
  };
}

/** Commons that answers once `open` is called. */
async function heldCommons(files: Readonly<Record<string, object>>): Promise<() => void> {
  await commonsWith(files);
  const answer = globalThis.fetch;
  const { promise, resolve } = Promise.withResolvers<undefined>();
  vi.stubGlobal("fetch", async (address: string, init?: RequestInit) => { await promise; return answer(address, init); });
  return () => { resolve(undefined); };
}

describe("the quiz screen's line", () => {
  it("asks for the person's own files and says how many free clips are fetched, until they are in", async () => {
    const app = clipsApp();
    const open = await heldCommons(SOUND);
    const quiz = await waitingQuiz(app, [free("A.ogg"), OWN]);
    const line = await lineOf(app, quiz.id);
    expect(line.text()).toBe("Add the file this quiz is waiting for");
    expect(line.work()).toBe("Fetching 1 free clip…");
    await vi.waitFor(() => { expect(app.fake.held).toBeGreaterThan(0); });
    expect(line.work()).toBe("Fetching 1 free clip…");
    open();
    await vi.waitFor(() => { expect(app.fake.held).toBe(0); });
    expect(line.work()).toBe("");
    expect(line.text()).toBe("Add the file this quiz is waiting for");
  });

  it("asks for nothing while only free clips are missing, and for the file itself once one cannot be had", async () => {
    const app = clipsApp();
    const open = await heldCommons({});
    const line = await lineOf(app, (await waitingQuiz(app, [free("A.ogg")])).id);
    expect(line.text()).toBeNull();
    expect(line.work()).toBe("Fetching 1 free clip…");
    open();
    await vi.waitFor(() => { expect(line.text()).toBe("Add the file this quiz is waiting for"); });
    expect(line.work()).toBe("");
  });

  it("without a connection counts the clip among the files to add: the person can add their own", async () => {
    const app = clipsApp();
    vi.stubGlobal("navigator", { onLine: false });
    await commonsWith(SOUND, { "commons.wikimedia.org": failed });
    const line = await lineOf(app, (await waitingQuiz(app, [free("A.ogg"), OWN])).id);
    await vi.waitFor(() => { expect(line.text()).toBe("Add the 2 files this quiz is waiting for"); });
    vi.stubGlobal("navigator", { onLine: true });
    await commonsWith(SOUND, { "commons.wikimedia.org": commonsApi(SOUND) });
    window.dispatchEvent(new Event("online"));
    expect(line.work()).toBe("Fetching 1 free clip…");
    await vi.waitFor(() => { expect(line.text()).toBe("Add the file this quiz is waiting for"); });
  });
});

describe("the library's line of a quiz from the inbox", () => {
  it("says how many files the person has to add — not the free clips —, and counts again when the quiz changes", async () => {
    const app = clipsApp();
    const { app: creator, store, env } = app.fake;
    const quiz = await waitingQuiz(app, [OWN, free("A.ogg"), OWN]);
    creator.library = await store.list();
    const state = createAgentState(creator, services);
    state.arrived.push({ quizId: quiz.id, name: quiz.name, isShort: false, host: "claude.ai" });
    mountNotice(state, inboxStore(undefined));
    const text = (): string | null | undefined => creator.host.querySelector("[data-agent-arrived] p")?.textContent;
    await vi.waitFor(() => { expect(text()).toBe("claude.ai made a quiz while Quizmage was closed: Pub night · 2 files to add"); });
    const filled = fillWanted(quiz, questionIds(quiz)[0] ?? "", "question", "own-file", env.registries);
    expect(wantedFiles(filled)).toHaveLength(2);
    await store.put(filled, []);
    creator.library = await store.list();
    creator.host.append(document.createElement("section")); // the library is drawn again
    await vi.waitFor(() => { expect(text()).toContain("· 1 file to add"); });
  });
});

describe("the list of what the assistant did", () => {
  it("says what became of a clip, in the place of the tool's own line; what was not done reads as asked", async () => {
    const app = clipsApp();
    const { app: creator } = app.fake;
    const quiz = await waitingQuiz(app, [OWN]);
    const state = createAgentState(creator, services);
    const session = startAgentSession(creator);
    const [first, second] = questionIds(quiz);
    await session.run("set_media", { quizId: quiz.id, questionId: second, type: "audio", want: "A bird" });
    await session.run("set_media", { quizId: quiz.id, questionId: first, from: 400, to: 1 });
    await session.run("set_media", { quizId: quiz.id, questionId: second, remove: true });
    expect(session.log.map((entry) => [entry.act, entry.outcome])).toEqual([["asked", "done"], [undefined, "notDone"], [undefined, "done"]]);
    openAgentSheet(state);
    expect([...creator.host.querySelectorAll(".quiz-agent-log-what")].map((line) => line.textContent)).toEqual(["Changed what a question plays · Pub night", "Change what a question plays · Pub night", "Asked for a file · Pub night"]);
    session.stop();
  });
});

describe("free clips that are not on their way", () => {
  it("say why they wait, instead of \"fetching\" (review A8)", async () => {
    const app = clipsApp();
    await commonsWith(SOUND);
    vi.spyOn(app.fake.store, "putMedia").mockRejectedValue(new DOMException("full", "QuotaExceededError"));
    const quiz = await waitingQuiz(app, [free("A.ogg")]);
    const line = await lineOf(app, quiz.id);
    await vi.waitFor(() => { expect(line.work()).toBe("1 free clip is waiting: this device has no room. Quizmage tries again by itself."); });
    // Not on its way: it is a file the person may add, like any other.
    expect(line.text()).toBe("Add the file this quiz is waiting for");
    app.fake.close();
  });

  it("of a quiz that came from a file wait for the person's tap: nothing is downloaded before \"Fetch the free clip\" (review B3)", async () => {
    const app = clipsApp();
    const asked = await commonsWith(SOUND);
    const quiz = await waitingQuiz(app, [free("A.ogg"), OWN]);
    askBeforeClips(app.fake.app.context.storage.prefs, quiz.id);
    const line = await lineOf(app, quiz.id);
    const button = (): HTMLButtonElement | null => app.fake.app.host.querySelector<HTMLButtonElement>("[data-wanted-fetch]");
    await vi.waitFor(() => { expect(line.work()).toBe("This quiz names 1 free clip on Wikimedia Commons. Nothing is downloaded until you say so."); });
    expect([button()?.hidden, button()?.textContent]).toEqual([false, "Fetch the free clip"]);
    expect(asked).toEqual([]);
    button()?.click();
    expect(button()?.hidden).toBe(true);
    expect(line.work()).toBe("Fetching 1 free clip…");
    await vi.waitFor(() => { expect(asked.length).toBeGreaterThan(0); });
    await vi.waitFor(() => { expect(app.fake.held).toBe(0); });
  });

  it("beyond the visit's share wait for the tap as \"more\": only then has it fetched some", async () => {
    const app = clipsApp();
    // None of them is on Commons: each costs one question, and no download.
    await commonsWith({});
    const quiz = await waitingQuiz(app, Array.from({ length: BUDGET_CLIPS + 2 }, (_, index) => free(`S${String(index)}.ogg`)));
    await lineOf(app, quiz.id);
    const button = app.fake.app.host.querySelector<HTMLButtonElement>("[data-wanted-fetch]");
    await vi.waitFor(() => { expect([button?.hidden, button?.textContent]).toEqual([false, "Fetch 2 more clips"]); });
    app.fake.close();
  });
});

describe("a clip that cannot be had now", () => {
  it.each([
    { why: "the device is full", isOffline: false },
    { why: "there is no connection", isOffline: true },
  ])("because $why is not asked for again by every drawing of the screen, but after a minute", async ({ isOffline }) => {
    const app = clipsApp();
    const asked = await commonsWith(SOUND, isOffline ? { "commons.wikimedia.org": failed } : {});
    if (isOffline) vi.stubGlobal("navigator", { onLine: false });
    else vi.spyOn(app.fake.store, "putMedia").mockRejectedValue(new DOMException("full", "QuotaExceededError"));
    const now = vi.spyOn(performance, "now").mockReturnValue(0);
    const quiz = await waitingQuiz(app, [free("A.ogg")]);
    await openOn(app.fake, { screen: "quiz", quiz: quiz.id });
    const { app: creator } = app.fake;
    // As the real screen: every drawing makes a new line, and the line asks for the clips. The bound ends a loop that a
    // broken rest would run for ever.
    let draws = 0;
    const draw = (): void => {
      draws += 1;
      if (draws > 20) return;
      const place = document.createElement("div");
      creator.host.replaceChildren(place);
      showLine(creator, quiz.id, place);
    };
    Object.assign(creator, { draw });
    const text = (): Element | null => creator.host.querySelector("[data-wanted-text]:not([hidden])");
    draw();
    await vi.waitFor(() => { expect(text()?.textContent).toBe("Add the file this quiz is waiting for"); });
    for (let time = 0; time < 3; time += 1) {
      draw();
      await new Promise((resolve) => { setTimeout(resolve, 20); });
    }
    expect(draws).toBeLessThan(10);
    const before = asked.length;
    expect(before).toBeGreaterThan(0);
    now.mockReturnValue(REST_MS);
    draw();
    await vi.waitFor(() => { expect(asked.length).toBeGreaterThan(before); });
    now.mockRestore();
  });
});
