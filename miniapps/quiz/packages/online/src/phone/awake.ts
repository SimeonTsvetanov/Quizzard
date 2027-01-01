// The team's phone stays awake while it plays (Moni, 2027-01-02; Screen Wake Lock): from the moment the team has its place
// in the room — the lobby, questions, breaks — until the game ends, the room is gone or the team is out. A phone
// forgotten on a table does not burn all night: after AWAKE_IDLE_MS with nothing new from the room and no touch its screen
// may sleep, and the next one of either keeps it awake again. A browser without the lock, or one that refuses it (battery
// saver), is no error; refused or let go by the system, it is asked for again at the next touch. The browser lets it go
// with a hidden page, so it is asked for when the page is back. run.ts calls `follow` at every change. The stage has its own
// (the player's ui/wake.ts): the phone page takes no code of the player's stage.
import type { PageState } from "./screen.ts";

/** How long the screen stays awake with nothing new from the room and no touch, in ms: longer than any usual break. */
export const AWAKE_IDLE_MS = 30 * 60 * 1000;

/** The part of `navigator.wakeLock` used here. */
interface WakeLockLike {
  request(type: "screen"): Promise<ScreenLock>;
}

/** A lock the browser gave. */
interface ScreenLock {
  release(): Promise<void>;
  addEventListener?(type: "release", listener: () => void): void;
}

/** The phone's hold on its screen. */
export interface Awake {
  /** The page changed: holds the screen awake, or lets it go. */
  follow(page: PageState): void;
  /** Lets the screen go for good. */
  stop(): void;
}

/** Whether the team is in a game that goes on. */
function isPlaying({ model }: Pick<PageState, "model">): boolean {
  return model.seat !== null && model.bye === null && model.picture?.state !== "ended";
}

/**
 * Creates the phone's hold on its screen; nothing is held before the first {@link Awake.follow} of a team in a game.
 * @param document - the page's document
 */
export function createAwake(document: Document): Awake {
  const ended = new AbortController();
  let isWanted = false;
  let isAsking = false;
  let lock: ScreenLock | null = null;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let seen: PageState["model"] | null = null;

  const mayHold = (): boolean => isWanted && document.visibilityState === "visible";
  const release = (held: ScreenLock | null): void => { void held?.release().catch(() => undefined); };
  /** Asks for the lock, or lets it go, as the moment wants it. */
  const settle = (): void => {
    if (!mayHold()) {
      release(lock);
      lock = null;
      return;
    }
    const wakeLock = (navigator as { wakeLock?: WakeLockLike }).wakeLock;
    if (wakeLock === undefined || lock !== null || isAsking) return;
    isAsking = true;
    void wakeLock.request("screen").then((given) => {
      // The game ended or the page was hidden while the browser was answering.
      if (!mayHold()) { release(given); return; }
      lock = given;
      given.addEventListener?.("release", () => { if (lock === given) lock = null; });
    }).catch(() => undefined).finally(() => { isAsking = false; });
  };
  const want = (wanted: boolean): void => {
    clearTimeout(idle);
    isWanted = wanted;
    if (wanted) idle = setTimeout(() => { want(false); }, AWAKE_IDLE_MS);
    settle();
  };
  document.addEventListener("visibilitychange", settle, { signal: ended.signal });
  // `pointerup`, not `pointerdown`: a browser that wants a tap first counts it from there.
  document.addEventListener("pointerup", () => { if (seen !== null) want(isPlaying({ model: seen })); }, { signal: ended.signal, capture: true });

  return {
    follow: ({ model }) => {
      // Only what the room said counts as new: a phone that tries to reconnect to nothing for hours may sleep.
      const isSame = seen !== null && model.picture === seen.picture && model.seat === seen.seat && model.bye === seen.bye;
      if (isSame || ended.signal.aborted) return;
      seen = model;
      want(isPlaying({ model }));
    },
    stop: () => {
      ended.abort();
      want(false);
    },
  };
}
