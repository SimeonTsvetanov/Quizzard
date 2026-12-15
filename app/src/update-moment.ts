// When a downloaded new version may go in by itself (Moni 2026-12-13: "push the updates aggressively", but never in the
// middle of work; 2026-12-14: at the first natural break; 2026-12-15: also inside a tool — DECISIONS 2026-12-13,
// 2026-12-14, 2026-12-15). Pure: pwa-moment.ts reads
// the page into an UpdateMomentState and acts on the answer. The loop guard's gap lives with the guard's storage (in
// Home's first load: page-state.ts asks it too); only the constant is imported.
import { AUTO_APPLY_GAP_MS } from "./storage/update-guard.ts";

export { AUTO_APPLY_GAP_MS };

/**
 * How long Home must be left alone before a waiting version reloads it by itself: long enough that a person who is
 * reading Home or reaching for a tile is not interrupted, short enough that an app left on Home updates in seconds.
 */
export const HOME_QUIET_MS = 5_000;
/**
 * How long a tool's screen must be left alone before a waiting version reloads it by itself, at the same address
 * (DECISIONS 2026-12-15): three times Home's quiet time, as a person in a tool reads, thinks or looks at the room longer
 * between taps; short enough that a phone put down in a tool is on the new version before it is picked up again. What a
 * reload could lose holds it off (busy, an update hold, a window open, a field in focus, an Undo).
 */
export const TOOL_QUIET_MS = 15_000;
/**
 * A version that already waited when the page loaded (downloaded in an earlier visit) goes in during this many ms after
 * the start even if the person has tapped: the first taps of a start never turn it into a note (DECISIONS 2026-12-14).
 * Long enough for a slow phone to load the update code and ask the other tabs; short enough that nobody is at work yet.
 */
export const START_GRACE_MS = 5_000;

/** What the page is doing, as far as an automatic update cares. */
export interface UpdateMomentState {
  /** A shell task or a mini-app runs (`state.ts` `isBusy`). */
  readonly isBusy: boolean;
  /** A screen that fills the display (a played quiz, the audience window: `[data-immersive]`). */
  readonly isImmersive: boolean;
  /** The screen on show has finished loading (no tool chunk still on its way). */
  readonly isScreenReady: boolean;
  /** Home is on show (no tool). */
  readonly isHome: boolean;
  /** A dialog, sheet or menu is open (the shell's or a mini-app's), or a field has focus. */
  readonly isAnythingOpen: boolean;
  /** The page is not visible (another app, another tab, the screen is off). */
  readonly isHidden: boolean;
  /**
   * No other tab or window of the app that could be hurt answered (tab-presence.ts). Skip waiting hands every open tab
   * to the new worker, which has deleted the old chunks: another tab's next lazy part would fail and reload it at once.
   */
  readonly isOnlyTab: boolean;
  /**
   * The person is moving to another screen right now (Home ↔ a tool, a tool → another, a screen inside a tool, the start
   * of a game): the rest of the state is the screen being left. The move opens its target in the new version.
   */
  readonly isMove: boolean;
  /** The new version already waited when this page loaded. */
  readonly isWaitingFromStart: boolean;
  /** ms timestamp of the page's start. */
  readonly startedAt: number;
  /** ms timestamp of the last pointer or key input since the page loaded; null = untouched. */
  readonly lastInputAt: number | null;
  /**
   * ms timestamp of the last moment the page came back to the person — it became visible, a busy task or the last update
   * hold ended (an export, a file picker), the screen finished loading —; null = none since the page loaded. A screen's
   * quiet time counts from the later of this and {@link UpdateMomentState.lastInputAt}: what just appeared is being looked
   * at (code review 2026-12-15).
   */
  readonly lastWakeAt: number | null;
  /** ms timestamp of this tab's last automatic update; null = none in this session. */
  readonly lastAutoApplyAt: number | null;
  readonly now: number;
}

/** "apply" = reload into the new version now; "wait" = not now, look again later; "note-only" = leave it to the note's tap. */
export type UpdateMoment = "apply" | "wait" | "note-only";

/**
 * Decides whether a waiting new version may go in by itself now.
 * @remarks Never while busy, immersive, loading or with anything open (a window may hold what another app shared, and
 * it is gone after a reload), never while another tab of the app that could be hurt is open. Then it goes in at the
 * first natural break: a move to another screen, the page going out of sight, a start nobody has worked in yet (untouched,
 * or a version that waited from the start within {@link START_GRACE_MS}), Home left alone for {@link HOME_QUIET_MS}, or a
 * tool's screen left alone for {@link TOOL_QUIET_MS} — both counted from the last input or the last return of the page
 * to the person, whichever is later. A second automatic update within {@link AUTO_APPLY_GAP_MS} is
 * refused ("note-only"): the guard against a reload loop.
 */
export function decideUpdateMoment(state: UpdateMomentState): UpdateMoment {
  if (state.lastAutoApplyAt !== null && state.now - state.lastAutoApplyAt < AUTO_APPLY_GAP_MS) return "note-only";
  const isUnsafe = state.isBusy || state.isImmersive || !state.isScreenReady || state.isAnythingOpen;
  if (isUnsafe || !state.isOnlyTab) return "wait";
  if (state.isMove || state.isHidden || state.lastInputAt === null || isInStartGrace(state)) return "apply";
  return state.now - Math.max(state.lastInputAt, state.lastWakeAt ?? state.lastInputAt) >= quietTime(state.isHome) ? "apply" : "wait";
}

/** How long the screen on show must be left alone before the version goes in: Home's quiet time or a tool's. */
export function quietTime(isHome: boolean): number {
  return isHome ? HOME_QUIET_MS : TOOL_QUIET_MS;
}

/** Nobody is at work yet although the page was touched: the version waited from the start, and the start is still young. */
function isInStartGrace(state: UpdateMomentState): boolean {
  return state.isWaitingFromStart && state.now - state.startedAt < START_GRACE_MS;
}
