// A move to another screen can carry a waiting new version (DECISIONS 2026-12-14, 2026-12-15): screen.ts passes every
// move the router makes after the first screen through here (Home ↔ a tool, a tool → another), and a mini-app its own
// moves to a screen a reload restores (`context.shell.passMove`: the quiz creator's library → a quiz → a round or a
// question, and Play). While a version waits the update code (pwa-moment.ts) may take it — the target then opens in the
// new version, by a reload at the address already written, instead of in this page. In Home's first load; the taker's
// code is in the lazy update chunk.

/**
 * Takes a move or lets it go: true = taken (the taker either reloads into the new version or calls `proceed` later,
 * once it knows it cannot); false = not taken, the move happens now.
 */
export type MoveTaker = (proceed: () => void) => boolean;

let taker: MoveTaker | null = null;

/**
 * Lets `next` take the moves from now on (one taker at a time: a newer one replaces the older).
 * @returns the function that stops it taking moves (a no-op once another taker has replaced it)
 */
export function setMoveTaker(next: MoveTaker): () => void {
  taker = next;
  return () => {
    if (taker === next) taker = null;
  };
}

/** Runs a move: through the taker while one is set, else at once. */
export function passMove(move: () => void): void {
  if (!taker?.(move)) move();
}
