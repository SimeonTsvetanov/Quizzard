// The player's hold on its heroes (heroes PLAN §1.5): the exported page hands the API over at once, the
// app a loader of its lazy chunk. The loader runs once, on the first want() — a game that starts with the
// heroes on, or the host switching them on — and whoever draws listens with onReady() to redraw when the
// API arrives. A failed load leaves the heroes off for this player: the views keep today's screens, the
// failure is kept (hasFailed) and logged, and nothing retries in a loop (a page that cannot load the chunk
// now will not on the next move either).
import type { HeroesApi, HeroesSource } from "./hero-types.ts";

/** The heroes of one player: there, on their way, or not to be had. */
export interface Cast {
  /** The API once it is here; `null` before, without a source, or after a failed load. */
  get(): HeroesApi | null;
  /** Whether the load started by want() failed (the heroes stay off for this player; the menu can say so). */
  hasFailed(): boolean;
  /** Asks for the API: loads it the first time (a given API needs no loading); later calls do nothing. */
  want(): void;
  /**
   * Calls `listener` once when a load started by want() brings the API (never for an API given at once,
   * never after a failed load).
   * @returns a function that stops listening
   */
  onReady(listener: () => void): () => void;
  /**
   * Calls `listener` once when a load started by want() fails (so the host can be told once).
   * @returns a function that stops listening
   */
  onFailed(listener: () => void): () => void;
}

/**
 * Logs that a player goes on without its heroes, with why (a chunk that did not load, a page without their
 * bundle): not a crash, but never silent.
 * @param cause - the load's error, or what the page held in place of the heroes
 */
export function warnNoHeroes(cause: unknown): void {
  console.warn("Quizmage: no heroes", cause);
}

/** Calls every listener of a set once and empties it (a listener may stop listening while it runs). */
function callAll(listeners: Set<() => void>): void {
  const waiting = [...listeners];
  listeners.clear();
  for (const listener of waiting) listener();
}

/**
 * Creates the hold on a player's heroes.
 * @param source - the API itself, a loader of it, or nothing (no heroes in this player)
 */
export function createCast(source: HeroesSource | undefined): Cast {
  let api: HeroesApi | null = typeof source === "object" ? source : null;
  let isAsked = false;
  let hasFailed = false;
  const listeners = new Set<() => void>();
  const failListeners = new Set<() => void>();
  return {
    get: () => api,
    hasFailed: () => hasFailed,
    want() {
      if (isAsked || typeof source !== "function") return;
      isAsked = true;
      source().then(
        (loaded) => {
          api = loaded;
          failListeners.clear();
          callAll(listeners);
        },
        (error: unknown) => {
          hasFailed = true;
          listeners.clear();
          callAll(failListeners);
          // Offline before the chunk was cached, or an old chunk gone after a deploy.
          warnNoHeroes(error);
        },
      );
    },
    onReady(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    onFailed(listener) {
      failListeners.add(listener);
      return () => { failListeners.delete(listener); };
    },
  };
}
