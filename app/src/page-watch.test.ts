// @vitest-environment jsdom
// Unit tests for page-watch.ts: the page read into the update rule, and the changes that make the rule look again.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readUpdateMoment, watchPage } from "./page-watch.ts";
import { trackInput } from "./input-track.ts";
import { holdUpdates, setBusy } from "./state.ts";
import { showUndo } from "./ui/toast.ts";
import { HOME_QUIET_MS, TOOL_QUIET_MS, type UpdateMoment, decideUpdateMoment } from "./update-moment.ts";

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.removeAttribute("data-tool");
  setVisibility("visible");
  vi.useRealTimers();
});

/** Makes the page report `state` as its visibility and tells it so. */
function setVisibility(state: DocumentVisibilityState): void {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
}

/** The fake clock of the tests that need a page quiet for long: each starts an hour after the last. */
let clock = Date.now();

/** What the rule decides for the page as it is now, as the only tab, with no move. */
const decideNow = (): UpdateMoment => decideUpdateMoment({ ...readUpdateMoment(), isOnlyTab: true, isMove: false, isWaitingFromStart: false });

/**
 * A tool's screen the person touched a minute ago, watched; the checks of the start are done.
 * @returns the watch's check and how to stop it
 */
async function quietTool(): Promise<{ check: ReturnType<typeof vi.fn>; stop: () => void }> {
  vi.useFakeTimers();
  clock += 3_600_000; // past every moment an earlier test noted on its own fake clock
  vi.setSystemTime(clock);
  trackInput();
  document.documentElement.dataset["tool"] = "quiz";
  window.dispatchEvent(new Event("pointerdown"));
  await vi.advanceTimersByTimeAsync(60_000);
  const check = vi.fn();
  const stop = watchPage(check);
  await vi.advanceTimersByTimeAsync(0);
  expect(decideNow()).toBe("apply");
  check.mockClear();
  return { check, stop };
}

/** Advances to just before and to the end of a tool's quiet time, counted from now: the rule waits, then takes it. */
async function expectToolQuietFromNow(check: ReturnType<typeof vi.fn>): Promise<void> {
  check.mockClear();
  await vi.advanceTimersByTimeAsync(TOOL_QUIET_MS - 1);
  expect(decideNow()).toBe("wait");
  const before = check.mock.calls.length;
  await vi.advanceTimersByTimeAsync(1);
  expect(check.mock.calls.length).toBe(before + 1); // the watch looks again exactly then
  expect(decideNow()).toBe("apply");
}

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
  it("reads the last return of the page and whether an update hold is on", () => {
    trackInput();
    setVisibility("hidden");
    setVisibility("visible");
    expect(readUpdateMoment().lastWakeAt).toBeTypeOf("number");
    const release = holdUpdates();
    expect(readUpdateMoment()).toMatchObject({ isHeld: true, isBusy: true });
    release();
    expect(readUpdateMoment().isHeld).toBe(false);
  });
  it("counts a tap or a key as input from the moment input is tracked", () => {
    expect(readUpdateMoment().lastInputAt).toBeNull();
    trackInput();
    window.dispatchEvent(new Event("pointerdown"));
    expect(readUpdateMoment().lastInputAt).toBeTypeOf("number");
  });
});

