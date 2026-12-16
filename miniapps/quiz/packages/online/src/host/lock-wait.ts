// The wait for the room's frozen answers after a lock (online ARCHITECTURE §6 step 6; code review of the host side): the
// room answers a lock within a network round trip, so a held move that still waits after LOCK_WAIT_MS has lost its
// frames somewhere — the show and the lock go out once more; still nothing after as long again, and the host is told
// (chrome.ts draws the banner: "Try again" or "Go on with points by hand"). With the link away the lost room's banner
// speaks instead, so the wait stops. Timers only; what goes out is the caller's (sync.ts).
import type { Live } from "./live.ts";

/**
 * How long a held move waits for the room's answers before the lock goes out again, and again before the host is told,
 * in ms: many round trips even on a slow phone network, short enough that a host who pressed Next is not left wondering
 * (as long as the grace of the lost room's banner, views/away.ts).
 */
export const LOCK_WAIT_MS = 5_000;

/** Says whether the host is told of a stall; only a change is told. */
function setStalled(live: Live, isStalled: boolean): void {
  if (live.stalled === isStalled) return;
  live.stalled = isStalled;
  live.onStall(isStalled);
}

/** Waits LOCK_WAIT_MS for the answers to `q`: then sends again (the first time) or tells the host. */
function arm(live: Live, q: string, resent: boolean, again: () => void): void {
  const timer = setTimeout(() => {
    if (resent) {
      live.lockWait = { q, resent, timer: null };
      setStalled(live, true);
      return;
    }
    // Armed before the frames go out: the sync they cause finds the wait for `q` and leaves it.
    arm(live, q, true, again);
    again();
  }, LOCK_WAIT_MS);
  live.lockWait = { q, resent, timer };
}

/**
 * Stops waiting: the answers came, the game left the question, the link went away or the player was stopped.
 * @param live - the attached player's link
 */
export function stopLockWait(live: Live): void {
  clearTimeout(live.lockWait?.timer ?? undefined);
  live.lockWait = null;
  setStalled(live, false);
}

/**
 * Waits for the room's answers to the question locked: a new wait for a new question, else the one running goes on.
 * @param live - the attached player's link
 * @param q - the question locked
 * @param again - sends the show and the lock again
 */
export function awaitLock(live: Live, q: string, again: () => void): void {
  if (live.lockWait?.q === q) return;
  stopLockWait(live);
  arm(live, q, false, again);
}

/**
 * "Try again" (the banner's): the show and the lock go out once more, and the host is told again if they stay unanswered.
 * @param live - the attached player's link
 * @param again - sends the show and the lock again
 */
export function retryLock(live: Live, again: () => void): void {
  const q = live.lockWait?.q;
  if (q === undefined) return;
  stopLockWait(live);
  arm(live, q, true, again);
  again();
}
