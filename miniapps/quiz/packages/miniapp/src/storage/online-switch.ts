// The beta switch of "Play online" on this device (online PLAN fence 2, SPEC B1): off for everyone, turned on or off by
// opening the quiz tool with `?online=on` / `?online=off` (play/online-offer.ts reads the address). One boolean in the
// mini-app's own storage area, through the host's preferences, so Settings → Your data counts and clears it.
import type { MiniAppContext } from "../contract.ts";

/** The host's preferences of this area. */
type Prefs = MiniAppContext["storage"]["prefs"];

/** Key of the switch inside the mini-app's storage area (`quizzard-quiz:v1:play.online`): `true` = on. */
export const ONLINE_SWITCH_KEY = "play.online";

/**
 * Whether "Play online" is offered on this device: only when the switch holds `true`.
 * @param prefs - the area's preferences
 */
export function readOnlineSwitch(prefs: Prefs): boolean {
  return prefs.get<unknown>(ONLINE_SWITCH_KEY, false) === true;
}

/**
 * Turns the switch on or off on this device; off takes the key away, so a device that never had it on and one turned
 * off store the same: nothing.
 * @param prefs - the area's preferences
 * @param isOn - on or off
 */
export function writeOnlineSwitch(prefs: Prefs, isOn: boolean): void {
  if (isOn) prefs.set(ONLINE_SWITCH_KEY, true);
  else prefs.remove(ONLINE_SWITCH_KEY);
}
