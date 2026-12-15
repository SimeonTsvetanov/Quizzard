// Tells the update code as soon as a check — at the start, on return to the foreground, hourly or "Check for updates" —
// finds a new version downloading (DECISIONS 2026-12-15): its note says so before the version is ready. In Home's first
// load with pwa.ts; the note's words and rules are in the lazy update chunk (pwa-update.ts `onDownloading`).

/** The part of a ServiceWorkerRegistration the watch reads: the worker that installs, and the event of a new one. */
export interface DownloadRegistration<Worker extends object> {
  readonly installing: Worker | null;
  addEventListener(type: "updatefound", listener: () => void): void;
}

/** What {@link watchDownloads} needs besides the registration. */
export interface DownloadWatch<Worker extends object> {
  /** True while a worker controls this page: without one the download is the first install, which says nothing. */
  readonly isControlled: () => boolean;
  /** Called once per new worker found installing. */
  readonly onDownload: (worker: Worker) => void;
}

/**
 * Calls `onDownload` once for each new worker found installing under a controlled page: one that installs already when
 * the watch starts (the start's own check may have found it first), and each later `updatefound`.
 * @param registration - the app's registration
 * @param watch - whether the page is controlled, and what to do with a download
 */
export function watchDownloads<Worker extends object>(registration: DownloadRegistration<Worker>, { isControlled, onDownload }: DownloadWatch<Worker>): void {
  let told: Worker | null = null;
  const look = (): void => {
    const worker = registration.installing;
    if (worker === null || worker === told || !isControlled()) return;
    told = worker;
    onDownload(worker);
  };
  registration.addEventListener("updatefound", look);
  look();
}
