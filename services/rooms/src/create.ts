// `POST /rooms` once the Worker's guards have passed (docs/online/ARCHITECTURE.md §5): read `{ v, lang }`, ask the gate
// for today's caps (all rooms, and this address's), draw a PIN until a `Room` takes it (five tries), and hand the host its key — stored as a hash only.
import { ROOM_LIFETIME_MS } from "@simeonts/quizzard-quiz-online-core";
import { isAlertRoom, sendAlert } from "./alert.ts";
import { readBodyText, readCreateBody } from "./create-body.ts";
import { GATE_NAME } from "./gate.ts";
import { failure, json } from "./http.ts";
import { log } from "./log.ts";
import { drawPin, hashSecret, newSecret } from "./secret.ts";

/** How many PINs are drawn before giving up (ARCHITECTURE §4 "PIN"). */
export const PIN_TRIES = 5;

/** What a host gets for a new room: its PIN, its key (shown once, never stored) and when the room is gone. */
export interface Opened {
  readonly pin: string;
  readonly key: string;
  readonly until: number;
}

/**
 * Reads a number of rooms: `ROOMS_PER_DAY` or `ROOMS_PER_ADDRESS`.
 * @param text - the variable's value
 * @param name - the variable, for the error
 * @throws {@link RangeError} when it is not a whole number from 0 up — a broken deploy, not a client's mistake
 */
export function readRooms(text: string, name: string): number {
  const rooms = Number(text);
  if (!Number.isInteger(rooms) || rooms < 0) throw new RangeError(`${name} must be a whole number from 0 up.`);
  return rooms;
}

/**
 * Opens a room: `201 { pin, key, until }`, `503 { error: "full" }` past the day's cap or this address's own (the same words for
 * the host: no more rooms today), `503 { error: "busy" }` when five
 * drawn PINs were all held, `400` for a body of another shape or version.
 * @param request - `POST /rooms`, origin and rate limit already checked
 * @param env - the Worker's bindings
 * @param now - milliseconds since the epoch
 * @param opener - the connecting address's key (`rateKeyOf`), and what goes on after the answer (the owner's e-mail)
 */
export async function createRoom(request: Request, env: Env, now: number, opener: { readonly address: string; readonly after: (work: Promise<void>) => void }): Promise<Response> {
  const text = await readBodyText(request);
  if (text === null) return failure(400, "body");
  const read = readCreateBody(text);
  if (!read.ok) return failure(400, read.code);
  const gate = await env.GATE.getByName(GATE_NAME).take(readRooms(env.ROOMS_PER_DAY, "ROOMS_PER_DAY"), now, { address: opener.address, limit: readRooms(env.ROOMS_PER_ADDRESS, "ROOMS_PER_ADDRESS") });
  if (!gate.ok) {
    log(gate.isAddressFull === true ? "address-full" : "rooms-full", { roomsToday: gate.rooms });
    return failure(503, "full");
  }
  if (isAlertRoom(gate.rooms, env)) opener.after(sendAlert(gate.rooms, env));
  const key = newSecret();
  const claim = { ...read.body, keyHash: await hashSecret(key), until: now + ROOM_LIFETIME_MS };
  for (let tries = 1; tries <= PIN_TRIES; tries += 1) {
    const pin = drawPin();
    if (await env.ROOMS.getByName(pin).claim(claim, now)) {
      log("room-opened", { roomsToday: gate.rooms, tries });
      const opened: Opened = { pin, key, until: claim.until };
      return json(201, opened);
    }
  }
  log("pins-taken", { tries: PIN_TRIES });
  return failure(503, "busy");
}
