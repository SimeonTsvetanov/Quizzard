// The loop guard of automatic updates (pwa-moment.ts, DECISIONS 2026-12-13): when this tab last put a new version in by
// itself. Per tab, so sessionStorage, under the app's own namespace; only this storage module touches it.
import { app } from "../config.ts";

const AUTO_APPLY_KEY = `${app.id}:v1:auto-update-at`;

/**
 * Returns when this tab last updated by itself (ms timestamp), or null when it has not in this session.
 * @param now - the current time: storage that cannot be read counts as an update just now (no guard, no automatic update)
 */
export function readLastAutoUpdate(now: number): number | null {
  try {
    const value = Number(sessionStorage.getItem(AUTO_APPLY_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return now; // because without the loop guard an update could reload the page again and again
  }
}

/**
 * Records an automatic update in this tab now.
 * @returns false when it cannot be recorded: then none may be made (without the guard a reload could loop)
 */
export function markAutoUpdate(): boolean {
  try {
    sessionStorage.setItem(AUTO_APPLY_KEY, String(Date.now()));
    return true;
  } catch {
    return false; // because without the guard a reload could loop forever: the note that asks for the tap stays instead
  }
}
