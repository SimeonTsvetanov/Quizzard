// @vitest-environment jsdom
// What holds Quizmage's automatic updates on the Scores screen (Quizmage DECISIONS 2026-12-15 and its code review): a
// tool left alone takes a waiting version by a reload, so what lives only in this page holds it off — a name typed in
// Add player and not added yet (players-section.tsx), and a game the browser refused to save (use-game-state.ts).
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MiniAppContext, Unmount } from "../src/contract.ts";
import scoresModule from "../src/index.ts";
import { FakeStorage, useStorage } from "./storage/fake-storage.ts";
import { type ResourceTracker, trackResources } from "./support/resources.ts";

// because React's act() needs this flag in a test environment (react.dev/reference/react/act)
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

/** A signal that never changes. */
function fixed<T>(value: T) {
  return { get: () => value, subscribe: () => () => undefined };
}

/** A hold that counts what is held. */
function counter() {
  let held = 0;
  const holdUpdates = vi.fn(() => {
    held += 1;
    let isOn = true;
    return () => {
      if (!isOn) return;
      isOn = false;
      held -= 1;
    };
  });
  return { holdUpdates, held: () => held };
}

/** Quizmage's context with an update hold. */
function context(holdUpdates: () => () => void): MiniAppContext {
  const headerActions = document.createElement("div");
  document.body.append(headerActions);
  return {
    host: "quizzard",
    language: fixed("en"),
    theme: fixed("light"),
    query: new URLSearchParams(),
    shell: { toast: vi.fn(), confirm: vi.fn(() => Promise.resolve(true)), share: vi.fn(() => Promise.resolve("shared" as const)), setTitle: vi.fn(), setBusy: vi.fn(), holdUpdates },
    navigation: { home: vi.fn(), open: vi.fn() },
    slots: { headerActions },
    storage: { area: { prefix: "quizzard-scores:v1:" }, prefs: { get: (_key, fallback) => fallback, set: () => true, remove: () => undefined }, notifySaved: vi.fn() },
  };
}

/** Mounts the screen on `element` inside act(), so its first render and effects have run. */
async function mount(element: HTMLElement, shell: MiniAppContext): Promise<Unmount> {
  let unmount: Unmount = () => undefined;
  await act(async () => { unmount = await scoresModule.mount(element, shell); });
  return unmount;
}

/** Types into a React-controlled field as a person does (the native setter, then `input`). */
function type(field: HTMLInputElement, text: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** Adds the player whose name is in the field with the Add button. */
function add(element: HTMLElement): void {
  const button = [...element.querySelectorAll("button")].find((one) => one.textContent === "Add");
  act(() => { button?.click(); });
}

const nameField = (element: HTMLElement): HTMLInputElement => {
  const field = element.querySelector<HTMLInputElement>('input[aria-label="Player name"]');
  if (field === null) throw new Error("no Add player field");
  return field;
};

let storage: FakeStorage;
let element: HTMLElement;
let resources: ResourceTracker;

beforeEach(() => {
  storage = useStorage(new FakeStorage());
  resources = trackResources(); // jsdom has no IntersectionObserver, ResizeObserver or matchMedia
  element = document.createElement("div");
  element.dataset.miniapp = "scores";
  document.body.append(element);
});

afterEach(() => {
  resources.restore();
  document.body.replaceChildren();
});

describe("the Add player field", () => {
  it("holds updates while a name is typed and not added; added or cleared, it lets go", async () => {
    const { holdUpdates, held } = counter();
    const unmount = await mount(element, context(holdUpdates));
    expect(held()).toBe(0);
    type(nameField(element), "Maria");
    expect(held()).toBe(1);
    type(nameField(element), "Mariana");
    expect(holdUpdates).toHaveBeenCalledOnce(); // one hold while it stays non-empty
    add(element);
    expect(element.textContent).toContain("Mariana");
    expect(held()).toBe(0);
    type(nameField(element), "Ivo");
    expect(held()).toBe(1);
    type(nameField(element), "");
    expect(held()).toBe(0);
    act(() => { unmount(); });
  });
  it("spaces only, or a colour picked without a name, hold nothing: there is nothing a reload would lose", async () => {
    const { holdUpdates, held } = counter();
    const unmount = await mount(element, context(holdUpdates));
    type(nameField(element), "   ");
    expect(held()).toBe(0);
    type(nameField(element), "");
    act(() => { element.querySelector<HTMLButtonElement>("[data-name-color]")?.click(); });
    const swatch = document.querySelector<HTMLButtonElement>(".swatch");
    expect(swatch).not.toBeNull();
    act(() => { swatch?.click(); });
    expect(element.querySelector(".name-color-dot")).not.toBeNull(); // the colour is picked
    expect(held()).toBe(0);
    type(nameField(element), "Maria");
    expect(held()).toBe(1);
    expect(holdUpdates).toHaveBeenCalledOnce();
    act(() => { unmount(); });
  });
  it("the screen left with a name typed: the hold ends with it", async () => {
    const { holdUpdates, held } = counter();
    const unmount = await mount(element, context(holdUpdates));
    type(nameField(element), "Maria");
    expect(held()).toBe(1);
    act(() => { unmount(); });
    expect(held()).toBe(0);
  });
});

describe("a game the browser refused to save", () => {
  it("holds updates until a later change is saved, and lets go when the screen is left", async () => {
    const { holdUpdates, held } = counter();
    storage.writeBehaviour = () => "full";
    const unmount = await mount(element, context(holdUpdates));
    type(nameField(element), "Ana");
    add(element);
    expect(element.textContent).toContain("Ana");
    expect(held()).toBe(1); // the game lives only in this page
    storage.writeBehaviour = () => "ok";
    type(nameField(element), "Boris");
    add(element);
    expect(held()).toBe(0); // saved: a reload brings it back
    storage.writeBehaviour = () => "denied";
    type(nameField(element), "Cveti");
    add(element);
    expect(held()).toBe(1);
    act(() => { unmount(); });
    expect(held()).toBe(0);
  });
});
