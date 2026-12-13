// "Check for updates" in the menu (Moni 2026-11-24): asks the server now instead of waiting for the
// hourly check, and says what it found. The browser parts are passed in, so the steps are testable.
import { type UpdatableRegistration, type UpdateCheckOptions, checkForUpdate } from "./pwa-check.ts";

/** The part of a ServiceWorkerRegistration a manual check reads. */
export interface ManualRegistration extends UpdatableRegistration {
  readonly waiting: ServiceWorker | null;
}

/**
 * What a manual check found: a new version ready to take over, none, no answer from the server, a new version whose
 * install failed (the worker became redundant: a file of it did not download), or one whose download stalled (still
 * installing after {@link DOWNLOAD_STALL_MS}).
 */
export type ManualResult = "found" | "latest" | "offline" | "failed" | "stalled";

/**
 * How long "Check for updates" waits for a download (2 min): a fresh full download measured ~16 s; past this the browser
 * may take minutes before it gives the install up, and the pinned "Downloading…" note would stay all that time.
 */
export const DOWNLOAD_STALL_MS = 2 * 60_000;

/** The stage of a running manual check, for its note: asking the server, or downloading the new version. */
export type ManualStage = "checking" | "downloading";

/** A worker that is being installed: its state and the event that tells of a change. */
export type InstallingWorker = Pick<ServiceWorker, "state" | "addEventListener">;

/**
 * Waits until a worker that is installing has finished.
 * @param worker - the installing worker
 * @returns true when it is installed (waiting or already active), false when the install failed
 */
export function whenInstalled(worker: InstallingWorker): Promise<boolean> {
  const isDone = (): boolean | null => {
    if (worker.state === "redundant") return false;
    return worker.state === "installing" ? null : true;
  };
  return new Promise((resolve) => {
    const now = isDone();
    if (now !== null) {
      resolve(now);
      return;
    }
    worker.addEventListener("statechange", () => {
      const done = isDone();
      if (done !== null) resolve(done);
    });
  });
}

/** Whether a new version waits to take over; read afresh each time, as the browser fills it in. */
const hasWaiting = (registration: ManualRegistration): boolean => registration.waiting !== null;

/** Options of {@link findUpdate}. */
export interface FindUpdateOptions extends UpdateCheckOptions {
  readonly registration: ManualRegistration;
  /** Called when a new version is found downloading (its worker installs): the check now waits for it. */
  readonly onDownloading?: () => void;
  /** How long the check waits for a download; default {@link DOWNLOAD_STALL_MS}. */
  readonly stallAfterMs?: number;
}

/** Resolves with the install's outcome, or "stalled" when it has not finished within `ms`. */
function installedWithin(worker: InstallingWorker, ms: number): Promise<boolean | "stalled"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stalled = new Promise<"stalled">((resolve) => { timer = setTimeout(() => { resolve("stalled"); }, ms); });
  return Promise.race([whenInstalled(worker), stalled]).finally(() => { clearTimeout(timer); });
}

/**
 * What the registration holds now: a waiting new version, one that finished installing, failed to or stalled, or none.
 * An installing worker is waited for (the download of the new version: a precache of over a megabyte takes seconds), at
 * most `stallAfterMs`.
 */
async function settleNewVersion({ registration, onDownloading, stallAfterMs = DOWNLOAD_STALL_MS }: FindUpdateOptions): Promise<"found" | "failed" | "stalled" | "none"> {
  if (hasWaiting(registration)) return "found";
  if (!registration.installing) return "none";
  onDownloading?.();
  const isInstalled = await installedWithin(registration.installing, stallAfterMs);
  if (isInstalled === "stalled") return "stalled";
  if (!isInstalled) return "failed";
  return hasWaiting(registration) ? "found" : "none";
}

/**
 * Looks for a new version now and waits for its download.
 * @param options - the worker's address, its registration, the browser's network parts and the progress callback
 * @returns `"found"` when a new version waits to take over, `"latest"` when the server has none, `"offline"` when the
 *   device is offline or the server did not answer, `"failed"` when the new version did not install, `"stalled"` when
 *   its download has not finished in time (the background path takes it when it does)
 */
export async function findUpdate(options: FindUpdateOptions): Promise<ManualResult> {
  const before = await settleNewVersion(options);
  if (before !== "none") return before;
  if (!options.isOnline()) return "offline";
  const hasChecked = await checkForUpdate(options);
  if (!hasChecked) return "offline";
  const after = await settleNewVersion(options);
  return after === "none" ? "latest" : after;
}

let runningStage: ManualStage | null = null;

/**
 * "Check for updates": runs one check at a time and tells its stage as it goes.
 * @param options - as {@link findUpdate}, without the progress callback
 * @param showStage - shows the note of a stage; called again with the current stage when a check is asked for while one runs
 * @returns the result, or `"running"` when a check was already running (nothing new is started)
 */
export async function runManualCheck(options: Omit<FindUpdateOptions, "onDownloading">, showStage: (stage: ManualStage) => void): Promise<ManualResult | "running"> {
  if (runningStage !== null) {
    showStage(runningStage);
    return "running";
  }
  runningStage = "checking";
  showStage("checking");
  try {
    return await findUpdate({ ...options, onDownloading: () => { runningStage = "downloading"; showStage("downloading"); } });
  } finally {
    runningStage = null;
  }
}

/** Whether "Check for updates" is running now (the background update path then leaves the new version to it). */
export const isManualCheckRunning = (): boolean => runningStage !== null;
