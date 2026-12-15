// Unit tests for update-moment.ts: when a waiting new version may go in by itself (DECISIONS 2026-12-13, 2026-12-14,
// 2026-12-15).
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { AUTO_APPLY_GAP_MS, HOME_QUIET_MS, START_GRACE_MS, TOOL_QUIET_MS, decideUpdateMoment, type UpdateMoment, type UpdateMomentState } from "./update-moment.ts";

const NOW = 1_000_000;
/** Home, nothing open, visible, touched a minute ago, started long ago, no automatic update yet: a safe moment. */
const quietHome: UpdateMomentState = {
  isBusy: false, isImmersive: false, isScreenReady: true, isHome: true, isAnythingOpen: false, isHidden: false, isOnlyTab: true,
  isMove: false, isWaitingFromStart: false, startedAt: NOW - 600_000, lastInputAt: NOW - 60_000, lastWakeAt: null, lastAutoApplyAt: null, now: NOW,
};
/** A tool the person tapped a moment ago, nothing open: the place where the version used to wait for the Reload note. */
const touchedTool: Partial<UpdateMomentState> = { isHome: false, lastInputAt: NOW - 1_000 };

describe("decideUpdateMoment", () => {
  const cases: readonly [string, Partial<UpdateMomentState>, UpdateMoment][] = [
    ["Home left alone for the quiet time", {}, "apply"],
    ["Home exactly at the quiet time", { lastInputAt: NOW - HOME_QUIET_MS }, "apply"],
    ["Home touched just now", { lastInputAt: NOW - 1_000 }, "wait"],
    ["Home touched just now but hidden", { lastInputAt: NOW - 1_000, isHidden: true }, "apply"],
    ["Home with the menu or a sheet open", { isAnythingOpen: true }, "wait"],
    ["Home with a sheet open, hidden", { isAnythingOpen: true, isHidden: true }, "wait"],
    ["a tool the person touched", touchedTool, "wait"],
    // 2026-12-15: a tool's screen left alone for TOOL_QUIET_MS takes it too (DECISIONS "A waiting version also goes in inside a tool").
    ["a tool left alone for its quiet time", { isHome: false, lastInputAt: NOW - TOOL_QUIET_MS }, "apply"],
    ["a tool left alone a second less than its quiet time", { isHome: false, lastInputAt: NOW - TOOL_QUIET_MS + 1_000 }, "wait"],
    ["a tool left alone for Home's quiet time only", { isHome: false, lastInputAt: NOW - HOME_QUIET_MS }, "wait"],
    ["a quiet tool with a window open", { isHome: false, lastInputAt: NOW - 60_000, isAnythingOpen: true }, "wait"],
    ["a quiet tool out of sight with a field in focus or an Undo offered", { isHome: false, lastInputAt: NOW - 60_000, isAnythingOpen: true, isHidden: true }, "wait"],
    ["a quiet played quiz", { isHome: false, lastInputAt: NOW - 60_000, isImmersive: true }, "wait"],
    ["a quiet tool while busy or holding updates", { isHome: false, lastInputAt: NOW - 60_000, isBusy: true }, "wait"],
    ["a quiet tool still loading", { isHome: false, lastInputAt: NOW - 60_000, isScreenReady: false }, "wait"],
    ["a quiet tool, another tab of the app open", { isHome: false, lastInputAt: NOW - 60_000, isOnlyTab: false }, "wait"],
    ["a quiet tool within the loop guard's gap", { isHome: false, lastInputAt: NOW - 60_000, lastAutoApplyAt: NOW - 60_000 }, "note-only"],
    ["Home a second less than its quiet time", { lastInputAt: NOW - HOME_QUIET_MS + 1_000 }, "wait"],
    // Code review 2026-12-15: the quiet time counts from the later of the last input and the last return of the page.
    ["a tool touched long ago, visible again a moment ago (back from the pocket)", { isHome: false, lastInputAt: NOW - 600_000, lastWakeAt: NOW - 1_000 }, "wait"],
    ["a tool whose long export ended a moment ago", { isHome: false, lastInputAt: NOW - 60_000, lastWakeAt: NOW - TOOL_QUIET_MS + 1 }, "wait"],
    ["a tool left alone for its quiet time after its export ended", { isHome: false, lastInputAt: NOW - 60_000, lastWakeAt: NOW - TOOL_QUIET_MS }, "apply"],
    ["Home visible again a moment ago", { lastWakeAt: NOW - 1_000 }, "wait"],
    ["Home visible again for its quiet time", { lastWakeAt: NOW - HOME_QUIET_MS }, "apply"],
    ["a return long before the last input counts the input", { isHome: false, lastInputAt: NOW - 1_000, lastWakeAt: NOW - 600_000 }, "wait"],
    ["a tool hidden right after it came back: a natural break", { isHome: false, lastWakeAt: NOW - 1_000, isHidden: true }, "apply"],
    ["untouched since the start, visible again a moment ago (the start's rule stays)", { lastInputAt: null, lastWakeAt: NOW - 1_000 }, "apply"],
    // 2026-12-14: the first natural break takes it (DECISIONS "Updates go in at the first natural break").
    ["a tool the person touched, hidden", { ...touchedTool, isHidden: true }, "apply"],
    ["a move out of a tool the person touched", { ...touchedTool, isMove: true }, "apply"],
    ["a move from Home touched just now (to a tool)", { lastInputAt: NOW - 100, isMove: true }, "apply"],
    ["a move out of a busy tool", { ...touchedTool, isMove: true, isBusy: true }, "wait"],
    ["a move out of a played quiz", { ...touchedTool, isMove: true, isBusy: true, isImmersive: true }, "wait"],
    ["a move out of a tool still loading", { ...touchedTool, isMove: true, isScreenReady: false }, "wait"],
    ["a move with a window open or a field focused", { ...touchedTool, isMove: true, isAnythingOpen: true }, "wait"],
    ["a move while another tab of the app is open", { ...touchedTool, isMove: true, isOnlyTab: false }, "wait"],
    ["a move within the loop guard's gap", { ...touchedTool, isMove: true, lastAutoApplyAt: NOW - 60_000 }, "note-only"],
    ["a tool hidden with a field focused", { ...touchedTool, isHidden: true, isAnythingOpen: true }, "wait"],
    ["a tool hidden while busy", { ...touchedTool, isHidden: true, isBusy: true }, "wait"],
    ["a tool hidden, another tab open", { ...touchedTool, isHidden: true, isOnlyTab: false }, "wait"],
    ["a tool just started, untouched", { isHome: false, lastInputAt: null }, "apply"],
    ["a tool still loading, untouched", { isHome: false, lastInputAt: null, isScreenReady: false }, "wait"],
    ["a played quiz, untouched", { isHome: false, lastInputAt: null, isImmersive: true, isBusy: true }, "wait"],
    ["busy on Home", { isBusy: true }, "wait"],
    // A version downloaded in an earlier visit: the first taps of the start do not hold it back.
    ["waiting from the start, a tool tapped in the first second", { ...touchedTool, isWaitingFromStart: true, startedAt: NOW - 1_500 }, "apply"],
    ["waiting from the start, just inside the grace", { ...touchedTool, isWaitingFromStart: true, startedAt: NOW - START_GRACE_MS + 1 }, "apply"],
    ["waiting from the start, the grace is over", { ...touchedTool, isWaitingFromStart: true, startedAt: NOW - START_GRACE_MS }, "wait"],
    ["found during this visit, a tool tapped in the first second", { ...touchedTool, startedAt: NOW - 1_500 }, "wait"],
    ["waiting from the start, a window open", { ...touchedTool, isWaitingFromStart: true, startedAt: NOW - 1_500, isAnythingOpen: true }, "wait"],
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
    isAnythingOpen: fc.boolean(), isHidden: fc.boolean(), isOnlyTab: fc.boolean(), isMove: fc.boolean(), isWaitingFromStart: fc.boolean(),
    startedAt: fc.integer({ min: 0, max: NOW }),
    lastInputAt: fc.option(fc.integer({ min: 0, max: NOW }), { nil: null }),
    lastWakeAt: fc.option(fc.integer({ min: 0, max: NOW }), { nil: null }),
    lastAutoApplyAt: fc.option(fc.integer({ min: 0, max: NOW }), { nil: null }),
    now: fc.constant(NOW),
  });

  it("never applies while busy, immersive, loading, with anything open or another tab of the app open", () => {
    fc.assert(fc.property(anyState, (state) => {
      const isUnsafe = state.isBusy || state.isImmersive || !state.isScreenReady || state.isAnythingOpen || !state.isOnlyTab;
      return !isUnsafe || decideUpdateMoment(state) !== "apply";
    }));
  });

  // Changed 2026-12-15: "at work" in a tool now means touched within TOOL_QUIET_MS (it used to be any touch since the start).
  // Changed after the code review 2026-12-15: within its quiet time after the last input or the last return of the page.
  it("never applies in a visible screen the person touched or came back to within its quiet time, unless they move away", () => {
    fc.assert(fc.property(anyState, (state) => {
      const quietMs = state.isHome ? HOME_QUIET_MS : TOOL_QUIET_MS;
      const since = Math.max(state.lastInputAt ?? 0, state.lastWakeAt ?? 0);
      const isAtWork = !state.isHidden && !state.isMove && state.lastInputAt !== null && state.now - since < quietMs
        && (!state.isWaitingFromStart || state.now - state.startedAt >= START_GRACE_MS);
      return !isAtWork || decideUpdateMoment(state) !== "apply";
    }));
  });

  it("a safe screen left alone for its quiet time always applies outside the loop guard's gap", () => {
    fc.assert(fc.property(anyState, fc.integer({ min: 0, max: 600_000 }), (state, extra) => {
      const quietMs = state.isHome ? HOME_QUIET_MS : TOOL_QUIET_MS;
      const lastWakeAt = state.lastWakeAt === null ? null : Math.min(state.lastWakeAt, NOW - quietMs);
      const safe = { ...state, isBusy: false, isImmersive: false, isScreenReady: true, isAnythingOpen: false, isOnlyTab: true, lastAutoApplyAt: null, lastInputAt: NOW - quietMs - extra, lastWakeAt };
      return decideUpdateMoment(safe) === "apply";
    }));
  });

  it("a safe move, hidden page or untouched start always applies outside the loop guard's gap", () => {
    fc.assert(fc.property(anyState, (state) => {
      const safe = { ...state, isBusy: false, isImmersive: false, isScreenReady: true, isAnythingOpen: false, isOnlyTab: true, lastAutoApplyAt: null };
      const isBreak = state.isMove || state.isHidden || state.lastInputAt === null;
      return !isBreak || decideUpdateMoment(safe) === "apply";
    }));
  });

  it("never applies twice within the loop guard's gap", () => {
    fc.assert(fc.property(anyState, fc.integer({ min: 0, max: AUTO_APPLY_GAP_MS - 1 }), (state, ago) =>
      decideUpdateMoment({ ...state, lastAutoApplyAt: NOW - ago }) === "note-only"));
  });
});
