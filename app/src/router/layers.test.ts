// @vitest-environment jsdom
// The layers' history entries (router/layers.ts + steps.ts; code review 2026-12-11) against a history whose traversals
// land when the test says, in the order it says — as a browser that is slow, merges two `history.go` calls, drops one, or
// takes the person's own Back first. Whatever the order, history settles (an alert's answer never waits for ever), every
// open layer ends on its own entry, and an entry of a layer that is gone is stepped over.
import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { layerState, readLayerDepth, screenState } from "./history.ts";
import type * as LayersModule from "./layers.ts";
import type * as StepsModule from "./steps.ts";
import type * as RouterModule from "./router.ts";

type Layers = typeof LayersModule;
type Steps = typeof StepsModule;
type Router = typeof RouterModule;

interface Entry {
  readonly state: unknown;
  readonly url: string;
}

/** A session history: pushState and replaceState at once, `go` queued until the test lands it. */
class FakeHistory {
  readonly entries: Entry[];
  index: number;
  /** Deltas asked with `go` that have not landed. */
  queued: number[] = [];
  readonly pushed: Entry[] = [];

  constructor(entries: readonly Entry[], index = entries.length - 1) {
    this.entries = entries.map((entry) => ({ ...entry, url: urlOf(entry.url) }));
    this.index = index;
    showAddress(this.at().url);
  }

  get state(): unknown {
    return structuredClone(this.at().state);
  }

  get length(): number {
    return this.entries.length;
  }

  pushState(state: unknown, _unused: string, url?: string | URL | null): void {
    this.entries.splice(this.index + 1);
    const entry = { state: structuredClone(state), url: urlOf(url) };
    this.entries.push(entry);
    this.pushed.push(entry);
    this.index += 1;
    showAddress(entry.url);
  }

  replaceState(state: unknown, _unused: string, url?: string | URL | null): void {
    this.entries[this.index] = { state: structuredClone(state), url: urlOf(url) };
    showAddress(this.at().url);
  }

  go(delta = 0): void {
    this.queued.push(delta);
  }

  back(): void {
    this.go(-1);
  }

  /** Lands the oldest traversal asked for. */
  land(): void {
    const delta = this.queued.shift();
    if (delta !== undefined) this.traverse(delta);
  }

  /** Lands only the newest traversal asked for: the browser let it replace the older ones. */
  landNewestOnly(): void {
    const delta = this.queued.at(-1);
    this.queued = [];
    if (delta !== undefined) this.traverse(delta);
  }

  /** Forgets the oldest traversal asked for: a browser that dropped it. */
  drop(): void {
    this.queued.shift();
  }

  /** The person follows a link (a hash) now: a new entry of the browser's own, and its `popstate`. */
  follow(url: string): void {
    this.entries.splice(this.index + 1);
    this.entries.push({ state: null, url: urlOf(url) });
    this.traverse(1);
  }

  /** Lands the oldest traversal from the entry it was asked on, taking the entries after that one away (Chromium). */
  landFrom(asked: number): void {
    const delta = this.queued.shift() ?? 0;
    this.entries.splice(asked + 1);
    this.index = asked;
    this.traverse(delta);
  }

  /** The person's own Back or Forward, now, before anything the app asked for. */
  user(delta: number): void {
    this.traverse(delta);
  }

  private at(): Entry {
    const entry = this.entries[this.index];
    if (entry === undefined) throw new Error(`no entry at ${String(this.index)}`);
    return entry;
  }

  private traverse(delta: number): void {
    const target = this.index + delta;
    if (delta === 0 || target < 0 || target >= this.entries.length) return; // out of range: nothing happens
    this.index = target;
    showAddress(this.at().url);
    window.dispatchEvent(new PopStateEvent("popstate", { state: this.state }));
  }
}

/** jsdom's own history, which keeps `location` in step with the fake's entry on show. */
const realHistory = window.history;
const showAddress = (url: string): void => { realHistory.replaceState(null, "", url); };
const urlOf = (url: string | URL | null | undefined): string => new URL(url ?? location.href, location.origin).href;

/** A `<dialog>` with the modal part jsdom leaves out: `close()` takes `open` away at once and fires `close` a task later. */
function dialog(): HTMLDialogElement {
  const element = document.createElement("dialog");
  Object.defineProperty(element, "showModal", { value: () => { element.setAttribute("open", ""); } });
  Object.defineProperty(element, "close", {
    value: () => {
      if (!element.open) return;
      element.removeAttribute("open");
      setTimeout(() => { element.dispatchEvent(new Event("close")); }, 0);
    },
  });
  document.body.append(element);
  return element;
}

