// What the two doors of "Connect an assistant" remember on this device, kept beside the beta switch
// (storage/agent-switch.ts) in the mini-app's own storage area, through the host's preferences, so Settings → Your data
// counts and clears it. Door A (agents PLAN AG-04): one boolean — the browser's own assistant was let in — so a reload
// hands the tools to the browser again without a tap; "Stop" and "Disconnect" forget it, and so does turning the beta
// switch off. Door B (AG-07): the device's key at the relay and whether the door is on (below).
import type { MiniAppContext } from "../contract.ts";
import { isDeviceKey } from "@simeonts/quizzard-quiz-agent-link";
import { AGENT_BROWSER_KEY, AGENT_REMOTE_KEY } from "./agent-switch.ts";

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

/** Most keys that wait to be forgotten at the relay; an older one gives way (its sign-in ends by itself in 180 days). */
export const FORGET_MAX = 5;

/**
 * What the door for assistants outside the browser keeps on this device (agents PLAN AG-07). The key is a secret of
 * the device: it is never shown and never logged, and it leaves the device only towards the relay.
 */
export interface RemoteDoorMemory {
  /** The device's key at the relay, made at "Connect"; `null` before that and after "Stop" or "Disconnect". */
  readonly key: string | null;
  /** The door is on: a reload opens it again without a tap. */
  readonly isOn: boolean;
  /**
   * Where the first assistant the relay last listed as let in came from (`claude.ai`); `null` while it listed none.
   * Never shown — the row lists what the relay says now: it only tells whether a press on "Connect" needs a code.
   */
  readonly host: string | null;
  /** Keys of ended connections the relay has not been told about yet (no network at that moment). */
  readonly forget: readonly string[];
}

/** What a device that never used the door keeps: nothing. */
export const NO_REMOTE_DOOR: RemoteDoorMemory = { key: null, isOn: false, host: null, forget: [] };

/**
 * Reads what the door keeps; anything that is not its own shape reads as nothing.
 * @param prefs - the area's preferences
 */
export function readRemoteDoor(prefs: Prefs): RemoteDoorMemory {
  const kept = prefs.get<unknown>(AGENT_REMOTE_KEY, null);
  if (typeof kept !== "object" || kept === null) return NO_REMOTE_DOOR;
  const field = (name: string): unknown => Reflect.get(kept, name);
  const [key, host, forget] = [field("key"), field("host"), field("forget")];
  const hasKey = typeof key === "string" && isDeviceKey(key);
  return {
    key: hasKey ? key : null,
    isOn: hasKey && field("isOn") === true,
    host: hasKey && typeof host === "string" && host !== "" ? host : null,
    forget: Array.isArray(forget) ? forget.filter((one): one is string => typeof one === "string" && isDeviceKey(one)).slice(-FORGET_MAX) : [],
  };
}

/**
 * Keeps what the door remembers; with no key and nothing left to forget the entry is taken away, so a device that is
 * done with the door stores what one that never used it does: nothing.
 * @param prefs - the area's preferences
 * @param memory - what to keep
 */
export function writeRemoteDoor(prefs: Prefs, memory: RemoteDoorMemory): void {
  if (memory.key === null && memory.forget.length === 0) prefs.remove(AGENT_REMOTE_KEY);
  else prefs.set(AGENT_REMOTE_KEY, { key: memory.key, isOn: memory.isOn, host: memory.host, forget: memory.forget.slice(-FORGET_MAX) });
}

/**
 * What is kept once the door's connection ended for good ("Stop", "Disconnect", the beta switch off): no key in use,
 * and the key that was in use among those the relay is still to forget.
 * @param memory - what was kept
 */
export function endedRemoteDoor(memory: RemoteDoorMemory): RemoteDoorMemory {
  return { key: null, isOn: false, host: null, forget: memory.key === null ? memory.forget : [...memory.forget.filter((one) => one !== memory.key), memory.key].slice(-FORGET_MAX) };
}
