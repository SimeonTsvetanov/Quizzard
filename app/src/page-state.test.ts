// @vitest-environment jsdom
// Unit tests for page-state.ts: what forbids a reload, and when a tab may be handed to a new version without a word.
import { afterEach, describe, expect, it, vi } from "vitest";
import { canHandOver, readPageSafety } from "./page-state.ts";
import { holdUpdates, setBusy } from "./state.ts";
import { markAutoUpdate } from "./storage/update-guard.ts";
import { AUTO_APPLY_GAP_MS } from "./update-moment.ts";
import { showToast, showUndo } from "./ui/toast.ts";

/** Makes the page report `state` as its visibility. */
function setVisibility(state: DocumentVisibilityState): void {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
}

/** The page's toast region, as app/index.html has it. */
function addToastRegion(): void {
  const region = document.createElement("div");
  region.setAttribute("data-toasts", "");
  document.body.append(region);
}

afterEach(() => {
  document.body.replaceChildren();
  setVisibility("visible");
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("canHandOver", () => {
  it("a hidden page with nothing open: yes", () => {
    setVisibility("hidden");
    expect(canHandOver()).toBe(true);
  });
  it("a visible page: no — the person is using it", () => {
    expect(canHandOver()).toBe(false);
  });
  it("hidden with a field focused, a dialog open or a task running: no — it could be hurt", () => {
    setVisibility("hidden");
    const field = document.createElement("textarea");
    document.body.append(field);
    field.focus();
    expect(canHandOver()).toBe(false);
    field.blur();
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", "");
    document.body.append(dialog);
    expect(canHandOver()).toBe(false);
    dialog.remove();
    const task = Symbol("task");
    setBusy(task, true);
    expect(canHandOver()).toBe(false);
    setBusy(task, false);
    expect(canHandOver()).toBe(true);
  });
  it("hidden in a played quiz: no", () => {
    setVisibility("hidden");
    const outlet = document.createElement("main");
    outlet.setAttribute("data-outlet", "");
    const play = document.createElement("section");
    play.setAttribute("data-immersive", "");
    outlet.append(play);
    document.body.append(outlet);
    expect(readPageSafety().isImmersive).toBe(true);
    expect(canHandOver()).toBe(false);
  });
  it("hidden, but its own loop guard would refuse the update: no — it must answer, or it keeps old code under the new worker", () => {
    vi.useFakeTimers({ now: 10_000_000 });
    setVisibility("hidden");
    expect(markAutoUpdate()).toBe(true);
    expect(canHandOver()).toBe(false);
    vi.setSystemTime(10_000_000 + AUTO_APPLY_GAP_MS);
    expect(canHandOver()).toBe(true);
  });
  it("hidden, but the loop guard cannot be written (storage refused): no", () => {
    setVisibility("hidden");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    expect(canHandOver()).toBe(false);
  });
  it("hidden while a task holds updates off (an export, a file picker): no, until released", () => {
    setVisibility("hidden");
    const release = holdUpdates();
    expect(readPageSafety().isBusy).toBe(true);
    expect(canHandOver()).toBe(false);
    release();
    release(); // a second call changes nothing
    expect(canHandOver()).toBe(true);
  });
});

describe("readPageSafety", () => {
  it("a focused field that takes typing holds a reload; a focused checkbox, button or file input does not", () => {
    const kinds: readonly [string, boolean][] = [["text", true], ["search", true], ["number", true], ["email", true], ["checkbox", false], ["radio", false], ["button", false], ["file", false], ["range", false]];
    for (const [type, isTyping] of kinds) {
      const input = document.createElement("input");
      input.type = type;
      document.body.append(input);
      input.focus();
      expect([type, readPageSafety().isAnythingOpen]).toEqual([type, isTyping]);
      input.remove();
    }
    const area = document.createElement("textarea");
    document.body.append(area);
    area.focus();
    expect(readPageSafety().isAnythingOpen).toBe(true);
    area.remove();
    const button = document.createElement("button");
    document.body.append(button);
    button.focus();
    expect(readPageSafety().isAnythingOpen).toBe(false);
  });
  it("a toast whose Undo can still be pressed counts as open until it goes; a plain note does not", async () => {
    vi.useFakeTimers();
    addToastRegion();
    showToast({ message: "Copied" });
    expect(readPageSafety().isAnythingOpen).toBe(false);
    showUndo("Game cleared", () => undefined);
    expect(readPageSafety().isAnythingOpen).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(readPageSafety().isAnythingOpen).toBe(false);
  });
  it("a mini-app's toast with an action (the Answer sheet's Undo after Clear game) counts too; the pinned update note does not", () => {
    addToastRegion();
    showToast({ message: "A new version is ready.", action: { label: "Update now", run: () => undefined }, pinned: true, background: true });
    expect(readPageSafety().isAnythingOpen).toBe(false);
    showToast({ message: "Game cleared", action: { label: "Undo", run: () => undefined } });
    expect(readPageSafety().isAnythingOpen).toBe(true);
  });
});
