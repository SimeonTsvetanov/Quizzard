// Notes on the quiz's page that live in this visit only and must be read (code review 2026-12-15): what an assistant's
// answer had adjusted (screens/adjusted-note.ts) and the guided start's hand-over ("ready to play", screens/quiz.ts, a
// tip said once). A reload would drop them unread, so while one is due the host's automatic updates are held, and a
// move is never passed to the host to carry a waiting version (moves.ts). The adjusted note is due from its answer until
// it is closed or the quiz is left — also on the quiz's rounds and questions, where it is not drawn (second code review
// 2026-12-15: following only the page lost it to the quiet reload of a round); the tip only while it is on show, as any
// tap closes it for good. The last export's line is carried over a reload instead (entry-keep.ts): holding for it would
// keep every update out of the quiz's page after an export.

import type { App } from "./state.ts";
import { updateHold } from "../dom/update-hold.ts";

/** Marks a note that must be read: while an element with it is in the creator, updates wait. */
export const MUST_READ_ATTRIBUTE = "data-must-read";

/**
 * Tells whether a note that must be read is due now: one is on show, or what an assistant adjusted in the open quiz has
 * not been closed yet (it shows again on the quiz's page).
 * @param app - the mounted creator
 */
export function isMustReadDue(app: App): boolean {
  if (app.host.querySelector(`[${MUST_READ_ATTRIBUTE}]`) !== null) return true;
  const { adjusted } = app.view;
  return adjusted !== null && adjusted.quiz === app.current?.quiz.id;
}

/**
 * Holds the host's automatic updates whenever a note that must be read is due ({@link isMustReadDue}), looked at again
 * whenever the creator draws (a note drawn with a screen, closed, or gone with the screen), until the mount ends.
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
    if (!isMustReadDue(app)) end();
    else release ??= hold();
  };
  const watch = new MutationObserver(sync);
  watch.observe(app.host, { childList: true, subtree: true });
  app.signal.addEventListener("abort", () => {
    watch.disconnect();
    end();
  }, { once: true });
}
