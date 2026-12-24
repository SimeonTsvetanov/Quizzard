// The beta switch of "Connect an assistant" on this device (agents PLAN fence 2, SPEC R8): off for everyone, turned
// on or off by opening the quiz tool with `?agent=on` / `?agent=off` (app/mount.ts asks at mount). One boolean in the
// mini-app's own storage area, through the host's preferences, so Settings → Your data counts and clears it. Built as
// the switch of "Play online" was while that was a beta (storage/online-switch.ts).
import type { MiniAppContext } from "../contract.ts";

/** The host's preferences of this area. */
type Prefs = MiniAppContext["storage"]["prefs"];

/** Key of the switch inside the mini-app's storage area (`quizzard-quiz:v1:agent.switch`): `true` = on. */
export const AGENT_SWITCH_KEY = "agent.switch";

/** Key of "the browser's own assistant was let in" (`quizzard-quiz:v1:agent.browser`, storage/agent-door.ts): `true` = on. */
export const AGENT_BROWSER_KEY = "agent.browser";

/**
 * Key of what the door for assistants outside the browser keeps (`quizzard-quiz:v1:agent.remote`, storage/agent-door.ts):
 * the device's key, whether the door is on, and the keys whose sign-ins are still to be ended at the relay. It outlives
 * the switch going off until the relay has been told (app/mount.ts asks the assistant's chunk to tell it).
 */
export const AGENT_REMOTE_KEY = "agent.remote";

/**
 * Key of "a change an assistant made is kept for Restore" (`quizzard-quiz:v1:agent.undos`, agent/agent-kept.ts): `true`
 * while one is. It outlives the switch going off: the changes do, and the creator asks for the code that drops them
 * (a deleted quiz's, a week-old one) only on a device that has it.
 */
export const AGENT_UNDOS_KEY = "agent.undos";

/** The launch parameter that turns the switch on or off on this device: `#/quiz?agent=on`, `#/quiz?agent=off`. */
export const AGENT_PARAM = "agent";

/**
 * Whether "Connect an assistant" is offered on this device: only when the switch holds `true`.
 * @param prefs - the area's preferences
 */
export function readAgentSwitch(prefs: Prefs): boolean {
  return prefs.get<unknown>(AGENT_SWITCH_KEY, false) === true;
}

/**
 * Turns the switch on or off on this device; off takes the key away — and what a door remembered with it — so a
 * device that never had it on and one turned off store the same: nothing.
 * @param prefs - the area's preferences
 * @param isOn - on or off
 */
export function writeAgentSwitch(prefs: Prefs, isOn: boolean): void {
  if (isOn) prefs.set(AGENT_SWITCH_KEY, true);
  else for (const key of [AGENT_SWITCH_KEY, AGENT_BROWSER_KEY]) prefs.remove(key);
}

/**
 * Reads the switch for a mount: the address the tool was opened with may turn it on or off first. The address is read
 * itself, as "Play online" reads its flag (play/online-offer.ts): the host hands a tool only the launch parameters it
 * lists, and a beta's flag is not one of them.
 * @param prefs - the area's preferences
 * @param hash - the address's fragment (`#/quiz?agent=on`); the page's own when left out
 * @returns whether the switch is on
 */
export function agentSwitch(prefs: Prefs, hash: string = location.hash): boolean {
  const start = hash.indexOf("?");
  const flag = start === -1 ? null : new URLSearchParams(hash.slice(start + 1)).get(AGENT_PARAM);
  if (flag === "on" || flag === "off") writeAgentSwitch(prefs, flag === "on");
  return readAgentSwitch(prefs);
}
