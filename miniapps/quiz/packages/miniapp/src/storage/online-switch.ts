// The switch of "Play online" on this device (online PLAN ON-10, SPEC B1): on for everyone since 2026-12-16, turned off or
// on again by opening the quiz tool with `?online=off` / `?online=on` (play/online-offer.ts reads the address). One boolean in the
// mini-app's own storage area, through the host's preferences, so Settings → Your data counts and clears it.
import type { MiniAppContext } from "../contract.ts";

/** The host's preferences of this area. */
type Prefs = MiniAppContext["storage"]["prefs"];

/** Key of the switch inside the mini-app's storage area (`quizzard-quiz:v1:play.online`): `false` = off. */
export const ONLINE_SWITCH_KEY = "play.online";

/**
 * Whether "Play online" is offered on this device: always, unless the switch holds `false`.
 * @param prefs - the area's preferences
 */
export function readOnlineSwitch(prefs: Prefs): boolean {
  return prefs.get<unknown>(ONLINE_SWITCH_KEY, true) !== false;
}

/**
 * Turns the switch on or off on this device; on takes the key away, so a device that never turned it off and one
 * turned on again store the same: nothing (the `true` of the closed beta goes too).
 * @param prefs - the area's preferences
 * @param isOn - on or off
 */
export function writeOnlineSwitch(prefs: Prefs, isOn: boolean): void {
  if (isOn) prefs.remove(ONLINE_SWITCH_KEY);
  else prefs.set(ONLINE_SWITCH_KEY, false);
}
