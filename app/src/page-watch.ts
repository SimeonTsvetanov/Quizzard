// The page as the update rule sees it (pwa-moment.ts, DECISIONS 2026-12-13, 2026-12-14, 2026-12-15): read into the rule's state,
// and watched for every change that can make a moment safe. In the lazy update chunk with pwa-moment.ts.
import { lastInputAt } from "./input-track.ts";
import { readPageSafety } from "./page-state.ts";
import { IDLE_EVENT, SETTLED_EVENT } from "./state.ts";
import { readLastAutoUpdate } from "./storage/update-guard.ts";
import { HOME_QUIET_MS, TOOL_QUIET_MS, type UpdateMomentState } from "./update-moment.ts";

/** The page's part of the rule's state: the other tabs, the move and the start are known apart. */
export type PageMomentState = Omit<UpdateMomentState, "isOnlyTab" | "isMove" | "isWaitingFromStart">;

/** Reads the page into the rule's state. */
export function readUpdateMoment(): PageMomentState {
  const now = Date.now();
  return {
    ...readPageSafety(),
    isHome: !document.documentElement.hasAttribute("data-tool"),
    isHidden: document.visibilityState === "hidden",
    startedAt: Math.round(performance.timeOrigin),
    lastInputAt: lastInputAt(),
    lastAutoApplyAt: readLastAutoUpdate(now),
    now,
  };
}

/** The quiet times after the last input that may make a moment safe: Home's and a tool's (the screen may change meanwhile). */
const QUIET_TIMES: readonly number[] = [HOME_QUIET_MS, TOOL_QUIET_MS];

/**
 * Calls `check` on every change that can make a moment safe: input (and the quiet times after it), a hidden or visible
 * page, the end of a busy task or of an update hold, an Undo toast that goes, a screen change, a dialog that closes, a
 * field that loses focus.
 * @returns the function that stops watching
 */
export function watchPage(check: () => void): () => void {
  let quiet: ReturnType<typeof setTimeout>[] = [];
  const later = (): void => { setTimeout(check); }; // after the event's own handlers (a dialog's close, focus moving on)
  const quietAfter = (inputAt: number): void => {
    for (const timer of quiet) clearTimeout(timer);
    quiet = QUIET_TIMES.map((ms) => setTimeout(check, Math.max(0, inputAt + ms - Date.now())));
  };
  const onInput = (): void => { quietAfter(Date.now()); };
  const screen = new MutationObserver(later);
  screen.observe(document.documentElement, { attributes: true, attributeFilter: ["data-tool"] });
  const outlet = document.querySelector("[data-outlet]");
  if (outlet) screen.observe(outlet, { attributes: true, attributeFilter: ["aria-busy"] });
  const events: readonly [EventTarget, string, () => void][] = [
    [window, "pointerdown", onInput], [window, "keydown", onInput], [document, "visibilitychange", check],
    [document, IDLE_EVENT, later], [document, SETTLED_EVENT, later], [document, "close", later], [document, "focusout", later],
  ];
  for (const [target, name, listener] of events) target.addEventListener(name, listener, true);
  const touchedAt = lastInputAt();
  if (touchedAt !== null) quietAfter(touchedAt);
  return () => {
    for (const timer of quiet) clearTimeout(timer);
    screen.disconnect();
    for (const [target, name, listener] of events) target.removeEventListener(name, listener, true);
  };
}
