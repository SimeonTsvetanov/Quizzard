// What the creator does before the host deletes its data (contract `MiniAppEntry.beforeClear`; Settings → Your data →
// Clear, "Clear my data"), as a light module the host loads only then: a device that connected an assistant outside
// the browser tells the relay to forget it, so the assistants' sign-ins end and a quiz waiting there is deleted. A
// device that never did sends nothing. Nothing is written here: a moment later the host deletes what this device
// keeps, so a key the relay could not be told about ends there by itself (agents SPEC §4b).
//
// It stands alone and imports nothing of the creator, not even the assistant's own code (agent/remote-desk.ts asks
// the same of the relay): a module shared with the first open would be cut into a chunk of its own, named for the
// assistant, which the service worker leaves out of its precache (scripts/precache-agent.ts) — the creator would not
// open offline — and the assistant's chunk would no longer be reachable only from the creator. A test holds the few
// values repeated here to the ones they repeat.
import type { MiniAppContext } from "./contract.ts";

/** The area's preferences. */
type Prefs = MiniAppContext["storage"]["prefs"];

/** The `fetch` a request goes through (the browser's, or a fake in tests). */
type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/** The key of what door B keeps (storage/agent-switch.ts `AGENT_REMOTE_KEY`). */
export const REMOTE_KEY = "agent.remote";
/** The relay's route that forgets a device (agent/remote-desk.ts `forgetDevice`). */
export const FORGET_PATH = "/link/forget";
/** The link's version, as every request to the relay names it (agent-link `PROTOCOL`). */
export const LINK_VERSION = 1;
/** A device key's shape (agent-link `isDeviceKey`). */
const DEVICE_KEY = /^[A-Za-z0-9_-]{22}$/;
/** How long the relay may take to answer, in ms; the host goes on after two seconds whatever happens (its `BEFORE_CLEAR_MS`). */
const ANSWER_MS = 10_000;

/** The relay's origin from the build (app.config `agents.relay`); `null` where the build has none or says "off". */
const RELAY: string | null = typeof __QUIZZARD_AGENTS__ === "string" && __QUIZZARD_AGENTS__ !== "off" ? __QUIZZARD_AGENTS__ : null;

/**
 * The device keys the relay may still know: the one in use and those of ended connections it has not been told about.
 * @param kept - what door B keeps (storage/agent-door.ts `RemoteDoorMemory`), as read from the preferences
 * @returns each key once; none for anything that is not the door's own shape
 */
export function keysToForget(kept: unknown): string[] {
  if (typeof kept !== "object" || kept === null) return [];
  const key: unknown = Reflect.get(kept, "key");
  const waiting: unknown = Reflect.get(kept, "forget");
  const before: readonly unknown[] = Array.isArray(waiting) ? waiting : [];
  return [...new Set([...before, key].filter((one): one is string => typeof one === "string" && DEVICE_KEY.test(one)))];
}

/**
 * Tells the relay to forget every key this device still has; an answer that does not come is not waited for again.
 * @param prefs - the creator's preferences, still as saved
 * @param relay - the relay's origin; `null` = this build has none
 * @param fetcher - the `fetch` to use
 */
export async function forgetAtRelay(prefs: Prefs, relay: string | null, fetcher: Fetch): Promise<void> {
  if (relay === null) return;
  // As agent/remote-desk.ts posts it: a text body keeps the request "simple", the key is in the body, never in an address.
  const tell = (key: string): Promise<unknown> => fetcher(`${relay}${FORGET_PATH}`, { method: "POST", body: JSON.stringify({ v: LINK_VERSION, key }), credentials: "omit", cache: "no-store", keepalive: true, signal: AbortSignal.timeout(ANSWER_MS) }).catch(() => undefined);
  await Promise.all(keysToForget(prefs.get<unknown>(REMOTE_KEY, null)).map(tell));
}

/**
 * Tells the relay of "Connect an assistant" to forget this device, when it knows one.
 * @param prefs - the creator's preferences, still as saved
 */
function beforeClear(prefs: Prefs): Promise<void> {
  return forgetAtRelay(prefs, RELAY, (input, init) => fetch(input, init));
}

// eslint-disable-next-line no-restricted-syntax -- because the contract's `MiniAppEntry.beforeClear` reads the module's default export
export default beforeClear;
