// How a waiting new version reaches the page (DECISIONS 2026-12-13): by itself at a safe moment (pwa-moment.ts), with
// the pinned "New version available — Reload" note until then; at once when "Check for updates" found it. Loaded by
// pwa.ts only when a new version waits or the check is tapped: Home's first load never needs it, and the worker that
// still controls the page has it in its precache.
import { app } from "./config.ts";
import { t } from "./i18n/index.ts";
import { IDLE_EVENT, isBusy } from "./state.ts";
import { clearPinned, showToast } from "./ui/toast.ts";
import { applyWhenSafe } from "./pwa-moment.ts";
import { type ManualRegistration, type ManualResult, type ManualStage, isManualCheckRunning, runManualCheck } from "./pwa-manual.ts";

let stopWaiting: (() => void) | null = null;

/**
 * Shows the pinned "New version available — Reload" toast once nothing is busy (a shell task or a
 * mini-app's `setBusy(true)`, state.ts); pinned so a later "Copied" or "Undo" toast does not make
 * the offer disappear, and in the background so it never takes the place of a visible Undo.
 */
function offerReload(reload: () => void): void {
  const offer = (): void => {
    showToast({ message: t("shell.update.available"), action: { label: t("shell.update.reload"), run: reload }, pinned: true, background: true });
  };
  if (isBusy()) document.addEventListener(IDLE_EVENT, offer, { once: true });
  else offer();
}

/**
 * Puts a new version in at the first safe moment, showing the Reload note until then; a newer call replaces the older one.
 * @param apply - how this tab takes the new version: skip waiting and reload, or (another tab activated it) reload
 */
export function applyAtSafeMoment(apply: () => void): void {
  stopWaiting?.();
  stopWaiting = applyWhenSafe(apply, () => { offerReload(apply); });
}

/**
 * A new version of this tab's worker waits (`onNeedRefresh`): at a safe moment it goes in. While "Check for updates"
 * waits for this very version, the check applies it, with its own notes.
 */
export function onNewVersion(apply: () => void): void {
  if (!isManualCheckRunning()) applyAtSafeMoment(apply);
}

/** What "Check for updates" needs once the worker is registered (pwa.ts). */
export interface ManualCheckParts {
  readonly swUrl: string;
  readonly registration: ManualRegistration;
  /** Skips waiting and reloads into the new version. */
  readonly apply: () => void;
}

/** The note of a running check: pinned, so it stays until the check is over. */
function showCheckStage(stage: ManualStage): void {
  showToast({ message: t(stage === "checking" ? "shell.update.checking" : "shell.update.downloading"), pinned: true });
}

/** Says what the check found; a new version goes in at once, unless a task is running (then the Reload note waits). */
function showCheckResult(result: ManualResult, apply: () => void): void {
  switch (result) {
    case "found":
      if (isBusy()) {
        applyAtSafeMoment(apply);
        return;
      }
      stopWaiting?.();
      stopWaiting = null;
      showToast({ message: t("shell.update.applying") });
      apply();
      return;
    case "latest":
      showToast({ message: t("shell.update.latest", { version: app.version }) });
      return;
    case "offline":
      showToast({ message: t("shell.update.offline"), tone: "error" });
      return;
    case "failed":
      showToast({ message: t("shell.update.failed"), tone: "error" });
      return;
    default:
      return;
  }
}

/**
 * Menu → Check for updates (Moni 2026-11-24; one tap since 2026-12-13): asks the server now, shows a pinned note while it
 * checks and while the new version downloads, then applies it or says what it found. A tap while a check runs starts
 * nothing new: it shows the running check's note again.
 * @param parts - the registered worker, or null where there is none (no service worker in this browser)
 */
export async function checkNow(parts: ManualCheckParts | null): Promise<void> {
  if (parts === null) {
    showToast({ message: t("shell.update.unavailable") });
    return;
  }
  const { swUrl, registration, apply } = parts;
  const result = await runManualCheck({ swUrl, registration, isOnline: () => navigator.onLine, fetchScript: (url, init) => fetch(url, init) }, showCheckStage);
  if (result === "running") return;
  clearPinned(); // the progress note
  showCheckResult(result, apply);
}
