// @vitest-environment jsdom
// Unit tests for page-watch.ts: the page read into the update rule, and the changes that make the rule look again.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readUpdateMoment, watchPage } from "./page-watch.ts";
import { trackInput } from "./input-track.ts";
import { holdUpdates, setBusy } from "./state.ts";
import { showUndo } from "./ui/toast.ts";
import { HOME_QUIET_MS, TOOL_QUIET_MS } from "./update-moment.ts";

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.removeAttribute("data-tool");
  vi.useRealTimers();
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
});
