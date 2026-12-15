// @vitest-environment jsdom
// app/entry-keep.ts (code review 2026-12-15): the library's search and a round's "Find a question" are kept in their
// history entry, so a reload of that entry — a quiet update, a move that carried one — brings them back, and so does the
// line that names the last export's file; the rest of the entry's state is kept, and whatever an entry holds is read
// safely. A search stays with its own entry, and a late write never lands in another (second code review 2026-12-15).
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ENTRY_ONLY_KEYS, EXPORTED_KEY, FOUND_KEY, KEEP_AFTER_MS, MAX_KEPT_CHARS, QUERY_KEY, keepInEntry, keepWhileTyping, readKeptExported, readKeptFound, readKeptQuery } from "../src/app/entry-keep.ts";
import { LIBRARY, ROUTE_KEY, type Route, entryState, shownEntryKey } from "../src/app/routes.ts";

afterEach(() => {
  history.replaceState(null, "", location.href);
  vi.useRealTimers();
});

describe("keepInEntry", () => {
  it("keeps the text in the current entry with everything it held, and a reload of the entry reads it back", () => {
    history.replaceState({ quizzardScreen: { homeBelow: true }, [ROUTE_KEY]: LIBRARY }, "", location.href);
    keepInEntry(QUERY_KEY, "rivers");
    expect(history.state).toEqual({ quizzardScreen: { homeBelow: true }, [ROUTE_KEY]: LIBRARY, [QUERY_KEY]: "rivers" });
    const reloaded: unknown = structuredClone(history.state);
    expect(readKeptQuery(reloaded)).toBe("rivers");
    keepInEntry(QUERY_KEY, null);
    expect(history.state).toEqual({ quizzardScreen: { homeBelow: true }, [ROUTE_KEY]: LIBRARY });
    expect(readKeptQuery(history.state)).toBe("");
  });
  // Changed after the second code review of 2026-12-15: the entries after it copied the find, and a copy outlived a find
  // cleared in its own entry.
  it("a round's find stays with its own entry: the entries after it do not carry it, the export's line they do", () => {
    keepInEntry(FOUND_KEY, { round: "r1", text: "Paris" });
    keepInEntry(EXPORTED_KEY, { quiz: "q", name: "Quiz night.html", bytes: 2_048 });
    expect(readKeptFound(history.state)).toEqual({ round: "r1", text: "Paris" });
    history.pushState(entryState(history.state, { screen: "editor", quiz: "q", question: "a" }, 2, ENTRY_ONLY_KEYS), "", location.href);
    expect(readKeptFound(history.state)).toBeNull();
    expect(readKeptExported(history.state)).toEqual({ quiz: "q", name: "Quiz night.html", bytes: 2_048 });
  });
  it("the last export's line comes back after a reload of the quiz's entry", () => {
    keepInEntry(EXPORTED_KEY, { quiz: "q", name: "Quiz night.html", bytes: 2_048 });
    expect(readKeptExported(structuredClone(history.state))).toEqual({ quiz: "q", name: "Quiz night.html", bytes: 2_048 });
  });
});

describe("reading a kept text", () => {
  it("reads nothing from a state it did not write, and cuts a long text", () => {
    expect(readKeptQuery(null)).toBe("");
    expect(readKeptQuery({ [QUERY_KEY]: 3 })).toBe("");
    expect(readKeptQuery({ [QUERY_KEY]: "x".repeat(MAX_KEPT_CHARS + 50) })).toHaveLength(MAX_KEPT_CHARS);
    expect(readKeptFound({ [FOUND_KEY]: { round: "", text: "a" } })).toBeNull();
    expect(readKeptFound({ [FOUND_KEY]: { round: "r", text: 4 } })).toBeNull();
    expect(readKeptFound({ [FOUND_KEY]: "r" })).toBeNull();
    expect(readKeptExported({ [EXPORTED_KEY]: { quiz: "q", name: "a.html", bytes: -1 } })).toBeNull();
    expect(readKeptExported({ [EXPORTED_KEY]: { quiz: "q", name: "a.html", bytes: Number.NaN } })).toBeNull();
    expect(readKeptExported({ [EXPORTED_KEY]: { quiz: "", name: "a.html", bytes: 1 } })).toBeNull();
    expect(readKeptExported(undefined)).toBeNull();
  });
  it("never throws on any value an entry may hold, and never returns more than the cap", () => {
    fc.assert(fc.property(fc.anything(), fc.anything(), fc.anything(), (query, found, exported) => {
      const state = { [QUERY_KEY]: query, [FOUND_KEY]: found, [EXPORTED_KEY]: exported };
      const file = readKeptExported(state);
      if (file !== null) {
        expect(Number.isFinite(file.bytes) && file.bytes >= 0).toBe(true);
        expect(file.name.length).toBeLessThanOrEqual(MAX_KEPT_CHARS);
      }
      expect(readKeptQuery(state).length).toBeLessThanOrEqual(MAX_KEPT_CHARS);
      const kept = readKeptFound(state);
      if (kept !== null) {
        expect(kept.round).not.toBe("");
        expect(kept.text.length).toBeLessThanOrEqual(MAX_KEPT_CHARS);
      }
    }));
  });
});