const HOME: Entry = { state: screenState(false), url: "/" };
const TEAMS: Entry = { state: screenState(true), url: "/#/teams" };
/** The entry of a layer over Teams at a depth, at an address of its own (a sheet's deep link) or the screen's. */
const overTeams = (depth: number, hash = "#/teams"): Entry => ({ state: layerState(TEAMS.state, depth), url: `/${hash}` });

let fake: FakeHistory;
let layers: Layers;
let steps: Steps;
/** Listeners the modules under test added to window: removed after each test, so no earlier test's module listens on. */
let added: [string, EventListenerOrEventListenerObject][] = [];

/** Fresh modules over a history: one page load (main.ts calls `leaveStaleLayerEntry` once the first screen is shown). */
async function load(entries: readonly Entry[], index?: number): Promise<void> {
  fake = new FakeHistory(entries, index);
  vi.stubGlobal("history", fake);
  vi.resetModules();
  layers = await import("./layers.ts");
  steps = await import("./steps.ts");
}

/** Opens a dialog as a layer. */
function open(options: Parameters<Layers["openLayer"]>[1] = {}): HTMLDialogElement {
  const element = dialog();
  element.showModal();
  layers.openLayer(element, options);
  return element;
}

/** Closes a dialog by hand (✕, Escape, a choice) and lets its `close` event fire. */
function closeByHand(element: HTMLDialogElement): void {
  element.close();
  vi.advanceTimersByTime(0);
}

/** Whether history has settled now: an alert's answer would go on. */
async function isSettled(): Promise<boolean> {
  let done = false;
  void steps.historySettled().then(() => { done = true; });
  await Promise.resolve();
  return done;
}

const depthOnShow = (): number => readLayerDepth(fake.state);

beforeEach(() => {
  vi.useFakeTimers();
  added = [];
  const addListener = window.addEventListener.bind(window);
  vi.spyOn(window, "addEventListener").mockImplementation((type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) => {
    if (listener === null) return;
    added.push([type, listener]);
    addListener(type, listener, options);
  });
});

