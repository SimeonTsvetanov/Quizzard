// @vitest-environment jsdom
// The creator's screens in the browser history while a shell layer is open (routes.ts createNavigator): Clear data in
// Settings shows the library in Settings' entry, and the entries under it still name the quiz that is gone. Regression of
// quiz-celebrate "Settings → Your data" (2026-12-12): the replace took the layer's depth away, so closing Settings left
// its entry (`#settings`) behind — a reload or a Back then opened Settings again.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIBRARY, ROUTE_KEY, SHELL_LAYER_KEY, createNavigator, entryState, readRoute, type Route } from "../src/app/routes.ts";

interface Entry {
  state: unknown;
  readonly url: string;
}

/** A session history whose `go` lands when the test says (as the shell's step back over a closed layer). */
class FakeHistory {
  index: number;

  constructor(readonly entries: Entry[]) {
    this.index = entries.length - 1;
  }

  get state(): unknown {
    return structuredClone(this.entries[this.index]?.state);
  }

  pushState(state: unknown, _unused: string, url: string): void {
    this.entries.splice(this.index + 1, Infinity, { state: structuredClone(state), url });
    this.index += 1;
  }

  replaceState(state: unknown, _unused: string, url: string): void {
    this.entries[this.index] = { state: structuredClone(state), url };
  }

  /** Lands a step at once and fires its `popstate`, as the browser does a moment after `go`. */
  go(delta: number): void {
    this.index += delta;
    window.dispatchEvent(new PopStateEvent("popstate", { state: this.state }));
  }
}

const ROUND: Route = { screen: "round", quiz: "gone", round: "r" };
const screenEntry = entryState({ quizzardScreen: { homeBelow: true } }, ROUND, 1);
/** Home, the round, the menu's entry over it and Settings' entry over that (the shell's layers copy the screen). */
const history = (): FakeHistory => new FakeHistory([
  { state: { quizzardScreen: { homeBelow: false } }, url: "/#/" },
  { state: screenEntry, url: "/#/quiz" },
  { state: { ...screenEntry, [SHELL_LAYER_KEY]: 1 }, url: "/#/quiz" },
  { state: { ...screenEntry, [SHELL_LAYER_KEY]: 2 }, url: "/#settings" },
]);

let fake: FakeHistory;
/** Ends each test's navigator, so no earlier one listens on. */
let controller: AbortController;

beforeEach(() => {
  vi.useFakeTimers();
  controller = new AbortController();
  fake = history();
  vi.stubGlobal("history", fake);
  window.location.hash = "#/quiz"; // the tool's checks read the address: the layers' steps stay on its own
});

afterEach(() => {
  controller.abort();
  vi.useRealTimers();
});

describe("a screen replaced while a shell layer is open", () => {
  it("keeps the layer's depth in its entry, and the entries under it learn the new screen when the layers close", () => {
    const onTraverse = vi.fn();
    const nav = createNavigator({ hash: "#/quiz", signal: controller.signal, onTraverse });
    nav.replace(LIBRARY); // the quiz is gone after Clear data
    expect(fake.entries[3]?.state).toMatchObject({ [SHELL_LAYER_KEY]: 2, [ROUTE_KEY]: LIBRARY });
    fake.go(-1); // Settings closes: the shell steps back over its entry
    vi.advanceTimersByTime(0);
    expect(readRoute(fake.entries[2]?.state)).toEqual(LIBRARY);
    expect(fake.entries[2]?.state).toMatchObject({ [SHELL_LAYER_KEY]: 1 });
    fake.go(-1); // the menu closes
    vi.advanceTimersByTime(0);
    expect(fake.entries[1]?.state).toEqual({ ...screenEntry, [ROUTE_KEY]: LIBRARY });
    expect(onTraverse).not.toHaveBeenCalled(); // the library on show stays: no "quiz is gone" again, no redraw
  });

  it("a Back between two of the tool's own screens still shows the screen reached", () => {
    fake = new FakeHistory(history().entries.slice(0, 2));
    vi.stubGlobal("history", fake);
    fake.pushState(entryState(screenEntry, { screen: "editor", quiz: "gone", question: "q" }, 2), "", "/#/quiz");
    const onTraverse = vi.fn();
    createNavigator({ hash: "#/quiz", signal: controller.signal, onTraverse });
    fake.go(-1);
    vi.advanceTimersByTime(0);
    expect(onTraverse).toHaveBeenCalledWith(ROUND, true);
  });
});
