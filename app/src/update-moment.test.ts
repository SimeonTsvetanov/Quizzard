// Unit tests for update-moment.ts: when a waiting new version may go in by itself (DECISIONS 2026-12-13).
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { AUTO_APPLY_GAP_MS, HOME_QUIET_MS, decideUpdateMoment, type UpdateMoment, type UpdateMomentState } from "./update-moment.ts";

const NOW = 1_000_000;
/** Home, nothing open, visible, touched a minute ago, no automatic update yet: a safe moment. */
const quietHome: UpdateMomentState = {
  isBusy: false, isImmersive: false, isScreenReady: true, isHome: true, isAnythingOpen: false, isHidden: false, isOnlyTab: true,
  lastInputAt: NOW - 60_000, lastAutoApplyAt: null, now: NOW,
};

describe("decideUpdateMoment", () => {
  const cases: readonly [string, Partial<UpdateMomentState>, UpdateMoment][] = [
    ["Home left alone for the quiet time", {}, "apply"],
    ["Home exactly at the quiet time", { lastInputAt: NOW - HOME_QUIET_MS }, "apply"],
    ["Home touched just now", { lastInputAt: NOW - 1_000 }, "wait"],
    ["Home touched just now but hidden", { lastInputAt: NOW - 1_000, isHidden: true }, "apply"],
    ["Home with the menu or a sheet open", { isAnythingOpen: true }, "wait"],
    ["Home with a sheet open, hidden", { isAnythingOpen: true, isHidden: true }, "wait"],
    ["a tool the person touched", { isHome: false }, "wait"],
    ["a tool the person touched, hidden", { isHome: false, isHidden: true }, "wait"],
    ["a tool just started, untouched", { isHome: false, lastInputAt: null }, "apply"],
    ["a tool still loading, untouched", { isHome: false, lastInputAt: null, isScreenReady: false }, "wait"],
    ["a played quiz, untouched", { isHome: false, lastInputAt: null, isImmersive: true, isBusy: true }, "wait"],
    ["busy on Home", { isBusy: true }, "wait"],
    // Corrected after the code review (DECISIONS 2026-12-13): untouched no longer outranks an open window.
    ["Home just started, untouched, a sheet open by its link", { lastInputAt: null, isAnythingOpen: true }, "wait"],
    ["a tool just started, untouched, a window open (another app's shared AI answer)", { isHome: false, lastInputAt: null, isAnythingOpen: true }, "wait"],
    ["Home left alone, another tab of the app open", { isOnlyTab: false }, "wait"],
    ["Home hidden, another tab of the app open", { isOnlyTab: false, isHidden: true }, "wait"],
    ["just started, untouched, another tab of the app open", { lastInputAt: null, isOnlyTab: false }, "wait"],
    ["an automatic update a minute ago", { lastAutoApplyAt: NOW - 60_000 }, "note-only"],
    ["an automatic update long ago", { lastAutoApplyAt: NOW - AUTO_APPLY_GAP_MS }, "apply"],
  ];
  for (const [name, change, expected] of cases) {
    it(`${name} → ${expected}`, () => {
      expect(decideUpdateMoment({ ...quietHome, ...change })).toBe(expected);
    });
  }

  const anyState = fc.record({
    isBusy: fc.boolean(), isImmersive: fc.boolean(), isScreenReady: fc.boolean(), isHome: fc.boolean(),
    isAnythingOpen: fc.boolean(), isHidden: fc.boolean(), isOnlyTab: fc.boolean(),
    lastInputAt: fc.option(fc.integer({ min: 0, max: NOW }), { nil: null }),
    lastAutoApplyAt: fc.option(fc.integer({ min: 0, max: NOW }), { nil: null }),
    now: fc.constant(NOW),
  });

  it("never applies while busy, immersive, loading, or in a tool the person has touched", () => {
    fc.assert(fc.property(anyState, (state) => {
      const isUnsafe = state.isBusy || state.isImmersive || !state.isScreenReady || (!state.isHome && state.lastInputAt !== null);
      return !isUnsafe || decideUpdateMoment(state) !== "apply";
    }));
  });

  it("never applies while anything is open or another tab of the app is open, touched or not", () => {
    fc.assert(fc.property(anyState, (state) =>
      (!state.isAnythingOpen && state.isOnlyTab) || decideUpdateMoment(state) !== "apply"));
  });

  it("never applies twice within the loop guard's gap", () => {
    fc.assert(fc.property(anyState, fc.integer({ min: 0, max: AUTO_APPLY_GAP_MS - 1 }), (state, ago) =>
      decideUpdateMoment({ ...state, lastAutoApplyAt: NOW - ago }) === "note-only"));
  });
});
