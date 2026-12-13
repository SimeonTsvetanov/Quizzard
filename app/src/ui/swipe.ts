// Recognises a one-finger sideways swipe from the touch points of one gesture — pure, no DOM, so every rule is
// unit-tested (swipe.test.ts). ui/menu-swipe.ts feeds it wherever the menu button is on show (Home and the tools) and
// opens or closes the menu with the result.

/** One touch point of the tracked finger, in CSS pixels and milliseconds. */
export interface SwipeSample {
  readonly x: number;
  readonly y: number;
  readonly time: number;
  /** How many fingers were on the screen at that moment. */
  readonly fingers: number;
}

/** Everything known about one gesture once its last finger has lifted (or the browser took it). */
export interface SwipeGesture {
  /** The `pointerType` of the pointer that started it ("touch", "pen", "mouse"). */
  readonly pointerType: string;
  /** It began on something that handles sideways moves itself (swipe-start.ts: a sideways scroller, a field, …). */
  readonly isStartOwned: boolean;
  /** The browser or the system took the gesture (`touchcancel`: an edge Back gesture, a long press). */
  readonly isCancelled: boolean;
  /** From the first touch to the lift, in order. */
  readonly samples: readonly SwipeSample[];
}

/** Above this width the menu is a dropdown under its button, not a side sheet (menu.css): no swipe there. */
export const MENU_DROPDOWN = "(width > 600px)";

/** Which way the finger went. */
export type SwipeDirection = "left" | "right";

/** What a swipe does to the menu. */
export type MenuSwipeAction = "open" | "close";

/**
 * The thresholds (DECISIONS 2026-12-11). 64 px: wider than a 44 px tap target and far past the few pixels a finger
 * drifts in a tap or at the start of a scroll, yet a short thumb flick on a 320 px phone. Ratio 2: the sideways
 * distance is at least twice the largest up-or-down drift — within about 27° of horizontal, so a scroll that leans
 * never counts. 600 ms: a flick takes 100–300 ms; longer is a slow drag, reading or the long press that starts a
 * text selection (500 ms in Chrome and Safari).
 */
export const SWIPE_LIMITS = { minDistance: 64, minRatio: 2, maxDuration: 600 } as const;

/**
 * Returns the direction of a one-finger sideways swipe, or null for anything else.
 * @param gesture - the gesture from its first touch to its lift
 * @returns null for a mouse or pen, a second finger at any moment, a start on something that owns sideways moves, a cancelled
 * gesture, or one that is too short, too slow or not clearly horizontal ({@link SWIPE_LIMITS})
 */
export function recogniseSwipe(gesture: SwipeGesture): SwipeDirection | null {
  const { samples } = gesture;
  const first = samples[0];
  const last = samples.at(-1);
  if (first === undefined || last === undefined) return null;
  if (gesture.pointerType !== "touch" || gesture.isStartOwned || gesture.isCancelled) return null;
  if (samples.some((sample) => sample.fingers !== 1)) return null; // two fingers = pinch or zoom, never a swipe
  const dx = last.x - first.x;
  const drift = samples.reduce((most, sample) => Math.max(most, Math.abs(sample.y - first.y)), 0);
  if (Math.abs(dx) < SWIPE_LIMITS.minDistance) return null;
  if (Math.abs(dx) < SWIPE_LIMITS.minRatio * drift) return null;
  if (last.time - first.time > SWIPE_LIMITS.maxDuration) return null;
  return dx < 0 ? "left" : "right";
}

/**
 * Returns what a swipe does to the menu: the menu comes from the right edge, so the finger moves the way the sheet
 * moves — left opens a closed menu, right closes an open one.
 * @param direction - the recognised swipe, or null
 * @param isMenuOpen - whether the menu is open now
 */
export function menuSwipeAction(direction: SwipeDirection | null, isMenuOpen: boolean): MenuSwipeAction | null {
  if (direction === "left" && !isMenuOpen) return "open";
  if (direction === "right" && isMenuOpen) return "close";
  return null;
}
