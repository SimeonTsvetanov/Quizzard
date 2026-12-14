// @vitest-environment jsdom
// Unit tests for pwa-moment.ts: the page read into the update rule, and the wait for a natural break (a move between
// screens included) with its note.
import { afterEach, describe, expect, it, vi } from "vitest";
import { type ApplyCause, type ApplyScope, MOVE_FALLBACK_MS, type MomentParts, type PageMomentState, type UpdateNote, applyWhenSafe, readUpdateMoment } from "./pwa-moment.ts";
import type { MoveTaker } from "./router/move-gate.ts";
import type { TabPresence } from "./tab-presence.ts";
import { trackInput } from "./input-track.ts";
import { setBusy } from "./state.ts";

const NOW = 1_000_000;
const quietHome: PageMomentState = {
  isBusy: false, isImmersive: false, isScreenReady: true, isHome: true, isAnythingOpen: false, isHidden: false,
  startedAt: NOW - 600_000, lastInputAt: NOW - 60_000, lastAutoApplyAt: null, now: NOW,
};

/**
 * Parts whose state the test changes; `set()` runs the watcher's callback as an event would, `move()` a move between
 * screens through the taker. `others` is what the ask of the other tabs finds.
 */
function parts(initial: Partial<PageMomentState>, { canMark = true, others = "alone" }: { canMark?: boolean; others?: TabPresence } = {}) {
  let state: PageMomentState = { ...quietHome, ...initial };
  let check: () => void = () => undefined;
  let taker: MoveTaker | null = null;
  let hasOthers = others;
  const stop = vi.fn();
  const stopMoves = vi.fn(() => { taker = null; });
  const injected: MomentParts = {
    read: () => state,
    watch: (listener) => { check = listener; return stop; },
    mark: vi.fn(() => canMark),
    askTabs: vi.fn(() => Promise.resolve(hasOthers)),
    takeMoves: (next) => { taker = next; return stopMoves; },
  };
  return {
    injected, stop, stopMoves,
    set: (change: Partial<PageMomentState>) => { state = { ...state, ...change }; check(); },
    /** A move the person starts; returns the in-page move (called when the version did not take it). */
    move: () => {
      const proceed = vi.fn();
      if (!taker?.(proceed)) proceed();
      return proceed;
    },
    closeOthers: () => { hasOthers = "alone"; },
  };
}

/** The options of a wait for every tab, with spies. */
function waitFor(scope: ApplyScope = "all-tabs", isWaitingFromStart = false) {
  return { apply: vi.fn<(cause: ApplyCause) => void>(), offer: vi.fn<(note: UpdateNote) => void>(), scope, isWaitingFromStart, abandon: vi.fn() };
}

/** Lets the tabs' answer arrive. */
const answered = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.removeAttribute("data-tool");
});

