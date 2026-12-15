// @vitest-environment jsdom
// app/entry-keep.ts (code review 2026-12-15): the library's search and a round's "Find a question" are kept in their
// history entry, so a reload of that entry — a quiet update, a move that carried one — brings them back, and so does the
// line that names the last export's file; the rest of the entry's state is kept, and whatever an entry holds is read
// safely.
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EXPORTED_KEY, FOUND_KEY, KEEP_AFTER_MS, MAX_KEPT_CHARS, QUERY_KEY, keepInEntry, keepWhileTyping, readKeptExported, readKeptFound, readKeptQuery } from "../src/app/entry-keep.ts";
import { LIBRARY, ROUTE_KEY, entryState } from "../src/app/routes.ts";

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
  it("a round's find goes with its entry and the entries after it; another round's find is its own", () => {
    keepInEntry(FOUND_KEY, { round: "r1", text: "Paris" });
    expect(readKeptFound(history.state)).toEqual({ round: "r1", text: "Paris" });
    history.pushState(entryState(history.state, { screen: "editor", quiz: "q", question: "a" }, 2), "", location.href);
    expect(readKeptFound(history.state)).toEqual({ round: "r1", text: "Paris" });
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

describe("keepWhileTyping", () => {
  it("writes a moment after typing pauses (Safari's limit on history writes), and at once when the field is left", () => {
    vi.useFakeTimers();
    const field = document.createElement("input");
    const write = vi.fn();
    keepWhileTyping(field, write);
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
  });
});
