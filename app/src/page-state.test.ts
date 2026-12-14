// @vitest-environment jsdom
// Unit tests for page-state.ts: what forbids a reload, and when a tab may be handed to a new version without a word.
import { afterEach, describe, expect, it } from "vitest";
import { canHandOver, readPageSafety } from "./page-state.ts";
import { setBusy } from "./state.ts";

/** Makes the page report `state` as its visibility. */
function setVisibility(state: DocumentVisibilityState): void {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
}

afterEach(() => {
  document.body.replaceChildren();
  setVisibility("visible");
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
});
