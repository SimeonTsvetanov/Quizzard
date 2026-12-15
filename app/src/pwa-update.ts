// How a waiting new version reaches the page (DECISIONS 2026-12-13, 2026-12-14, 2026-12-15): a small note as soon as its
// download starts, then by itself at the first natural break (pwa-moment.ts), with a pinned note until then that says so
// — or, where it cannot go in by itself, asks for the tap and says why; at once when "Check for updates" found it. Loaded
// by pwa.ts only when a new version downloads or waits or the check is tapped: Home's first load never needs it, and the
// worker that still controls the page has it in its precache.
import { app } from "./config.ts";
import { getLanguage, t } from "./i18n/index.ts";
import { IDLE_EVENT, areUpdatesHeld, isBusy } from "./state.ts";
import { clearPinned, showToast } from "./ui/toast.ts";
import { isImmersive } from "./page-state.ts";
import { type ApplyCause, type ApplyScope, applyWhenSafe } from "./pwa-moment.ts";
import type { UpdateNote } from "./update-note.ts";
import { type ManualRegistration, type ManualResult, type ManualStage, isManualCheckRunning, runManualCheck } from "./pwa-manual.ts";
import { updateTexts } from "./pwa-update-texts.ts";
import { type TabPresence, askOtherTabs } from "./tab-presence.ts";

/** How this tab takes a new version (pwa.ts). */
export interface VersionTake {
  /** Skips waiting and reloads into it, or (another tab activated it) reloads. */
  readonly apply: () => void;
  /** Gives up what `apply` asked for when it has not reloaded the page (a taken move that fell back to this page). */
  readonly abandon: () => void;
}

/** A new version this tab waits to take (its note is pinned or due): how to take it, what the note says, how to stop. */
interface PendingUpdate {
  readonly apply: () => void;
  stop: () => void;
  note: UpdateNote;
  /** Takes back a note that waits for the end of a busy task; null when none waits. */
  cancelOffer: (() => void) | null;
}

let pending: PendingUpdate | null = null;
/**
 * The waiting worker "Check for updates" found and applied: workbox-window reports it as waiting about 200 ms after it
 * installed, when the check is over, and that late report must not start the safe-moment path for it a second time.
 */
let handledByCheck: object | null = null;

/** The pinned note of a waiting version, with its "Update now" button. */
function showUpdateNote(note: UpdateNote, take: () => void): void {
  const words = updateTexts[getLanguage()];
  showToast({ message: words.notes[note], action: { label: words.updateNow, run: take }, pinned: true, background: true });
}

/**
 * Shows the note once nothing is busy (a shell task or a mini-app's `setBusy(true)`, state.ts); pinned so a later
 * "Copied" or "Undo" toast does not make the offer disappear, and in the background so it never takes the place of a
 * visible Undo.
 * @returns the function that takes back a note still waiting for the busy task to end (a newer note or the end of the
 *   wait replaces it), or null when it was shown at once
 */
function offerNote(note: UpdateNote, take: () => void): (() => void) | null {
  const offer = (): void => { showUpdateNote(note, take); };
  if (!isBusy()) {
    offer();
    return null;
  }
  document.addEventListener(IDLE_EVENT, offer, { once: true });
  return () => { document.removeEventListener(IDLE_EVENT, offer); };
}

/** Stops waiting for the pending new version (a newer one or the check took over), with a note still due. */
function stopPending(): void {
  pending?.stop();
  pending?.cancelOffer?.();
  pending = null;
}

/** Puts the new version in by itself; a move between screens says so, as its target is a moment late. */
function applyBy(apply: () => void, cause: ApplyCause): void {
  if (cause === "move") showToast({ message: t("shell.update.applying") });
  apply();
}

/** What {@link waitForBreak} waits to put in. */
interface WaitingVersion extends VersionTake {
  /** "all-tabs" when `apply` skips waiting (only when no other tab could be hurt), "this-tab" for a plain reload. */
  readonly scope: ApplyScope;
  /** The version already waited when the page loaded (downloaded in an earlier visit). */
  readonly isWaitingFromStart: boolean;
}

/** Puts a new version in at the first natural break, showing the note until then; a newer call replaces the older one. */
function waitForBreak({ apply, abandon, scope, isWaitingFromStart }: WaitingVersion): void {
  stopPending();
  const update: PendingUpdate = { apply, stop: () => undefined, note: "soon", cancelOffer: null };
  pending = update;
  const offer = (note: UpdateNote): void => {
    update.note = note;
    update.cancelOffer?.();
    update.cancelOffer = offerNote(note, apply);
  };
  update.stop = applyWhenSafe({ apply: (cause) => { applyBy(apply, cause); }, offer, scope, isWaitingFromStart, abandon });
}

