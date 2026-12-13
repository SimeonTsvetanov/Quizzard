// @vitest-environment jsdom
// Unit tests for pwa-moment.ts: the page read into the safe-moment rule, and the wait for a safe moment with its note.
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyWhenSafe, readUpdateMoment, type MomentParts } from "./pwa-moment.ts";
import { trackInput } from "./input-track.ts";
import { setBusy } from "./state.ts";
import type { UpdateMomentState } from "./update-moment.ts";

const NOW = 1_000_000;
const quietHome: UpdateMomentState = {
  isBusy: false, isImmersive: false, isScreenReady: true, isHome: true, isAnythingOpen: false, isHidden: false,
  lastInputAt: NOW - 60_000, lastAutoApplyAt: null, now: NOW,
};

/** Parts whose state the test changes; `check()` runs the watcher's callback as an event would. */
function parts(initial: Partial<UpdateMomentState>, canMark = true) {
  let state: UpdateMomentState = { ...quietHome, ...initial };
  let check: () => void = () => undefined;
  const stop = vi.fn();
  const injected: MomentParts = {
    read: () => state,
    watch: (listener) => { check = listener; return stop; },
    mark: vi.fn(() => canMark),
  };
  return { injected, stop, set: (change: Partial<UpdateMomentState>) => { state = { ...state, ...change }; check(); } };
}

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.removeAttribute("data-tool");
});

describe("applyWhenSafe", () => {
  it("a safe moment applies at once, records it and shows no note", () => {
    const { injected, stop } = parts({});
    const apply = vi.fn();
    const offer = vi.fn();
    applyWhenSafe(apply, offer, injected);
    expect(apply).toHaveBeenCalledOnce();
    expect(injected.mark).toHaveBeenCalledOnce();
    expect(offer).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalled();
  });
  it("in a tool: the note once, then applied when the person is back on Home and leaves it alone", () => {
    const { injected, set, stop } = parts({ isHome: false });
    const apply = vi.fn();
    const offer = vi.fn();
    applyWhenSafe(apply, offer, injected);
    expect(offer).toHaveBeenCalledOnce();
    expect(apply).not.toHaveBeenCalled();
    set({ isHidden: true }); // switched to another app inside the tool: still not
    expect(apply).not.toHaveBeenCalled();
    set({ isHome: true, isHidden: false });
    expect(apply).toHaveBeenCalledOnce();
    expect(offer).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalled();
    set({});
    expect(apply).toHaveBeenCalledOnce(); // over: later events do nothing
  });
  it("the loop guard: the note only, and nothing is watched any more", () => {
    const { injected, stop } = parts({ lastAutoApplyAt: NOW - 1_000 });
    const apply = vi.fn();
    const offer = vi.fn();
    applyWhenSafe(apply, offer, injected);
    expect(apply).not.toHaveBeenCalled();
    expect(offer).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalled();
  });
  it("storage that cannot record the update: the note instead of a reload", () => {
    const { injected } = parts({}, false);
    const apply = vi.fn();
    const offer = vi.fn();
    applyWhenSafe(apply, offer, injected);
    expect(apply).not.toHaveBeenCalled();
    expect(offer).toHaveBeenCalledOnce();
  });
  it("a stopped wait never applies", () => {
    const { injected, set } = parts({ isBusy: true });
    const apply = vi.fn();
    const stopWaiting = applyWhenSafe(apply, vi.fn(), injected);
    stopWaiting();
    set({ isBusy: false });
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
