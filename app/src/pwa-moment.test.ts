// @vitest-environment jsdom
// Unit tests for pwa-moment.ts: the page read into the safe-moment rule, and the wait for a safe moment with its note.
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyWhenSafe, readUpdateMoment, type MomentParts, type PageMomentState } from "./pwa-moment.ts";
import { trackInput } from "./input-track.ts";
import { setBusy } from "./state.ts";

const NOW = 1_000_000;
const quietHome: PageMomentState = {
  isBusy: false, isImmersive: false, isScreenReady: true, isHome: true, isAnythingOpen: false, isHidden: false,
  lastInputAt: NOW - 60_000, lastAutoApplyAt: null, now: NOW,
};

/**
 * Parts whose state the test changes; `set()` runs the watcher's callback as an event would. `others` says whether
 * another tab answers the ask.
 */
function parts(initial: Partial<PageMomentState>, { canMark = true, others = false } = {}) {
  let state: PageMomentState = { ...quietHome, ...initial };
  let check: () => void = () => undefined;
  let hasOthers = others;
  const stop = vi.fn();
  const injected: MomentParts = {
    read: () => state,
    watch: (listener) => { check = listener; return stop; },
    mark: vi.fn(() => canMark),
    isOnlyTab: vi.fn(() => Promise.resolve(!hasOthers)),
  };
  return {
    injected, stop,
    set: (change: Partial<PageMomentState>) => { state = { ...state, ...change }; check(); },
    closeOthers: () => { hasOthers = false; },
  };
}

/** Lets the tabs' answer arrive. */
const answered = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.removeAttribute("data-tool");
});

describe("applyWhenSafe", () => {
  it("a safe moment, no other tab: applies, records it and shows no note", async () => {
    const { injected, stop } = parts({});
    const apply = vi.fn();
    const offer = vi.fn();
    applyWhenSafe(apply, offer, "all-tabs", injected);
    await answered();
    expect(injected.isOnlyTab).toHaveBeenCalledOnce();
    expect(apply).toHaveBeenCalledOnce();
    expect(injected.mark).toHaveBeenCalledOnce();
    expect(offer).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalled();
  });
  it("in a tool: the note once, then applied when the person is back on Home and leaves it alone", async () => {
    const { injected, set, stop } = parts({ isHome: false });
    const apply = vi.fn();
    const offer = vi.fn();
    applyWhenSafe(apply, offer, "all-tabs", injected);
    expect(offer).toHaveBeenCalledOnce();
    expect(apply).not.toHaveBeenCalled();
    expect(injected.isOnlyTab).not.toHaveBeenCalled(); // not safe here: no need to ask
    set({ isHidden: true }); // switched to another app inside the tool: still not
    await answered();
    expect(apply).not.toHaveBeenCalled();
    set({ isHome: true, isHidden: false });
    await answered();
    expect(apply).toHaveBeenCalledOnce();
    expect(offer).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalled();
    set({});
    await answered();
    expect(apply).toHaveBeenCalledOnce(); // over: later events do nothing
  });
  it("another tab open: never by itself — the Reload note, and a later safe moment asks again", async () => {
    const { injected, set, closeOthers, stop } = parts({ lastInputAt: null }, { others: true });
    const apply = vi.fn();
    const offer = vi.fn();
    applyWhenSafe(apply, offer, "all-tabs", injected);
    await answered();
    expect(apply).not.toHaveBeenCalled();
    expect(injected.mark).not.toHaveBeenCalled(); // no loop-guard mark for an update that did not happen
    expect(offer).toHaveBeenCalledOnce();
    expect(stop).not.toHaveBeenCalled(); // still watching
    set({ isHidden: true });
    await answered();
    expect(apply).not.toHaveBeenCalled();
    closeOthers();
    set({ isHidden: false });
    await answered();
    expect(injected.isOnlyTab).toHaveBeenCalledTimes(3);
    expect(apply).toHaveBeenCalledOnce();
    expect(offer).toHaveBeenCalledOnce();
  });
  it("the page changes while the other tabs answer: it looks again before it applies", async () => {
    const { injected, set } = parts({});
    const apply = vi.fn();
    const offer = vi.fn();
    applyWhenSafe(apply, offer, "all-tabs", injected);
    set({ isAnythingOpen: true }); // a window opened during the ask (this check is dropped: one ask at a time)
    await answered();
    expect(apply).not.toHaveBeenCalled();
    expect(offer).toHaveBeenCalledOnce();
    expect(injected.isOnlyTab).toHaveBeenCalledOnce();
  });
  it("a reload of this tab only (another tab put the version in) asks no other tab", () => {
    const { injected } = parts({}, { others: true });
    const apply = vi.fn();
    applyWhenSafe(apply, vi.fn(), "this-tab", injected);
    expect(apply).toHaveBeenCalledOnce();
    expect(injected.isOnlyTab).not.toHaveBeenCalled();
  });
  it("the loop guard: the note only, and nothing is watched any more", () => {
    const { injected, stop } = parts({ lastAutoApplyAt: NOW - 1_000 });
    const apply = vi.fn();
    const offer = vi.fn();
    applyWhenSafe(apply, offer, "all-tabs", injected);
    expect(apply).not.toHaveBeenCalled();
    expect(offer).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalled();
  });
  it("storage that cannot record the update: the note instead of a reload", async () => {
    const { injected } = parts({}, { canMark: false });
    const apply = vi.fn();
    const offer = vi.fn();
    applyWhenSafe(apply, offer, "all-tabs", injected);
    await answered();
    expect(apply).not.toHaveBeenCalled();
    expect(offer).toHaveBeenCalledOnce();
  });
  it("a stopped wait never applies, also when the tabs answer after it stopped", async () => {
    const { injected, set } = parts({ isBusy: true });
    const apply = vi.fn();
    const stopWaiting = applyWhenSafe(apply, vi.fn(), "all-tabs", injected);
    set({ isBusy: false });
    stopWaiting();
    await answered();
    expect(apply).not.toHaveBeenCalled();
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
