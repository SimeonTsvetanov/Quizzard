// The router's mark in history.state (PLAN T-05): read back exactly, foreign states ignored.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { layerState, readLayerDepth, readScreenState, readSubEntries, screenState } from "./history.ts";

describe("screen state in history.state", () => {
  it.each([true, false])("round-trips homeBelow = %s", (homeBelow) => {
    expect(readScreenState(screenState(homeBelow))).toEqual({ homeBelow });
  });
  it.each([null, undefined, 1, "x", {}, { quizzardScreen: null }, { quizzardScreen: { homeBelow: "yes" } }])(
    "ignores a state the router did not write: %j",
    (state) => {
      expect(readScreenState(state)).toBeNull();
    },
  );
  it("never throws and returns a boolean mark or null for any value", () => {
    fc.assert(fc.property(fc.anything(), (state) => {
      const read = readScreenState(state);
      expect(read === null || typeof read.homeBelow === "boolean").toBe(true);
    }));
  });
});

describe("a layer's entry (quizzardLayer)", () => {
  it("keeps the entry below and adds the depth, so the router and a mini-app still read their marks", () => {
    const below = { ...screenState(true), quizzardSub: 2 };
    const state = layerState(below, 3);
    expect(readLayerDepth(state)).toBe(3);
    expect(readScreenState(state)).toEqual({ homeBelow: true });
    expect(readSubEntries(state)).toBe(2);
    expect(readLayerDepth(below)).toBe(0);
  });
  it.each([null, undefined, "x", {}, screenState(true), { quizzardLayer: 0 }, { quizzardLayer: -1 }, { quizzardLayer: 1.5 }, { quizzardLayer: "2" }])("is 0 for a screen's entry and for anything that is not a depth: %j", (state) => {
    expect(readLayerDepth(state)).toBe(0);
  });
  it("never throws: any state reads as a whole number ≥ 0, and a written depth reads back over any state", () => {
    fc.assert(fc.property(fc.anything(), fc.integer({ min: 1, max: 1000 }), (state, depth) => {
      const read = readLayerDepth(state);
      expect(Number.isInteger(read) && read >= 0).toBe(true);
      expect(readLayerDepth(layerState(state, depth))).toBe(depth);
    }));
  });
});

describe("a mini-app's own entries below (quizzardSub)", () => {
  it("reads the count next to the router's mark, which stays readable", () => {
    const state = { ...screenState(true), quizzardSub: 3, quizzardQuiz: { screen: "editor" } };
    expect(readSubEntries(state)).toBe(3);
    expect(readScreenState(state)).toEqual({ homeBelow: true });
  });
  it.each([null, undefined, "x", {}, screenState(true), { quizzardSub: -1 }, { quizzardSub: 1.5 }, { quizzardSub: "2" }])("is 0 for the first entry and for anything that is not a count: %j", (state) => {
    expect(readSubEntries(state)).toBe(0);
  });
});