describe("watchPage", () => {
  it("looks again once Home's and a tool's quiet times are over after the last input; a new input starts them again", async () => {
    vi.useFakeTimers();
    trackInput();
    const check = vi.fn();
    const stop = watchPage(check);
    window.dispatchEvent(new Event("pointerdown"));
    await vi.advanceTimersByTimeAsync(HOME_QUIET_MS - 1);
    expect(check).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(check).toHaveBeenCalledOnce();
    window.dispatchEvent(new Event("keydown")); // a key before the tool's quiet time: both start again
    await vi.advanceTimersByTimeAsync(TOOL_QUIET_MS - 1);
    expect(check).toHaveBeenCalledTimes(2); // Home's, after the key
    await vi.advanceTimersByTimeAsync(1);
    expect(check).toHaveBeenCalledTimes(3); // the tool's
    stop();
    window.dispatchEvent(new Event("pointerdown"));
    await vi.advanceTimersByTimeAsync(TOOL_QUIET_MS);
    expect(check).toHaveBeenCalledTimes(3);
  });
  it("looks again when the last update hold is released (a hidden page has no other event to wake it)", async () => {
    vi.useFakeTimers();
    const check = vi.fn();
    const stop = watchPage(check);
    const first = holdUpdates();
    const second = holdUpdates();
    await vi.advanceTimersByTimeAsync(0);
    check.mockClear(); // the first hold's start looked once (the note's words); tested below
    first();
    await vi.advanceTimersByTimeAsync(0);
    expect(check).not.toHaveBeenCalled(); // still held
    second();
    await vi.advanceTimersByTimeAsync(0);
    expect(check).toHaveBeenCalledOnce();
    stop();
  });
  it("looks again when a toast whose Undo could still be pressed goes", async () => {
    vi.useFakeTimers();
    const region = document.createElement("div");
    region.setAttribute("data-toasts", "");
    document.body.append(region);
    const check = vi.fn();
    const stop = watchPage(check);
    showUndo("Round deleted", () => undefined);
    expect(readUpdateMoment().isAnythingOpen).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000); // the Undo times out
    expect(readUpdateMoment().isAnythingOpen).toBe(false);
    expect(check).toHaveBeenCalled();
    stop();
  });

  // Code review 2026-12-15: a check right after a return found the input long ago and reloaded at once.
  it("a page visible again (back from the pocket): not before a tool's quiet time from that moment", async () => {
    const { check, stop } = await quietTool();
    setVisibility("hidden");
    expect(check).toHaveBeenCalled(); // hidden: the natural break is looked at at once
    await vi.advanceTimersByTimeAsync(30_000);
    setVisibility("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(decideNow()).toBe("wait");
    await expectToolQuietFromNow(check);
    stop();
  });
  it("a hold that ends (an export over 15 s, a file picker): not before a tool's quiet time from its end", async () => {
    const { check, stop } = await quietTool();
    const release = holdUpdates();
    await vi.advanceTimersByTimeAsync(TOOL_QUIET_MS + 5_000);
    expect(decideNow()).toBe("wait"); // held
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(decideNow()).toBe("wait"); // what it made just appeared
    await expectToolQuietFromNow(check);
    stop();
  });
  it("a busy task that ends: not before a tool's quiet time from its end", async () => {
    const { check, stop } = await quietTool();
    const owner = Symbol("task");
    setBusy(owner, true);
    await vi.advanceTimersByTimeAsync(TOOL_QUIET_MS + 5_000);
    setBusy(owner, false);
    await vi.advanceTimersByTimeAsync(0);
    expect(decideNow()).toBe("wait");
    await expectToolQuietFromNow(check);
    stop();
  });
  it("a tool's screen that finishes loading: not before a tool's quiet time from then", async () => {
    vi.useFakeTimers();
    const outlet = document.createElement("main");
    outlet.setAttribute("data-outlet", "");
    document.body.append(outlet);
    const { check, stop } = await quietTool(); // tracks the outlet too
    outlet.setAttribute("aria-busy", "true");
    await vi.advanceTimersByTimeAsync(3_000);
    outlet.removeAttribute("aria-busy");
    await vi.advanceTimersByTimeAsync(0);
    expect(decideNow()).toBe("wait");
    await expectToolQuietFromNow(check);
    stop();
  });
  it("an input after a return starts the quiet time again", async () => {
    const { check, stop } = await quietTool();
    setVisibility("visible");
    await vi.advanceTimersByTimeAsync(TOOL_QUIET_MS - 2_000);
    window.dispatchEvent(new Event("keydown"));
    await vi.advanceTimersByTimeAsync(0);
    await expectToolQuietFromNow(check);
    stop();
  });
  it("looks again when the first update hold starts (the note's words change)", async () => {
    vi.useFakeTimers();
    const check = vi.fn();
    const stop = watchPage(check);
    await vi.advanceTimersByTimeAsync(0);
    check.mockClear();
    const release = holdUpdates();
    await vi.advanceTimersByTimeAsync(0);
    expect(check).toHaveBeenCalledOnce();
    holdUpdates()(); // a second hold changes nothing
    await vi.advanceTimersByTimeAsync(0);
    expect(check).toHaveBeenCalledOnce();
    release();
    stop();
  });
});
