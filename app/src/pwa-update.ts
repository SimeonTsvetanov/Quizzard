// How a waiting new version reaches the page (DECISIONS 2026-12-13): by itself at a safe moment (pwa-moment.ts), with
// the pinned "New version available — Reload" note until then; at once when "Check for updates" found it. Loaded by
// pwa.ts only when a new version waits or the check is tapped: Home's first load never needs it, and the worker that
// still controls the page has it in its precache.
import { app } from "./config.ts";
import { getLanguage, t } from "./i18n/index.ts";
import { IDLE_EVENT, isBusy } from "./state.ts";
import { clearPinned, showToast } from "./ui/toast.ts";
import { type ApplyScope, applyWhenSafe } from "./pwa-moment.ts";
import { type ManualRegistration, type ManualResult, type ManualStage, isManualCheckRunning, runManualCheck } from "./pwa-manual.ts";
import { updateTexts } from "./pwa-update-texts.ts";

/** A new version this tab waits to take (the Reload note is pinned or due): how to take it, and how to stop waiting. */
interface PendingUpdate {
  readonly apply: () => void;
  readonly stop: () => void;
}

let pending: PendingUpdate | null = null;
/**
 * The waiting worker "Check for updates" found and applied: workbox-window reports it as waiting about 200 ms after it
 * installed, when the check is over, and that late report must not start the safe-moment path for it a second time.
 */
let handledByCheck: object | null = null;

/** The pinned "New version available — Reload" note. */
function showReloadNote(reload: () => void): void {
  showToast({ message: t("shell.update.available"), action: { label: t("shell.update.reload"), run: reload }, pinned: true, background: true });
}

/**
 * Shows the pinned Reload note once nothing is busy (a shell task or a mini-app's `setBusy(true)`, state.ts); pinned so a
 * later "Copied" or "Undo" toast does not make the offer disappear, and in the background so it never takes the place of
 * a visible Undo.
 */
function offerReload(reload: () => void): void {
  const offer = (): void => { showReloadNote(reload); };
  if (isBusy()) document.addEventListener(IDLE_EVENT, offer, { once: true });
  else offer();
}

/** Stops waiting for the pending new version (a newer one or the check took over). */
function stopPending(): void {
  pending?.stop();
  pending = null;
}

/**
 * Puts a new version in at the first safe moment, showing the Reload note until then; a newer call replaces the older one.
 * @param apply - how this tab takes the new version: skip waiting and reload, or (another tab activated it) reload
 * @param scope - "all-tabs" when `apply` skips waiting (only when no other tab is open), "this-tab" for a plain reload
 */
export function applyAtSafeMoment(apply: () => void, scope: ApplyScope): void {
  stopPending();
  pending = { apply, stop: applyWhenSafe(apply, () => { offerReload(apply); }, scope) };
}

/**
 * A new version of this tab's worker waits (`onNeedRefresh`): at a safe moment it goes in. While "Check for updates"
 * waits for this very version, or has already applied it, the check takes care of it, with its own notes.
 * @param waiting - the registration's waiting worker, if known
 */
export function onNewVersion(apply: () => void, waiting: object | null): void {
  if (isManualCheckRunning() || (waiting !== null && waiting === handledByCheck)) return;
  applyAtSafeMoment(apply, "all-tabs");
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

/** Puts the new version in now, as the person asked for it. */
function applyNow(apply: () => void): void {
  stopPending();
  showToast({ message: t("shell.update.applying") });
  apply();
}

/** Says what the check found; a new version goes in at once, unless a task is running (then the Reload note waits). */
function showCheckResult(result: ManualResult, apply: () => void): void {
  switch (result) {
    case "found":
      if (isBusy()) applyAtSafeMoment(apply, "all-tabs");
      else applyNow(apply);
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
    case "stalled":
      showToast({ message: updateTexts[getLanguage()].slowDownload });
      return;
    default:
      return;
  }
}

/**
 * A new version already waits for this tab (its Reload note is pinned or due — also when another tab put it in): the tap
 * takes it now, or, while a task runs, shows the Reload note again. No check: its "latest" would drop that note.
 */
function takePending({ apply }: PendingUpdate): void {
  if (isBusy()) showReloadNote(apply);
  else applyNow(apply);
}

/**
 * Menu → Check for updates (Moni 2026-11-24; one tap since 2026-12-13): asks the server now, shows a pinned note while it
 * checks and while the new version downloads, then applies it or says what it found. A tap while a check runs starts
 * nothing new: it shows the running check's note again. A tap while a new version already waits takes that one.
 * @param parts - the registered worker, or null where there is none (no service worker in this browser)
 */
export async function checkNow(parts: ManualCheckParts | null): Promise<void> {
  if (pending !== null && !isManualCheckRunning()) {
    takePending(pending);
    return;
  }
  if (parts === null) {
    showToast({ message: t("shell.update.unavailable") });
    return;
  }
  const { swUrl, registration, apply } = parts;
  const result = await runManualCheck({ swUrl, registration, isOnline: () => navigator.onLine, fetchScript: (url, init) => fetch(url, init) }, showCheckStage);
  if (result === "running") return;
  if (result === "found") handledByCheck = registration.waiting;
  clearPinned(); // the progress note
  showCheckResult(result, apply);
}
