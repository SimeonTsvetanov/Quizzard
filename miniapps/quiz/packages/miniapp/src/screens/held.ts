// What a new drawing of the screen would take from the person: a window of the creator (they live in its element) or a file
// being read, cut or stored.
import type { App } from "../app/state.ts";
import { isWorking } from "../dom/update-hold.ts";

/**
 * Tells whether the screen on show must stay for now.
 * @param app - the mounted creator
 */
export function isHeld(app: App): boolean {
  return isWorking() || app.host.querySelector("dialog[open]") !== null;
}