describe("applyWhenSafe", () => {
  it("a safe moment, no other tab: applies, records it and shows no note", async () => {
    const { injected, stop, stopMoves } = parts({});
    const wait = waitFor();
    applyWhenSafe(wait, injected);
    await answered();
    expect(injected.askTabs).toHaveBeenCalledOnce();
    expect(wait.apply).toHaveBeenCalledExactlyOnceWith("moment");
    expect(injected.mark).toHaveBeenCalledOnce();
    expect(wait.offer).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalled();
    expect(stopMoves).toHaveBeenCalled();
  });
  it("in a tool: the 'by itself' note once; hidden there, it goes in", async () => {
    const { injected, set, stop } = parts({ isHome: false });
    const wait = waitFor();
    applyWhenSafe(wait, injected);
    await answered();
    expect(wait.offer).toHaveBeenCalledExactlyOnceWith("by-itself");
    expect(wait.apply).not.toHaveBeenCalled();
    set({ isHidden: true }); // switched to another app inside the tool: a natural break (2026-12-14)
    await answered();
    expect(wait.apply).toHaveBeenCalledExactlyOnceWith("moment");
    expect(wait.offer).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalled();
    set({});
    await answered();
    expect(wait.apply).toHaveBeenCalledOnce(); // over: later events do nothing
  });
  it("hidden with a field focused: it waits; the field let go while still hidden, it goes in", async () => {
    const { injected, set } = parts({ isHome: false, isHidden: true, isAnythingOpen: true });
    const wait = waitFor();
    applyWhenSafe(wait, injected);
    await answered();
    expect(wait.apply).not.toHaveBeenCalled();
    set({ isAnythingOpen: false });
    await answered();
    expect(wait.apply).toHaveBeenCalledOnce();
  });
  it("a move out of a tool takes the version: the target opens in it, not in this page", async () => {
    const { injected, move } = parts({ isHome: false });
    const wait = waitFor();
    applyWhenSafe(wait, injected);
    await answered();
    const proceed = move();
    await answered();
    expect(wait.apply).toHaveBeenCalledExactlyOnceWith("move");
    expect(proceed).not.toHaveBeenCalled();
    expect(injected.askTabs).toHaveBeenCalledTimes(2);
  });
  it("a move the version took that never reloads the page (the worker went away) happens in this page after a while", async () => {
    vi.useFakeTimers();
    const { injected, move } = parts({ isHome: false });
    const wait = waitFor();
    applyWhenSafe(wait, injected);
    await vi.advanceTimersByTimeAsync(0);
    const proceed = move();
    await vi.advanceTimersByTimeAsync(0);
    expect(wait.apply).toHaveBeenCalledExactlyOnceWith("move");
    await vi.advanceTimersByTimeAsync(MOVE_FALLBACK_MS - 1);
    expect(proceed).not.toHaveBeenCalled();
    expect(wait.abandon).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(proceed).toHaveBeenCalledOnce();
    // The request is given up first: a late switch of worker must not reload this page without a safety check.
    expect(wait.abandon).toHaveBeenCalledOnce();
    expect(wait.abandon.mock.invocationCallOrder[0]).toBeLessThan(proceed.mock.invocationCallOrder[0] ?? 0);
    vi.useRealTimers();
  });
  it("a move out of a busy tool, or with a window open, happens in this page", async () => {
    const { injected, move, set } = parts({ isHome: false, isBusy: true });
    const wait = waitFor();
    applyWhenSafe(wait, injected);
    await answered();
    expect(move()).toHaveBeenCalledOnce();
    set({ isBusy: false, isAnythingOpen: true });
    await answered();
    expect(move()).toHaveBeenCalledOnce();
    expect(wait.apply).not.toHaveBeenCalled();
  });
  it("a move while another tab is open: it happens in this page at once after the answer, and the note says why", async () => {
    const { injected, move } = parts({ isHome: false }, { others: "others" });
    const wait = waitFor();
    applyWhenSafe(wait, injected);
    await answered();
    expect(wait.offer).toHaveBeenCalledExactlyOnceWith("other-tabs");
    const proceed = move();
    expect(proceed).not.toHaveBeenCalled(); // held while the tabs answer
    await answered();
    expect(proceed).toHaveBeenCalledOnce();
    expect(wait.apply).not.toHaveBeenCalled();
    expect(injected.mark).not.toHaveBeenCalled(); // no loop-guard mark for an update that did not happen
  });
  it("a move while the tabs are still being asked (a tap's focus change started a check) is held and taken with the answer", async () => {
    const { injected, move } = parts({ isHome: false, lastInputAt: NOW - 100 });
    const wait = waitFor();
    applyWhenSafe(wait, injected); // its first ask is still out
    const proceed = move();
    expect(proceed).not.toHaveBeenCalled();
    await answered();
    expect(wait.apply).toHaveBeenCalledExactlyOnceWith("move");
    expect(proceed).not.toHaveBeenCalled();
    expect(injected.askTabs).toHaveBeenCalledOnce(); // the running ask's answer served the move
  });
  it("a move held during an ask while another tab is open happens in this page with the answer", async () => {
    const { injected, move } = parts({ isHome: false }, { others: "others" });
    const wait = waitFor();
    applyWhenSafe(wait, injected);
    const proceed = move();
    expect(proceed).not.toHaveBeenCalled();
    await answered();
    expect(proceed).toHaveBeenCalledOnce();
    expect(wait.apply).not.toHaveBeenCalled();
    expect(wait.offer).toHaveBeenCalledExactlyOnceWith("other-tabs");
  });
  it("two moves during one ask: only the newer is decided, and the version takes it", async () => {
    const { injected, move } = parts({ isHome: false });
    const wait = waitFor();
    applyWhenSafe(wait, injected);
    const first = move();
    const second = move();
    await answered();
    expect(wait.apply).toHaveBeenCalledExactlyOnceWith("move");
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
  });
  it("a reload of this tab only (another tab put the version in): a move takes it at once, no tab asked", async () => {
    const { injected, move } = parts({ isHome: false }, { others: "others" });
    const wait = waitFor("this-tab");
    applyWhenSafe(wait, injected);
    expect(wait.offer).toHaveBeenCalledExactlyOnceWith("by-itself");
    expect(move()).not.toHaveBeenCalled();
    expect(wait.apply).toHaveBeenCalledExactlyOnceWith("move");
    expect(injected.askTabs).not.toHaveBeenCalled();
    await answered();
  });
  it("another tab open: never by itself — the note says so, and a later break asks again", async () => {
    const { injected, set, closeOthers, stop } = parts({ lastInputAt: null }, { others: "others" });
    const wait = waitFor();
    applyWhenSafe(wait, injected);
    await answered();
    expect(wait.apply).not.toHaveBeenCalled();
    expect(injected.mark).not.toHaveBeenCalled();
    expect(wait.offer).toHaveBeenCalledExactlyOnceWith("other-tabs");
    expect(stop).not.toHaveBeenCalled(); // still watching
    set({ isHidden: true });
    await answered();
    expect(wait.apply).not.toHaveBeenCalled();
    closeOthers();
    set({ isHidden: false });
    await answered();
    expect(injected.askTabs).toHaveBeenCalledTimes(3);
    expect(wait.apply).toHaveBeenCalledOnce();
    expect(wait.offer).toHaveBeenCalledOnce();
  });
  it("the note changes its words when the other tab closes while this one is at work", async () => {
    const { injected, set, closeOthers } = parts({ isHome: false }, { others: "others" });
    const wait = waitFor();
    applyWhenSafe(wait, injected);
    await answered();
    closeOthers();
    set({});
    await answered();
    expect(wait.offer.mock.calls).toEqual([["other-tabs"], ["by-itself"]]);
  });
  it("no BroadcastChannel: only the tap takes it, and the note says so", async () => {
    const { injected, move } = parts({ lastInputAt: null }, { others: "unknown" });
    const wait = waitFor();
    applyWhenSafe(wait, injected);
    await answered();
    expect(wait.offer).toHaveBeenCalledExactlyOnceWith("tap");
    move();
    await answered();
    expect(wait.apply).not.toHaveBeenCalled();
  });
  it("a check that comes while the tabs answer is not lost: it runs after the answer", async () => {
    const { injected, set } = parts({ isHome: false, isAnythingOpen: true });
    const wait = waitFor();
    applyWhenSafe(wait, injected);
    set({ isAnythingOpen: false, isHidden: true }); // the window closed and the page went out of sight during the ask
    await answered();
    await answered();
    expect(wait.apply).toHaveBeenCalledOnce();
  });
  it("the page changes while the other tabs answer: it looks again before it applies", async () => {
    const { injected, set } = parts({});
    const wait = waitFor();
    applyWhenSafe(wait, injected);
    set({ isAnythingOpen: true }); // a window opened during the ask
    await answered();
    await answered();
    expect(wait.apply).not.toHaveBeenCalled();
    expect(wait.offer).toHaveBeenCalledExactlyOnceWith("soon"); // on Home the quiet time takes it in a moment
  });
  it("the note follows the screen: Home says 'in a moment', a tool 'when you leave this screen'", async () => {
    const { injected, set } = parts({ lastInputAt: NOW - 100, isAnythingOpen: true });
    const wait = waitFor();
    applyWhenSafe(wait, injected);
    await answered();
    set({ isHome: false, isAnythingOpen: false });
    await answered();
    set({ isHome: true, isAnythingOpen: true });
    await answered();
    expect(wait.offer.mock.calls).toEqual([["soon"], ["by-itself"], ["soon"]]);
    expect(wait.apply).not.toHaveBeenCalled();
  });
  it("waiting from the start: a tap in the first second does not hold it back", async () => {
    const { injected } = parts({ isHome: false, startedAt: NOW - 1_000, lastInputAt: NOW - 200 });
    const wait = waitFor("all-tabs", true);
    applyWhenSafe(wait, injected);
    await answered();
    expect(wait.apply).toHaveBeenCalledExactlyOnceWith("moment");
    expect(wait.offer).not.toHaveBeenCalled();
  });
  it("the loop guard: the tap note only, nothing is watched and no move is taken any more", () => {
    const { injected, stop, stopMoves, move } = parts({ lastAutoApplyAt: NOW - 1_000 });
    const wait = waitFor();
    applyWhenSafe(wait, injected);
    expect(wait.apply).not.toHaveBeenCalled();
    expect(wait.offer).toHaveBeenCalledExactlyOnceWith("tap");
    expect(stop).toHaveBeenCalled();
    expect(stopMoves).toHaveBeenCalled();
    expect(move()).toHaveBeenCalledOnce();
  });
  it("storage that cannot record the update: the tap note instead of a reload", async () => {
    const { injected } = parts({}, { canMark: false });
    const wait = waitFor();
    applyWhenSafe(wait, injected);
    await answered();
    expect(wait.apply).not.toHaveBeenCalled();
    expect(wait.offer).toHaveBeenCalledExactlyOnceWith("tap");
  });
  it("a stopped wait never applies, also when the tabs answer after it stopped; a held move still happens", async () => {
    const { injected, set, move } = parts({ isBusy: true, isHome: false });
    const wait = waitFor();
    const stopWaiting = applyWhenSafe(wait, injected);
    await answered();
    set({ isBusy: false });
    await answered();
    const proceed = move();
    stopWaiting();
    await answered();
    expect(wait.apply).not.toHaveBeenCalled();
    expect(proceed).toHaveBeenCalledOnce();
  });
});

