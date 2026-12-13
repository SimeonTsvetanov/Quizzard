// The "New quiz" window's steps back over its own history entries (new-quiz-window.ts): each closing or Back of a step
// leaves the entries as a person expects, and what follows waits for the step to land. A window opened again while a
// step is on its way waits for it too, else the step would land on the new window's entry and close it (the shell's
// layers do the same, app/src/router/steps.ts) — and so it does for a closed window still waiting on its Create's write.
import type { App } from "../app/state.ts";

/** How long a step back may take to land before it is given up (ms), as the shell's steps. */
const STEP_WAIT_MS = 1000;

/** The step back (or a closed window's end) on its way, if any. */
let landing: Promise<void> | null = null;

/**
 * Returns the step back or the window's end still on its way (settles when it has landed or was given up), or `null`.
 */
export function pendingStepBack(): Promise<void> | null {
  return landing;
}

/**
 * Steps back over the newest entry of the tool; `next` runs once, when the step has landed (the caller's traversal
 * listener calls the returned function) or after {@link STEP_WAIT_MS}.
 * @param app - the mounted creator
 * @param next - what follows the step (a screen in the entry reached), not run when the creator has gone
 * @returns the landing: call it from the traversal the step causes
 */
export function stepBackThen(app: App, next: () => void): () => void {
  let resolve = (): void => undefined;
  const done = new Promise<void>((settle) => { resolve = settle; });
  let isLanded = false;
  const land = (): void => {
    if (isLanded) return;
    isLanded = true;
    if (landing === done) landing = null;
    resolve();
    if (!app.signal.aborted) next();
  };
  landing = done;
  setTimeout(land, STEP_WAIT_MS);
  app.nav.back();
  return land;
}

/**
 * Makes a window opened before `end` settles wait for it: a window closed while its Create was being written ends once
 * the write has settled (the quiz's page, or a step back — which a new window then waits for in turn).
 * @param end - the closed window's end
 */
export function holdOpening(end: Promise<void>): void {
  landing = end;
  const release = (): void => { if (landing === end) landing = null; };
  end.then(release, release);
}