afterEach(() => {
  for (const [type, listener] of added) window.removeEventListener(type, listener);
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("a step back on its way never leaves history unsettled", () => {
  it("two steps in flight and one popstate (the browser kept only the newer): settled, and the next layer gets its entry", async () => {
    await load([HOME, TEAMS, overTeams(1), overTeams(2)]); // reloaded with two layers open
    layers.leaveStaleLayerEntry(); // steps back 2
    fake.user(-1); // the person's Back lands first, on an entry of a layer that is gone: one more step
    expect(fake.queued).toEqual([-2, -1]);
    fake.landNewestOnly();
    expect(depthOnShow()).toBe(0);
    expect(await isSettled()).toBe(true);
    open();
    expect(depthOnShow()).toBe(1);
    expect(fake.pushed).toHaveLength(1);
  });

  it("two steps in flight, the older lands and the newer is lost: settled at once, both aimed at the screen's entry", async () => {
    await load([HOME, TEAMS, overTeams(1), overTeams(2), overTeams(3)]);
    layers.leaveStaleLayerEntry(); // steps back 3
    fake.user(-1); // onto depth 2, a layer that is gone: steps back 2 more
    expect(fake.queued).toEqual([-3, -2]);
    fake.land(); // the older one: from depth 2 three entries back, to Home's
    fake.drop();
    expect(depthOnShow()).toBe(0);
    expect(await isSettled()).toBe(true);
    open();
    expect(fake.pushed).toHaveLength(1);
  });

  it("the timeout path: a step the browser never lands is given up, an alert's answer goes on and the next layer is written", async () => {
    await load([HOME, TEAMS]);
    layers.leaveStaleLayerEntry();
    const menu = open();
    closeByHand(menu); // steps back over its entry; this browser drops it
    expect(fake.queued).toEqual([-1]);
    fake.drop();
    let answered = false;
    void steps.historySettled().then(() => { answered = true; });
    const sheet = open({ hash: "#help" });
    vi.advanceTimersByTime(steps.STEP_TIMEOUT_MS);
    await Promise.resolve();
    expect(answered).toBe(true);
    expect(sheet.open).toBe(true);
    // The dropped step left the menu's entry on show: the sheet's entry takes its place instead of going over it.
    expect(fake.entries.map((entry) => readLayerDepth(entry.state))).toEqual([0, 0, 1]);
    expect(new URL(fake.entries[2]?.url ?? "").hash).toBe("#help");
  });

  it("a Back of the person's own while a step is on its way: both land, each layer goes once, history settles", async () => {
    await load([HOME, TEAMS]);
    layers.leaveStaleLayerEntry();
    const menu = open();
    const sheet = open({ hash: "#settings" });
    expect(fake.entries.map((entry) => readLayerDepth(entry.state))).toEqual([0, 0, 1, 2]);
    closeByHand(sheet); // its step back is asked …
    fake.user(-1); // … and the person's Back lands first: it reaches the depth the step aimed at
    expect(menu.open).toBe(true);
    expect(await isSettled()).toBe(true);
    fake.land(); // the step lands after it: one more entry back, a Back like any other — the menu closes
    vi.advanceTimersByTime(0);
    expect(menu.open).toBe(false);
    expect(depthOnShow()).toBe(0);
    expect(fake.index).toBe(1);
    expect(await isSettled()).toBe(true);
    open();
    expect(fake.entries.map((entry) => readLayerDepth(entry.state))).toEqual([0, 0, 1]);
  });

  it("never stays unsettled, whatever a browser does with the steps and the person's own Backs and Forwards (property)", async () => {
    type Move = "open" | "close" | "back" | "forward" | "land" | "drop" | "newest";
    const moves = fc.array(fc.constantFrom<Move>("open", "close", "back", "forward", "land", "drop", "newest"), { maxLength: 25 });
    await fc.assert(fc.asyncProperty(moves, async (sequence) => {
      for (const [type, listener] of added) window.removeEventListener(type, listener);
      added = [];
      vi.clearAllTimers();
      await load([HOME, TEAMS]);
      layers.leaveStaleLayerEntry();
      const shown: HTMLDialogElement[] = [];
      for (const move of sequence) {
        if (move === "open") shown.push(open());
        else if (move === "close") {
          const top = shown.findLast((element) => element.open);
          if (top !== undefined) closeByHand(top);
        } else if (move === "back") fake.user(-1);
        else if (move === "forward") fake.user(1);
        else if (move === "land") fake.land();
        else if (move === "drop") fake.drop();
        else fake.landNewestOnly();
        vi.advanceTimersByTime(0);
      }
      vi.advanceTimersByTime(steps.STEP_TIMEOUT_MS);
      expect(await isSettled()).toBe(true);
    }), { numRuns: 150 });
  });
});

describe("entries of layers that are gone", () => {
  it("a held entry whose request was overtaken goes too: after the sheet over it closes, Back leaves the screen", async () => {
    await load([HOME, TEAMS]);
    layers.leaveStaleLayerEntry();
    const menu = open();
    layers.keepEntry(menu, "hold"); // Help tapped in the menu: its code is on its way
    menu.close();
    vi.advanceTimersByTime(0);
    const share = open({ hash: "#share" }); // Share from the header first
    expect(fake.entries.map((entry) => readLayerDepth(entry.state))).toEqual([0, 0, 1, 2]);
    layers.dropKeptEntry(menu); // what main.ts did before: refused, Share is on top
    layers.forgetKeptEntry(menu); // Help was overtaken: nothing gives the entry back
    closeByHand(share);
    fake.land(); // onto the menu's entry: a layer that is gone, stepped over
    expect(fake.queued).toEqual([-1]);
    fake.land();
    expect(depthOnShow()).toBe(0);
    expect(fake.index).toBe(1);
    expect(await isSettled()).toBe(true);
  });

  it("a held entry of an item whose sheet opened stays under it, and the menu shows again on it", async () => {
    await load([HOME, TEAMS]);
    layers.leaveStaleLayerEntry();
    const menu = open();
    layers.keepEntry(menu, "hold");
    menu.close();
    vi.advanceTimersByTime(0);
    const help = open({ hash: "#help" });
    layers.dropKeptEntry(menu); // the sheet is on top: the menu keeps its entry
    closeByHand(help);
    fake.land();
    menu.showModal();
    layers.openLayer(menu); // menu-return.ts shows it again over its own entry
    expect(fake.index).toBe(2);
    expect(depthOnShow()).toBe(1);
    expect(fake.pushed).toHaveLength(2);
  });

  it("a link followed before the closed menu's step landed: the step takes it away, the app follows it again", async () => {
    await load([HOME]);
    layers.leaveStaleLayerEntry();
    const menu = open();
    closeByHand(menu); // its step back is on its way
    expect(fake.queued).toEqual([-1]);
    fake.follow("/#help"); // the person's tap on Help, at once
    expect(steps.isStepping()).toBe(true); // that was not the step
    fake.landFrom(1); // the step lands from the menu's entry: Help's entry is gone
    expect(fake.entries.map((entry) => new URL(entry.url).hash)).toEqual(["", ""]);
    expect(fake.index).toBe(0);
    expect(location.hash).toBe("#help"); // followed again: its hashchange opens Help
    expect(await isSettled()).toBe(true);
  });

  it("a Back of the person's own while a step is on its way is no new entry: nothing is followed again", async () => {
    await load([HOME, TEAMS]);
    layers.leaveStaleLayerEntry();
    const menu = open();
    closeByHand(menu);
    fake.user(-1); // Back to Home before the step landed
    fake.land();
    expect(location.hash).toBe("");
    expect(await isSettled()).toBe(true);
  });

  it("a sheet whose code failed reloads the page: no step cancels the reload, the new page steps over the menu's entry", async () => {
    vi.doMock("../state.ts", () => ({ isReloading: () => true })); // pwa.ts reloadPage() ran for the failed chunk
    await load([HOME]);
    layers.leaveStaleLayerEntry();
    const menu = open();
    layers.keepEntry(menu, "hold"); // Help tapped in the menu: its chunk fails
    menu.close();
    vi.advanceTimersByTime(0);
    layers.dropKeptEntry(menu); // nothing opened: the entry would go, but a step now would cancel the reload
    expect(fake.queued).toEqual([]);
    expect(steps.isStepping()).toBe(false);
    vi.doUnmock("../state.ts");
    await load(fake.entries, fake.index); // the reloaded page
    layers.leaveStaleLayerEntry();
    expect(fake.queued).toEqual([-1]);
    fake.land();
    expect(fake.index).toBe(0);
    expect(await isSettled()).toBe(true);
  });

  it("reload with a sheet open over a tool: the old entry is stepped over, the sheet its deep link opens gets one of its own, Back closes it", async () => {
    await load([HOME, TEAMS, overTeams(1, "#help")]);
    layers.leaveStaleLayerEntry();
    expect(fake.queued).toEqual([-1]);
    const help = open({ hash: "#help" }); // its code arrived before the step landed: its entry waits
    expect(fake.pushed).toHaveLength(0);
    fake.land();
    expect(fake.entries.map((entry) => [readLayerDepth(entry.state), new URL(entry.url).hash])).toEqual([[0, ""], [0, "#/teams"], [1, "#help"]]);
    fake.user(-1);
    vi.advanceTimersByTime(0);
    expect(help.open).toBe(false);
    expect(location.hash).toBe("#/teams");
    expect(await isSettled()).toBe(true);
  });
});

describe("the router and an entry of a layer that is gone", () => {
  it("over another screen: no tool is shown for it; the screen is the one the step lands on, shown once", async () => {
    await load([HOME, TEAMS, overTeams(1)], 0); // on Home; Forward leads to Teams and a menu closed there
    const router: Router = await import("./router.ts");
    const shown: string[] = [];
    router.createRouter({ ids: ["teams"], onScreen: (route) => { shown.push(route.kind === "home" ? "home" : route.id); } }).start();
    layers.leaveStaleLayerEntry();
    fake.user(2); // the long press on Forward: straight onto the closed menu's entry over Teams
    vi.advanceTimersByTime(0);
    expect(shown).toEqual(["home"]); // Teams is not mounted for an entry about to be left
    expect(location.hash).toBe(""); // its address is the screen's on show, so the hashchange after it opens nothing
    fake.land();
    vi.advanceTimersByTime(0);
    expect(shown).toEqual(["home", "teams"]);
    expect(fake.index).toBe(1);
    expect(layers.isSteppedOver(fake.state)).toBe(false);
  });

  it("knows an entry no open layer owns from one that an open layer owns", async () => {
    await load([HOME, TEAMS]);
    layers.leaveStaleLayerEntry();
    expect(layers.isSteppedOver(TEAMS.state)).toBe(false);
    expect(layers.isSteppedOver(overTeams(1).state)).toBe(true);
    open();
    expect(layers.isSteppedOver(overTeams(1).state)).toBe(false);
    expect(layers.isSteppedOver(overTeams(2).state)).toBe(true);
  });
});
