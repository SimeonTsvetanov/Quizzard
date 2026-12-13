// Puts a waiting new version in by itself at a safe moment (DECISIONS 2026-12-13; the rule: update-moment.ts), else
// leaves the Reload note. The page is read and watched here; `applyWhenSafe` gets its browser parts injected for tests.
import { app } from "./config.ts";
import { lastInputAt } from "./input-track.ts";
import { IDLE_EVENT, isBusy } from "./state.ts";
import { topMiniAppModal } from "./ui/toast-island.ts";
import { HOME_QUIET_MS, decideUpdateMoment, type UpdateMomentState } from "./update-moment.ts";

const AUTO_APPLY_KEY = `${app.id}:v1:auto-update-at`;

/** A field that takes typing has focus. */
function isFieldFocused(): boolean {
  const active = document.activeElement;
  return active instanceof HTMLElement && (active.isContentEditable || active.matches("input, textarea, select"));
}

/** Reads this tab's last automatic update; storage that cannot be read counts as "just now": no guard, no automatic update. */
function readLastAutoApply(now: number): number | null {
  try {
    const value = Number(sessionStorage.getItem(AUTO_APPLY_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return now; // because without the loop guard an update could reload the page again and again
  }
}

/** Reads the page into the rule's state. */
export function readUpdateMoment(): UpdateMomentState {
  const now = Date.now();
  return {
    isBusy: isBusy(),
    isImmersive: document.querySelector("[data-outlet] [data-immersive]") !== null,
    isScreenReady: document.querySelector('[data-outlet][aria-busy="true"]') === null,
    isHome: !document.documentElement.hasAttribute("data-tool"),
    isAnythingOpen: document.querySelector("dialog[open]") !== null || topMiniAppModal() !== null || isFieldFocused(),
    isHidden: document.visibilityState === "hidden",
    lastInputAt: lastInputAt(),
    lastAutoApplyAt: readLastAutoApply(now),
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

/** Records an automatic update in this tab; false when it cannot be recorded (then none is made: no loop guard). */
function markAutoApply(): boolean {
  try {
    sessionStorage.setItem(AUTO_APPLY_KEY, String(Date.now()));
    return true;
  } catch {
    return false; // because without the guard a reload could loop forever: the Reload note stays instead
  }
}

/** The browser parts of {@link applyWhenSafe}. */
export interface MomentParts {
  readonly read: () => UpdateMomentState;
  readonly watch: (check: () => void) => () => void;
  readonly mark: () => boolean;
}

/**
 * Puts the new version in (`apply`) at the first safe moment; until then, and when the loop guard refuses, `offer` shows
 * the Reload note (once).
 * @returns the function that stops waiting (a newer version or another path took over)
 */
export function applyWhenSafe(apply: () => void, offer: () => void, parts: MomentParts = { read: readUpdateMoment, watch: watchPage, mark: markAutoApply }): () => void {
  let isOver = false;
  let hasOffered = false;
  let stop: () => void = () => undefined;
  const finish = (): void => {
    isOver = true;
    stop();
  };
  const check = (): void => {
    if (isOver) return;
    const moment = decideUpdateMoment(parts.read());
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
  stop = parts.watch(check);
  check();
  return finish;
}
