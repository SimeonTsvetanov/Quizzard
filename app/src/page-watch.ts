// The page as the update rule sees it (pwa-moment.ts, DECISIONS 2026-12-13, 2026-12-14, 2026-12-15): read into the rule's state,
// and watched for every change that can make a moment safe. In the lazy update chunk with pwa-moment.ts.
import { lastInputAt, lastWakeAt } from "./input-track.ts";
import { readPageSafety } from "./page-state.ts";
import { HELD_EVENT, IDLE_EVENT, SETTLED_EVENT, areUpdatesHeld } from "./state.ts";
import { readLastAutoUpdate } from "./storage/update-guard.ts";
import { HOME_QUIET_MS, TOOL_QUIET_MS, type UpdateMomentState } from "./update-moment.ts";

/**
 * The page's part of the rule's state (the other tabs, the move and the start are known apart), and whether an update
 * hold keeps the version out until the person is done here (the note says so).
 */
export type PageMomentState = Omit<UpdateMomentState, "isOnlyTab" | "isMove" | "isWaitingFromStart"> & { readonly isHeld: boolean };

/** Reads the page into the rule's state. */
export function readUpdateMoment(): PageMomentState {
  const now = Date.now();
  return {
    ...readPageSafety(),
    isHeld: areUpdatesHeld(),
    isHome: !document.documentElement.hasAttribute("data-tool"),
    isHidden: document.visibilityState === "hidden",
    startedAt: Math.round(performance.timeOrigin),
    lastInputAt: lastInputAt(),
    lastWakeAt: lastWakeAt(),
    lastAutoApplyAt: readLastAutoUpdate(now),
    now,
  };
}

/** The quiet times that may make a moment safe: Home's and a tool's (the screen may change meanwhile). */
const QUIET_TIMES: readonly number[] = [HOME_QUIET_MS, TOOL_QUIET_MS];

/** When the quiet time of the screen on show started: the last input or the last return of the page, whichever is later. */
function quietSince(): number | null {
  const input = lastInputAt();
  const wake = lastWakeAt();
  if (input === null || wake === null) return input ?? wake;
  return Math.max(input, wake);
}

/**
 * Calls `check` on every change that can make a moment safe: the end of the quiet times after the last input or the
 * last return of the page to the person (input starts them again), a hidden or visible page, the start or end of a busy
 * task or of an update hold, an Undo toast that goes, a screen change or a screen ready, a dialog that closes, a field
 * that loses focus.
 * @returns the function that stops watching
 */
export function watchPage(check: () => void): () => void {
  let quiet: ReturnType<typeof setTimeout>[] = [];
  let isWatching = true;
  const later = (): void => { setTimeout(check); }; // after the event's own handlers (a dialog's close, focus moving on)
  const rearm = (): void => {
    for (const timer of quiet) clearTimeout(timer);
    if (!isWatching) return; // a re-arm that was already on its way when the watch stopped
    const since = quietSince();
    quiet = since === null ? [] : QUIET_TIMES.map((ms) => setTimeout(check, Math.max(0, since + ms - Date.now())));
  };
  // input-track.ts notes the moment in its own listener; read after it, so the quiet times start from this event.
  const onInput = (): void => { setTimeout(rearm); };
  const wake = (): void => { setTimeout(() => { rearm(); check(); }); };
  const onVisibility = (): void => {
    check(); // hidden: a natural break, taken before the browser may freeze the page
    if (document.visibilityState === "visible") wake();
  };
  const screen = new MutationObserver(later);
  screen.observe(document.documentElement, { attributes: true, attributeFilter: ["data-tool"] });
  const outlet = document.querySelector("[data-outlet]");
  const ready = new MutationObserver(wake);
  if (outlet) ready.observe(outlet, { attributes: true, attributeFilter: ["aria-busy"] });
  const events: readonly [EventTarget, string, () => void][] = [
    [window, "pointerdown", onInput], [window, "keydown", onInput], [document, "visibilitychange", onVisibility],
    [document, IDLE_EVENT, wake], [document, SETTLED_EVENT, wake], [document, HELD_EVENT, later], [document, "close", later],
    [document, "focusout", later],
  ];
  for (const [target, name, listener] of events) target.addEventListener(name, listener, true);
  rearm();
  return () => {
    isWatching = false;
    for (const timer of quiet) clearTimeout(timer);
    screen.disconnect();
    ready.disconnect();
    for (const [target, name, listener] of events) target.removeEventListener(name, listener, true);
  };
}
