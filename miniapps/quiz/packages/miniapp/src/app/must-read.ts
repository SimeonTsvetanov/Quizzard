// Notes on the quiz's page that live in this visit only and must be read (code review 2026-12-15): what an assistant's
// answer had adjusted (screens/adjusted-note.ts) and the guided start's hand-over ("ready to play", screens/quiz.ts, a
// tip said once). A reload would drop them unread, so while one is on show the host's automatic updates are held, and a
// move from it is never passed to the host to carry a waiting version (moves.ts). The last export's line is carried over
// a reload instead (entry-keep.ts): holding for it would keep every update out of the quiz's page after an export.

import type { App } from "./state.ts";
import { updateHold } from "../dom/update-hold.ts";

/** Marks a note that must be read: while an element with it is in the creator, updates wait. */
export const MUST_READ_ATTRIBUTE = "data-must-read";

/**
 * Tells whether a note that must be read is on show now.
 * @param app - the mounted creator
 */
export function isMustReadOnShow(app: App): boolean {
  return app.host.querySelector(`[${MUST_READ_ATTRIBUTE}]`) !== null;
}

/**
 * Holds the host's automatic updates whenever a note that must be read is in the creator — drawn with a screen, closed,
 * or gone with the screen —, until the mount ends.
 * @param app - the mounted creator
 */
export function holdWhileMustRead(app: App): void {
  const hold = updateHold(app.context);
  let release: (() => void) | null = null;
  const end = (): void => {
    release?.();
    release = null;
  };
  const sync = (): void => {
    if (!isMustReadOnShow(app)) end();
    else release ??= hold();
  };
  const watch = new MutationObserver(sync);
  watch.observe(app.host, { childList: true, subtree: true });
  app.signal.addEventListener("abort", () => {
    watch.disconnect();
    end();
  }, { once: true });
}
