// Fetching a chunk of the phone page again when it failed (a pub's Wi-Fi drops a request): the texts of a language and the
// heroes' figures are tried again after a wait that doubles, for as long as the page still wants them — never a blank
// page or a picker without figures for ever. Used by run.ts (texts) and join.ts (heroes).

/** The first wait before a failed chunk is fetched again, in ms; it doubles with each failure. */
export const LOAD_RETRY_BASE_MS = 1_000;
/** The longest wait between two tries, in ms. */
export const LOAD_RETRY_CAP_MS = 15_000;

/**
 * Returns how long to wait before try number `tries` + 1 of a chunk that failed `tries` times (from 1).
 * @param tries - the failed tries so far
 */
export function loadRetryDelay(tries: number): number {
  return Math.min(LOAD_RETRY_CAP_MS, LOAD_RETRY_BASE_MS * 2 ** Math.min(Math.max(0, tries - 1), 16));
}

/** What a retried load tells its owner. */
export interface RetryHandlers<T> {
  /** Whether the page still wants this load (a newer language asked for, the page stopped): else it ends unseen. */
  readonly isWanted: () => boolean;
  readonly onLoad: (value: T) => void;
}

/**
 * Runs `load` until it succeeds, waiting {@link loadRetryDelay} after each failure; stops as soon as the page no
 * longer wants the value.
 * @param load - fetches the chunk
 * @param handlers - whether it is still wanted, and what to do with it
 */
export function loadWithRetry<T>(load: () => Promise<T>, handlers: RetryHandlers<T>): void {
  const attempt = (failed: number): void => {
    if (!handlers.isWanted()) return;
    load().then((value) => {
      if (handlers.isWanted()) handlers.onLoad(value);
    }, () => {
      // Because a failed chunk is the network's, not the page's: it is tried again while it is wanted.
      setTimeout(() => { attempt(failed + 1); }, loadRetryDelay(failed + 1));
    });
  };
  attempt(0);
}