/**
 * Puts a new version in at the first natural break, showing the note until then; a newer call replaces the older one.
 * @param take - how this tab takes the new version: skip waiting and reload, or (another tab activated it) reload
 * @param scope - "all-tabs" when `apply` skips waiting (only when no other tab could be hurt), "this-tab" for a plain reload
 */
export function applyAtSafeMoment(take: VersionTake, scope: ApplyScope): void {
  waitForBreak({ ...take, scope, isWaitingFromStart: false });
}

/** A new version of this tab's worker that waits (pwa.ts `onNeedRefresh`); `apply` skips waiting and reloads into it. */
export interface NewVersion extends VersionTake {
  /** The registration's waiting worker, if known. */
  readonly waiting: object | null;
  /** It already waited when the page loaded (downloaded in an earlier visit). */
  readonly isWaitingFromStart: boolean;
}

/**
 * A new version of this tab's worker waits: at the first natural break it goes in. While "Check for updates" waits for
 * this very version, or has already applied it, the check takes care of it, with its own notes.
 */
export function onNewVersion({ apply, abandon, waiting, isWaitingFromStart }: NewVersion): void {
  if (isManualCheckRunning() || (waiting !== null && waiting === handledByCheck)) return;
  waitForBreak({ apply, abandon, scope: "all-tabs", isWaitingFromStart });
}

/**
 * A check found a new version downloading (pwa.ts, only under a worker that controls the page — never the first install):
 * one small note says so, so the person knows without opening the menu (DECISIONS 2026-12-15). Never in a played quiz or
 * while busy, never once the download is over (the next note comes then), and not while "Check for updates" runs: its
 * own note says the same. "It installs by itself" only when this is the app's only tab: with another one open (or tabs
 * that cannot be asked) the version will need the tap. A background note over tools too: it never replaces an Undo.
 * @param worker - the new worker that installs
 * @param askTabs - asks the app's other tabs whether one is open (tab-presence.ts)
 * @returns settles once the note is shown or left out
 */
export async function onDownloading(worker: Pick<ServiceWorker, "state">, askTabs: () => Promise<TabPresence> = () => askOtherTabs()): Promise<void> {
  // A note that waited (behind an Undo, for the tabs' answer, for the fonts) is dropped once it would mislead or be in
  // the way: the download is over (the version's own note says the rest), a game started, a task runs.
  const isCurrent = (): boolean => worker.state === "installing" && !isBusy() && !isImmersive();
  if (!isCurrent() || isManualCheckRunning()) return;
  const words = updateTexts[getLanguage()];
  const presence = await askTabs();
  if (!isCurrent() || isManualCheckRunning()) return;
  showToast({ message: presence === "alone" ? words.downloading : words.downloadingTap, background: true, overTools: true, isCurrent });
}

/** What "Check for updates" needs once the worker is registered (pwa.ts); `apply` skips waiting and reloads. */
export interface ManualCheckParts extends VersionTake {
  readonly swUrl: string;
  readonly registration: ManualRegistration;
}

/** The note of a running check: pinned, so it stays until the check is over. */
function showCheckStage(stage: ManualStage): void {
  showToast({ message: t(stage === "checking" ? "shell.update.checking" : "shell.update.downloading"), pinned: true });
}

/** A task runs that a reload would cut short: busy (state.ts), or a short task holds updates off (an export, a picker). */
const isTaskRunning = (): boolean => isBusy() || areUpdatesHeld();

/** Puts the new version in now, as the person asked for it. */
function applyNow(apply: () => void): void {
  stopPending();
  showToast({ message: t("shell.update.applying") });
  apply();
}

/** Says what the check found; a new version goes in at once, unless a task is running (then the note and the next break). */
function showCheckResult(result: ManualResult, take: VersionTake): void {
  switch (result) {
    case "found":
      if (isTaskRunning()) applyAtSafeMoment(take, "all-tabs");
      else applyNow(take.apply);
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
 * A new version already waits for this tab (its note is pinned or due — also when another tab put it in): the tap takes
 * it now, or, while a task runs, shows the note again. No check: its "latest" would drop that note.
 */
function takePending({ apply, note }: PendingUpdate): void {
  if (isTaskRunning()) showUpdateNote(note, apply);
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
  const { swUrl, registration } = parts;
  const result = await runManualCheck({ swUrl, registration, isOnline: () => navigator.onLine, fetchScript: (url, init) => fetch(url, init) }, showCheckStage);
  if (result === "running") return;
  if (result === "found") handledByCheck = registration.waiting;
  clearPinned(); // the progress note
  showCheckResult(result, parts);
}
