// No clip comes in over a game (agents media SPEC §6): nothing is fetched and no quiz is changed while one is on the stage.
import type { App } from "../app/state.ts";

/** How often a game on the stage is looked at again, in ms. */
export const GAME_CHECK_MS = 1_000;

/** Waits, or less when the signal ends it. */
export type Wait = (ms: number, signal: AbortSignal) => Promise<void>;

/** The wait of a real page. */
export const wait: Wait = (ms, signal) => new Promise((resolve) => {
  if (signal.aborted) {
    resolve();
    return;
  }
  const end = (): void => {
    clearTimeout(timer);
    signal.removeEventListener("abort", end);
    resolve();
  };
  const timer = setTimeout(end, ms);
  signal.addEventListener("abort", end);
});

/**
 * Waits while a game is on the stage.
 * @param app - the mounted creator
 * @param pause - how it waits; tests hand over their own
 * @returns `false` when the creator ended first
 */
export async function afterGame(app: App, pause: Wait = wait): Promise<boolean> {
  while (!app.signal.aborted && (app.route.screen === "play" || app.route.screen === "sample")) await pause(GAME_CHECK_MS, app.signal);
  return !app.signal.aborted;
}
