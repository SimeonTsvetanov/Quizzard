// Whether the browser's own assistant was let in on this device (agents PLAN AG-04): kept beside the beta switch
// (storage/agent-switch.ts), so a reload hands the tools to the browser again without a tap. "Stop" and "Disconnect"
// forget it, and so does turning the beta switch off. One boolean in the mini-app's own storage area, through the
// host's preferences, so Settings → Your data counts and clears it.
import type { MiniAppContext } from "../contract.ts";
import { AGENT_BROWSER_KEY } from "./agent-switch.ts";

/** The host's preferences of this area. */
type Prefs = MiniAppContext["storage"]["prefs"];

/**
 * Whether the browser's assistant was let in on this device: only when the key holds `true`.
 * @param prefs - the area's preferences
 */
export function readBrowserDoor(prefs: Prefs): boolean {
  return prefs.get<unknown>(AGENT_BROWSER_KEY, false) === true;
}

/**
 * Remembers or forgets that the browser's assistant was let in; forgetting takes the key away.
 * @param prefs - the area's preferences
 * @param isOn - let in or not
 */
export function writeBrowserDoor(prefs: Prefs, isOn: boolean): void {
  if (isOn) prefs.set(AGENT_BROWSER_KEY, true);
  else prefs.remove(AGENT_BROWSER_KEY);
}
