// Saves a file the app made to the device: a link with `download` to a Blob address, clicked once. The host's automatic
// updates wait while the address lives (code review 2026-12-15): a reload's unload would revoke it under a download that
// has not started yet (an iPhone's download prompt, a slow save dialog).
import type { HoldUpdates } from "./update-hold.ts";

/** How long the Blob's address is kept after the click (the browser has started the download by then). */
const RELEASE_AFTER_MS = 60_000;

/**
 * Offers a file for download; updates are held until its address is let go.
 * @param blob - the file's content
 * @param name - the file's name
 * @param hold - the host's update hold (update-hold.ts `updateHold`)
 */
export function downloadBlob(blob: Blob, name: string, hold: HoldUpdates): void {
  const release = hold();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
    release();
  }, RELEASE_AFTER_MS);
}
