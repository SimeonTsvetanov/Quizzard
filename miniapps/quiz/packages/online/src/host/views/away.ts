// When the host's link to the room is away (online ARCHITECTURE §6 "The host is offline"; screen H6): the banner comes
// only after the link has been away for a few seconds — a short blip shows nothing — and, dismissed with "Wait", comes
// back if the room is still away a while later. Timers only; the banner itself is drawn by chrome.ts.

/** How long the link must be away before the banner shows, in ms. */
export const AWAY_GRACE_MS = 5_000;
/** How long after "Wait" the banner shows again while the link is still away, in ms. */
export const AWAY_AGAIN_MS = 30_000;

/** Follows the link and says when the banner shows and goes. */
export interface AwayWatch {
  /** The link as the game has it now (called after every change; the same value again changes nothing). */
  update(isAway: boolean): void;
  /** The host chose "Wait": the banner is gone, and comes back after {@link AWAY_AGAIN_MS} if still away. */
  dismiss(): void;
  /** Stops every timer. */
  stop(): void;
}

/**
 * Returns a watch of the link.
 * @param show - draws the banner
 * @param hide - takes it away (the link came back while it showed)
 */
export function awayWatch(show: () => void, hide: () => void): AwayWatch {
  let isAway = false;
  let isShown = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const clear = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const wait = (ms: number): void => {
    clear();
    timer = setTimeout(() => {
      timer = null;
      isShown = true;
      show();
    }, ms);
  };
  return {
    update(now) {
      if (now === isAway) return;
      isAway = now;
      if (now) {
        wait(AWAY_GRACE_MS);
        return;
      }
      clear();
      if (isShown) hide();
      isShown = false;
    },
    dismiss() {
      isShown = false;
      if (isAway) wait(AWAY_AGAIN_MS);
    },
    stop: clear,
  };
}
