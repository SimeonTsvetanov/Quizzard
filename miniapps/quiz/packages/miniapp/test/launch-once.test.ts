// @vitest-environment jsdom
// app/launch-once.ts: a launch parameter (`#/quiz?topic=…`) acts once per history entry — not again after a reload of the
// same entry (an update at a quiet moment or on a move inside the tool, DECISIONS 2026-12-15), nor on the creator's later
// entries, which copy the state; a new entry (a new link) acts again.
import { afterEach, describe, expect, it } from "vitest";
import { TAKEN_KEY, readTaken, takeOnce } from "../src/app/launch-once.ts";
import { LIBRARY, ROUTE_KEY, entryState } from "../src/app/routes.ts";

afterEach(() => { history.replaceState(null, "", location.href); });

describe("takeOnce", () => {
  it("acts the first time and marks the entry, keeping what the entry held (the shell's mark, the screen)", () => {
    history.replaceState({ quizzardScreen: { homeBelow: true }, [ROUTE_KEY]: LIBRARY }, "", location.href);
    expect(takeOnce("topic")).toBe(true);
    expect(history.state).toEqual({ quizzardScreen: { homeBelow: true }, [ROUTE_KEY]: LIBRARY, [TAKEN_KEY]: ["topic"] });
  });
  it("does not act again in the same entry — as after a reload, which keeps the entry's state", () => {
    expect(takeOnce("topic")).toBe(true);
    const reloaded: unknown = structuredClone(history.state);
    history.replaceState(reloaded, "", location.href);
    expect(takeOnce("topic")).toBe(false);
    expect(takeOnce("shared")).toBe(true); // another parameter is its own
  });
  it("does not act on a later entry of the creator, which copies the state; a fresh entry acts", () => {
    expect(takeOnce("topic")).toBe(true);
    history.pushState(entryState(history.state, { screen: "quiz", quiz: "q" }, 1), "", location.href);
    expect(takeOnce("topic")).toBe(false);
    history.pushState(null, "", location.href);
    expect(takeOnce("topic")).toBe(true);
  });
  it("reads only names from a stored value it did not write", () => {
    expect(readTaken({ [TAKEN_KEY]: ["topic", 3, null] })).toEqual(["topic"]);
    expect(readTaken({ [TAKEN_KEY]: "topic" })).toEqual([]);
    expect(readTaken(null)).toEqual([]);
  });
});
