// When a downloaded new version may go in by itself (Moni 2026-12-13: "push the updates aggressively", but never in the
// middle of work; DECISIONS 2026-12-13). Pure: pwa-moment.ts reads the page into an UpdateMomentState and acts on the answer.

/**
 * How long Home must be left alone before a waiting version reloads it by itself: long enough that a person who is
 * reading Home or reaching for a tile is not interrupted, short enough that an app left on Home updates in seconds.
 */
export const HOME_QUIET_MS = 5_000;
/** At most one automatic update per this many ms in a tab (sessionStorage): a second one falls back to the Reload note. */
export const AUTO_APPLY_GAP_MS = 5 * 60_000;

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
  /** A dialog, sheet or menu is open, or a field has focus. */
  readonly isAnythingOpen: boolean;
  /** The page is not visible (another app, another tab, the screen is off). */
  readonly isHidden: boolean;
  /** ms timestamp of the last pointer or key input since the page loaded; null = untouched. */
  readonly lastInputAt: number | null;
  /** ms timestamp of this tab's last automatic update; null = none in this session. */
  readonly lastAutoApplyAt: number | null;
  readonly now: number;
}

/** "apply" = reload into the new version now; "wait" = not now, look again later; "note-only" = leave it to the Reload note. */
export type UpdateMoment = "apply" | "wait" | "note-only";

/**
 * Decides whether a waiting new version may go in by itself now.
 * @remarks Never while busy or immersive, never in a tool the person has touched. It goes in when the app has just
 * started and is untouched (any screen), or on Home with nothing open once the page is hidden or has been left alone for
 * {@link HOME_QUIET_MS}. A second automatic update within {@link AUTO_APPLY_GAP_MS} is refused ("note-only"): the guard
 * against a reload loop.
 */
export function decideUpdateMoment(state: UpdateMomentState): UpdateMoment {
  if (state.lastAutoApplyAt !== null && state.now - state.lastAutoApplyAt < AUTO_APPLY_GAP_MS) return "note-only";
  if (state.isBusy || state.isImmersive || !state.isScreenReady) return "wait";
  if (state.lastInputAt === null) return "apply";
  if (!state.isHome || state.isAnythingOpen) return "wait";
  return state.isHidden || state.now - state.lastInputAt >= HOME_QUIET_MS ? "apply" : "wait";
}