/** A field kept as library.ts keeps its search, tied to the entry on show and to `signal`. */
function searchField(signal = new AbortController().signal): HTMLInputElement {
  const field = document.createElement("input");
  keepWhileTyping(field, () => { keepInEntry(QUERY_KEY, field.value === "" ? null : field.value); }, { signal, nav: { entry: shownEntryKey } });
  return field;
}

/** Types `text` into `field` as a person does. */
function typeInto(field: HTMLInputElement, text: string): void {
  field.value = text;
  field.dispatchEvent(new Event("input"));
}

/** Goes `delta` entries through the history and waits until the entry is on show. */
function go(delta: number): Promise<void> {
  return new Promise((resolve) => {
    window.addEventListener("popstate", () => { resolve(); }, { once: true });
    history.go(delta);
  });
}

/** Opens `route` on a new entry, as the creator's navigator does (mount.ts passes it ENTRY_ONLY_KEYS). */
function push(route: Route, depth: number): void {
  history.pushState(entryState(history.state, route, depth, ENTRY_ONLY_KEYS), "", location.href);
}

const QUIZ: Route = { screen: "quiz", quiz: "q" };

describe("keepWhileTyping", () => {
  it("writes a moment after typing pauses (Safari's limit on history writes), and at once when the field is left", () => {
    vi.useFakeTimers();
    const field = document.createElement("input");
    const write = vi.fn();
    keepWhileTyping(field, write, { signal: new AbortController().signal, nav: { entry: shownEntryKey } });
    for (let key = 0; key < 5; key += 1) {
      field.dispatchEvent(new Event("input"));
      vi.advanceTimersByTime(KEEP_AFTER_MS - 1);
    }
    expect(write).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(write).toHaveBeenCalledOnce();
    field.dispatchEvent(new Event("input"));
    field.dispatchEvent(new Event("change")); // a tap on a card that may reload the page
    expect(write).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(KEEP_AFTER_MS);
    expect(write).toHaveBeenCalledTimes(2);
    field.dispatchEvent(new Event("input"));
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); // a found question opens its editor next
    expect(write).toHaveBeenCalledTimes(3);
  });
  it("a write still waiting when the mount ends is dropped", () => {
    vi.useFakeTimers();
    const left = new AbortController();
    const field = searchField(left.signal);
    typeInto(field, "rivers");
    left.abort();
    vi.advanceTimersByTime(KEEP_AFTER_MS);
    expect(readKeptQuery(history.state)).toBe("");
  });
});

describe("a search across the history (second code review 2026-12-15)", () => {
  it("search, open a quiz, Back, clear the search, Forward, reload, Back: the library is not filtered again", async () => {
    history.replaceState({ [ROUTE_KEY]: LIBRARY }, "", location.href);
    const field = searchField();
    typeInto(field, "abc");
    field.dispatchEvent(new Event("change")); // the tap on the quiz's card leaves the field
    push(QUIZ, 1);
    expect(readKeptQuery(structuredClone(history.state))).toBe(""); // a reload of the quiz's entry finds no search
    await go(-1);
    expect(readKeptQuery(history.state)).toBe("abc"); // Back: the library's own search
    typeInto(field, "");
    field.dispatchEvent(new Event("change"));
    await go(1);
    expect(readKeptQuery(structuredClone(history.state))).toBe(""); // the quiet reload here reads no stale "abc"
    await go(-1);
    expect(readKeptQuery(history.state)).toBe("");
  });
  it("typing, then a keyboard Back before the pause: the late write never lands in the entry reached", async () => {
    history.replaceState({ [ROUTE_KEY]: LIBRARY }, "", location.href);
    push(QUIZ, 1);
    push({ screen: "round", quiz: "q", round: "r1" }, 2);
    const field = document.createElement("input");
    keepWhileTyping(field, () => { keepInEntry(FOUND_KEY, { round: "r1", text: field.value }); }, { signal: new AbortController().signal, nav: { entry: shownEntryKey } });
    typeInto(field, "Paris");
    await go(-1);
    await new Promise((resolve) => { setTimeout(resolve, KEEP_AFTER_MS + 50); });
    expect(readKeptFound(history.state)).toBeNull(); // the quiz's entry
    await go(1);
    expect(readKeptFound(history.state)).toBeNull(); // never written after its screen was left
  });
});
