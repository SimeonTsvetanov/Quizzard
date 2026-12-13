// Puts a waiting new version in by itself at a safe moment (DECISIONS 2026-12-13; the rule: update-moment.ts), else
// leaves the Reload note. The page is read and watched here; `applyWhenSafe` gets its browser parts injected for tests.
import { lastInputAt } from "./input-track.ts";
import { IDLE_EVENT, isBusy } from "./state.ts";
import { markAutoUpdate, readLastAutoUpdate } from "./storage/update-guard.ts";
import { isOnlyTab } from "./tab-presence.ts";
import { topMiniAppModal } from "./ui/toast-island.ts";
import { HOME_QUIET_MS, decideUpdateMoment, type UpdateMomentState } from "./update-moment.ts";

/** The page's part of the rule's state: whether other tabs are open is asked apart (it takes a moment). */
export type PageMomentState = Omit<UpdateMomentState, "isOnlyTab">;

/** A field that takes typing has focus. */
function isFieldFocused(): boolean {
  const active = document.activeElement;
  return active instanceof HTMLElement && (active.isContentEditable || active.matches("input, textarea, select"));
}

/** Reads the page into the rule's state. */
export function readUpdateMoment(): PageMomentState {
  const now = Date.now();
  return {
    isBusy: isBusy(),
    isImmersive: document.querySelector("[data-outlet] [data-immersive]") !== null,
    isScreenReady: document.querySelector('[data-outlet][aria-busy="true"]') === null,
    isHome: !document.documentElement.hasAttribute("data-tool"),
    isAnythingOpen: document.querySelector("dialog[open]") !== null || topMiniAppModal() !== null || isFieldFocused(),
    isHidden: document.visibilityState === "hidden",
    lastInputAt: lastInputAt(),
    lastAutoApplyAt: readLastAutoUpdate(now),
    now,
  };
}

/**
 * Calls `check` on every change that can make a moment safe: input (and the quiet time after it), a hidden or visible
 * page, the end of a busy task, a screen change, a dialog that closes, a field that loses focus.
 * @returns the function that stops watching
 */
export function watchPage(check: () => void): () => void {
  let quiet: ReturnType<typeof setTimeout> | undefined;
  const later = (): void => { setTimeout(check); }; // after the event's own handlers (a dialog's close, focus moving on)
  const onInput = (): void => {
    clearTimeout(quiet);
    quiet = setTimeout(check, HOME_QUIET_MS);
  };
  const screen = new MutationObserver(later);
  screen.observe(document.documentElement, { attributes: true, attributeFilter: ["data-tool"] });
  const outlet = document.querySelector("[data-outlet]");
  if (outlet) screen.observe(outlet, { attributes: true, attributeFilter: ["aria-busy"] });
  const events: readonly [EventTarget, string, () => void][] = [
    [window, "pointerdown", onInput], [window, "keydown", onInput], [document, "visibilitychange", check],
    [document, IDLE_EVENT, later], [document, "close", later], [document, "focusout", later],
  ];
  for (const [target, name, listener] of events) target.addEventListener(name, listener, true);
  const touchedAt = lastInputAt();
  if (touchedAt !== null) quiet = setTimeout(check, Math.max(0, touchedAt + HOME_QUIET_MS - Date.now()));
  return () => {
    clearTimeout(quiet);
    screen.disconnect();
    for (const [target, name, listener] of events) target.removeEventListener(name, listener, true);
  };
}

/** The browser parts of {@link applyWhenSafe}. */
export interface MomentParts {
  readonly read: () => PageMomentState;
  readonly watch: (check: () => void) => () => void;
  /** Records the automatic update (the loop guard); false when it cannot be recorded. */
  readonly mark: () => boolean;
  /** Asks the app's other tabs; true when none is open. */
  readonly isOnlyTab: () => Promise<boolean>;
}

/** Whose new version an automatic update puts in: the waiting worker for every tab (skip waiting), or this tab only. */
export type ApplyScope = "all-tabs" | "this-tab";

const BROWSER_PARTS: MomentParts = { read: readUpdateMoment, watch: watchPage, mark: markAutoUpdate, isOnlyTab };

/**
 * Puts the new version in (`apply`) at the first safe moment; until then, and when the loop guard refuses, `offer` shows
 * the Reload note (once).
 * @param scope - "all-tabs" (skip waiting) asks the other tabs first and goes in only when none is open; "this-tab" (a
 *   reload under a worker another tab activated) touches no other tab
 * @returns the function that stops waiting (a newer version or another path took over)
 */
export function applyWhenSafe(apply: () => void, offer: () => void, scope: ApplyScope, parts: MomentParts = BROWSER_PARTS): () => void {
  let isOver = false;
  let hasOffered = false;
  let isAsking = false;
  let stop: () => void = () => undefined;
  const finish = (): void => {
    isOver = true;
    stop();
  };
  const settle = (moment: ReturnType<typeof decideUpdateMoment>): void => {
    if (moment === "apply" && parts.mark()) {
      finish();
      apply();
      return;
    }
    if (!hasOffered) {
      hasOffered = true;
      offer();
    }
    if (moment !== "wait") finish();
  };
  const decide = (isOnly: boolean): ReturnType<typeof decideUpdateMoment> => decideUpdateMoment({ ...parts.read(), isOnlyTab: isOnly });
  const check = (): void => {
    if (isOver || isAsking) return;
    const moment = decide(true);
    if (moment !== "apply" || scope === "this-tab") {
      settle(moment);
      return;
    }
    // Safe in this tab: ask the others, then look again (the page may have changed while they answered).
    isAsking = true;
    void parts.isOnlyTab().then((isOnly) => {
      isAsking = false;
      if (!isOver) settle(decide(isOnly));
    });
  };
  stop = parts.watch(check);
  check();
  return finish;
}
