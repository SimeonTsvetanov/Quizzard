// Who keeps the app busy: the shell's own long task (ui/progress.ts) and every mounted mini-app
// that called `context.shell.setBusy(true)`. pwa.ts offers no update while anyone is busy.
// Who holds updates off without being busy (`context.shell.holdUpdates()`): a short task (an export, a file being read),
// a file picker, a download, a clip playing, or what a reload would lose (typed text kept only in the page, a note that
// must be read). And whether the page is reloading itself: no step through history may follow (router/steps.ts).

/** One party that can keep the app busy; each mini-app mount gets its own. */
export type BusyOwner = symbol;

/** Fired on `document` when the last busy owner becomes idle. */
export const IDLE_EVENT = "task:idle";

/** Result of {@link nextBusyOwners}. */
export interface BusyChange {
  readonly owners: ReadonlySet<BusyOwner>;
  /** True only when something was busy before and nothing is now. */
  readonly becameIdle: boolean;
}

/**
 * Returns the busy owners after `owner` reports `isBusy`, and whether the app just became idle.
 * @remarks Pure: the same owner reporting twice counts once; an owner that was never busy
 * reporting idle changes nothing (so a mini-app's unmount never fires a second idle).
 */
export function nextBusyOwners(owners: ReadonlySet<BusyOwner>, owner: BusyOwner, isBusy: boolean): BusyChange {
  const next = new Set(owners);
  if (isBusy) next.add(owner);
  else next.delete(owner);
  return { owners: next, becameIdle: owners.size > 0 && next.size === 0 };
}

const SHELL_TASK: BusyOwner = Symbol("shell task");
let busyOwners: ReadonlySet<BusyOwner> = new Set();

/** Returns true while the shell runs a long task or any mounted mini-app is busy. */
export const isBusy = (): boolean => busyOwners.size > 0;

/**
 * Records whether `owner` is busy; dispatches {@link IDLE_EVENT} on `document` when the last
 * busy owner becomes idle.
 */
export function setBusy(owner: BusyOwner, isBusy: boolean): void {
  const change = nextBusyOwners(busyOwners, owner, isBusy);
  busyOwners = change.owners;
  if (change.becameIdle) document.dispatchEvent(new Event(IDLE_EVENT));
}

/** Marks the shell's own long task (progress bar) as running or done. */
export function setTaskRunning(value: boolean): void {
  setBusy(SHELL_TASK, value);
}

/**
 * Fired on `document` when something that held an automatic update off ends while the page may be out of sight: the
 * last update hold is released, or a toast whose Undo could still be pressed goes (pwa-moment.ts looks again).
 */
export const SETTLED_EVENT = "page:settled";

/**
 * Fired on `document` when the first update hold starts: the update note changes its words while a hold keeps the
 * version out (pwa-moment.ts).
 */
export const HELD_EVENT = "page:held";

let updateHolds = 0;

/**
 * Holds every automatic update off until the returned release runs (DECISIONS 2026-12-14, code review): unlike
 * {@link setBusy}, the update note still shows and nothing else changes for the person.
 * @returns the release; safe to call more than once (only the first call counts)
 */
export function holdUpdates(): () => void {
  let isHeld = true;
  updateHolds += 1;
  if (updateHolds === 1) document.dispatchEvent(new Event(HELD_EVENT));
  return () => {
    if (!isHeld) return;
    isHeld = false;
    updateHolds -= 1;
    if (updateHolds === 0) document.dispatchEvent(new Event(SETTLED_EVENT));
  };
}

/** Returns true while any {@link holdUpdates} hold is not released. */
export const areUpdatesHeld = (): boolean => updateHolds > 0;

let reloading = false;

/**
 * Reloads the page and records it: a step back through history taken after it would cancel the reload (Chromium
 * aborts a navigation for a traversal), so router/steps.ts takes none; the new page steps over a left entry itself.
 */
export function reloadPage(): void {
  reloading = true;
  location.reload();
}

/** Returns true once {@link reloadPage} has started the reload. */
export const isReloading = (): boolean => reloading;
