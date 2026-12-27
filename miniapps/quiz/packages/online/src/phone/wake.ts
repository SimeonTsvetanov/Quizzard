// The phone page waking up (SPEC O8, O5): a team locks its phone between questions. Shown again, back from the
// back/forward cache or back online, the page checks its socket at once (link `wake`) instead of at the next keep-alive,
// and the countdown takes the time its monotonic clock did not count while the phone slept (many phones stop it).
// Started and stopped by join.ts; a reconnect brings the room's whole picture, which anchors the countdown anew.
import { type PageClocks, type Run, clocksOf, render } from "./run.ts";

/** Under this much difference between the two clocks, in ms, they are taken to agree (timers, a busy page). */
export const SLEEP_SLACK_MS = 1_000;

/**
 * Returns the time the page's monotonic clock missed while the page was hidden: what the wall clock counted beyond it.
 * The wall clock only measures that span — it is never compared with the room's (SPEC O5) — and a wall clock set back
 * or a gap within {@link SLEEP_SLACK_MS} gives nothing.
 * @param hidden - both clocks when the page was hidden
 * @param shown - both clocks when it was shown again
 */
export function missedSleepMs(hidden: PageClocks, shown: PageClocks): number {
  const missed = shown.wall - hidden.wall - (shown.mono - hidden.mono);
  return missed > SLEEP_SLACK_MS ? missed : 0;
}

/** The page is back: the countdown takes the sleep its clock missed, and the socket is checked. */
function woke(run: Run, hidden: PageClocks | null): void {
  if (hidden !== null) run.sleptMs += missedSleepMs(hidden, clocksOf(run));
  run.transport?.wake();
  render(run);
}

/**
 * Watches the page being hidden and shown, restored from the back/forward cache, and the network coming back.
 * @param run - the page
 * @returns stops watching
 */
export function watchWake(run: Run): () => void {
  const document = run.options.root.ownerDocument;
  const view = document.defaultView ?? window;
  let hidden: PageClocks | null = null;
  const onVisibility = (): void => {
    if (document.visibilityState === "hidden") {
      hidden = clocksOf(run);
      run.lateSeen?.stop();
      return;
    }
    woke(run, hidden);
    hidden = null;
  };
  const onPageShow = (event: PageTransitionEvent): void => {
    if (!event.persisted) return;
    woke(run, hidden);
    hidden = null;
  };
  const onOnline = (): void => { run.transport?.wake(); };
  document.addEventListener("visibilitychange", onVisibility);
  view.addEventListener("pageshow", onPageShow);
  view.addEventListener("online", onOnline);
  return () => {
    document.removeEventListener("visibilitychange", onVisibility);
    view.removeEventListener("pageshow", onPageShow);
    view.removeEventListener("online", onOnline);
  };
}
