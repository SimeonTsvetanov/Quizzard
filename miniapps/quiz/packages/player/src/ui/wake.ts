// The screen stays awake while a quiz is played (Screen Wake Lock): a laptop or phone that dims or locks in the middle of
// a long question or a break takes the stage with it. The phones of
// an online game have their own (online/src/phone/awake.ts). Asked for only where the browser has it; a refusal (battery saver, no permission) is not an error. The browser lets the
// lock go when the page is hidden, and may let it go by itself: it is asked for again when the page is back on show, and
// at the next touch or key while none is held (which also serves a browser that wants a tap first).

/** The part of `navigator.wakeLock` used here. */
interface WakeLockLike {
  request(type: "screen"): Promise<WakeLockHeld>;
}

/** A lock the browser gave. */
interface WakeLockHeld {
  release(): Promise<void>;
  addEventListener?(type: "release", listener: () => void): void;
}

/**
 * Keeps the screen awake until the signal ends.
 * @param signal - ends with the player, or with the phone's game
 * @param wakeLock - the browser's wake lock (tests pass their own); left out where the browser has none
 */
export function keepAwake(signal: AbortSignal, wakeLock: WakeLockLike | undefined = (navigator as { wakeLock?: WakeLockLike }).wakeLock): void {
  if (!wakeLock) return;
  let held: WakeLockHeld | null = null;
  let isAsking = false;
  const ask = (): void => {
    if (signal.aborted || isAsking || held !== null || document.visibilityState !== "visible") return;
    isAsking = true;
    void wakeLock.request("screen").then((lock) => {
      // The player closed, or the page was hidden, while the browser was answering: let it go at once.
      if (signal.aborted || document.visibilityState !== "visible") { void lock.release().catch(() => undefined); return; }
      held = lock;
      lock.addEventListener?.("release", () => { if (held === lock) held = null; });
    }).catch(() => undefined).finally(() => { isAsking = false; });
  };
  const release = (): void => {
    void held?.release().catch(() => undefined);
    held = null;
  };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") ask(); else release(); }, { signal });
  document.addEventListener("pointerup", ask, { signal, capture: true });
  document.addEventListener("keydown", ask, { signal, capture: true });
  signal.addEventListener("abort", release);
  ask();
}
