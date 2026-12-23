// What a device's record ends by (device.ts `alarm`): the look at whether its allowed sign-ins' grants still live, and
// the moment a device nobody uses any more may be deleted. Storage limitation: nothing the relay keeps about a device
// waits for a "Disconnect" that may never come.
import { log } from "./log.ts";
import { liveLinks, storageFor } from "./oauth.ts";
import type { SignIns } from "./sign-ins.ts";
import { type Attached, type Counts, type Opened, attachedOf } from "./socket.ts";
import { utcDay } from "./desk.ts";

/**
 * How long a device's record outlives its use, in days: the alarm is never set further away than this, a sign-in's
 * grant ends this long after its last refresh (oauth.ts `REFRESH_IDLE_SECONDS`), and a device with no socket and no
 * sign-in is deleted at most this long after its app last connected.
 */
export const DEVICE_IDLE_DAYS = 180;
const DAY_MS = 86_400_000;
/** {@link DEVICE_IDLE_DAYS} in ms. */
export const DEVICE_IDLE_MS = DEVICE_IDLE_DAYS * DAY_MS;
/** The soonest the device looks again at a grant that is about to end, in ms: an alarm is a row, not a loop. */
const SIFT_AGAIN_MS = 60_000;

/**
 * Until when a device without a socket and without a sign-in is still kept: `DEVICE_IDLE_DAYS` after its app's last
 * counted link (an uncounted one is at most ten minutes later), and through a day it has calls counted on — the
 * day's limits are not forgotten with the day still running. Read from what the device keeps anyway: no row of its own.
 * @param storage - the device's storage
 * @param now - milliseconds since the epoch
 */
function restsAt(storage: DurableObjectStorage, now: number): number {
  const opened = storage.kv.get<Opened>("opened");
  const calls = storage.kv.get<Counts>("calls");
  return Math.max(opened === undefined ? 0 : opened.at + DEVICE_IDLE_MS, calls?.day === utcDay(now) ? now + DAY_MS : 0);
}

/**
 * Compares the allowed sign-ins with the sign-in library's records: one whose grant has ended — 180 days without a
 * refresh, or revoked — leaves the device's list. (A token the library accepts proves its own grant alive, so a call
 * needs no such look; a token of a sign-in the list does not hold is refused by the device.) Asks the desk only when
 * the list holds an allowed sign-in.
 * @param signIns - the device's sign-ins
 * @param storage - the device's storage
 * @param env - the Worker's bindings
 * @param now - milliseconds since the epoch
 * @returns the sign-ins that left, and when to look again: when the next grant ends, at most `DEVICE_IDLE_DAYS` from now
 */
export async function sift(signIns: SignIns, storage: DurableObjectStorage, env: Env, now: number): Promise<{ readonly dropped: readonly string[]; readonly next: number }> {
  const idle = now + DEVICE_IDLE_MS;
  const allowed = signIns.allowed();
  const device = storage.kv.get<string>("device");
  if (allowed.length === 0 || device === undefined) return { dropped: [], next: idle };
  const live = await liveLinks({ ...env, OAUTH_KV: storageFor(env) }, device);
  // Only what was allowed before the desk was asked: a sign-in allowed meanwhile is not judged by an older answer.
  const dropped = signIns.drop(allowed.filter((one) => !live.has(one.link)).map((one) => one.link));
  if (dropped.length > 0) log("link-ended", { dropped: dropped.length });
  const ends = allowed.flatMap((one) => {
    const end = live.get(one.link);
    return end === undefined || end === null ? [] : [Math.max(end + 1_000, now + SIFT_AGAIN_MS)];
  });
  return { dropped, next: Math.min(idle, ...ends) };
}

/** What the look at a device's record needs of the device. */
export interface DeviceRecord {
  /** The app's socket, when one is open. */
  readonly app: WebSocket | null;
  /** How many sockets the device holds, the ones without a `hello` among them. */
  readonly sockets: number;
  readonly signIns: SignIns;
  readonly storage: DurableObjectStorage;
  readonly env: Env;
}

/**
 * The look at a device's record when its alarm rings. An open app's socket remembers when its sign-ins are looked at
 * next, so the alarms before then ask the desk nothing; else the sign-ins are sifted. A device with no socket and no
 * sign-in left, whose app has not connected for `DEVICE_IDLE_DAYS`, is deleted: its alarm and everything it keeps
 * (an object with empty storage is gone).
 * @param record - the device's socket, sign-ins, storage and bindings
 * @param now - milliseconds since the epoch
 * @returns the sign-ins that left the list, and when to look next — `null` when the record was deleted
 */
export async function look(record: DeviceRecord, now: number): Promise<{ readonly dropped: readonly string[]; readonly next: number | null }> {
  const { app, signIns, storage } = record;
  const check = app === null ? undefined : attachedOf(app)?.check;
  if (check !== undefined && now < check) return { dropped: [], next: check };
  const sifted = await sift(signIns, storage, record.env, now);
  if (app !== null) {
    const attached = attachedOf(app);
    if (attached !== null) app.serializeAttachment({ ...attached, check: sifted.next } satisfies Attached);
    return sifted;
  }
  if (record.sockets > 0 || !signIns.isEmpty()) return sifted;
  const rest = restsAt(storage, now);
  if (rest > now) return { dropped: sifted.dropped, next: rest };
  await storage.deleteAlarm();
  await storage.deleteAll();
  log("device-ended");
  return { dropped: sifted.dropped, next: null };
}