describe("readUpdateMoment", () => {
  it("reads Home, a tool, an open dialog, a focused field, an immersive screen and a busy task", () => {
    const outlet = document.createElement("main");
    outlet.setAttribute("data-outlet", "");
    const field = document.createElement("input");
    document.body.append(outlet, field);
    expect(readUpdateMoment()).toMatchObject({ isHome: true, isAnythingOpen: false, isImmersive: false, isScreenReady: true, isBusy: false });
    document.documentElement.dataset["tool"] = "quiz";
    outlet.setAttribute("aria-busy", "true");
    expect(readUpdateMoment()).toMatchObject({ isHome: false, isScreenReady: false });
    outlet.removeAttribute("aria-busy");
    const play = document.createElement("section");
    play.setAttribute("data-immersive", "");
    outlet.append(play);
    expect(readUpdateMoment().isImmersive).toBe(true);
    field.focus();
    expect(readUpdateMoment().isAnythingOpen).toBe(true);
    const owner = Symbol("test");
    setBusy(owner, true);
    expect(readUpdateMoment().isBusy).toBe(true);
    setBusy(owner, false);
  });
  it("counts a tap or a key as input from the moment input is tracked", () => {
    expect(readUpdateMoment().lastInputAt).toBeNull();
    trackInput();
    window.dispatchEvent(new Event("pointerdown"));
    expect(readUpdateMoment().lastInputAt).toBeTypeOf("number");
  });
});
