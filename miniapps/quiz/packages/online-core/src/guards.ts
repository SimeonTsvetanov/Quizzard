// Reading frames off a socket (docs/online/ARCHITECTURE.md §4): one reader per direction, each an allowlist by `t`
// with every field checked for type, range and length; what comes out is a fresh object with only the known fields.
// Written by hand like the player's channel (no Zod: the phone page and the Worker stay small). Never throws.
import { BAD, type Check, type Members, byTag, bySeat, count, fields, hero, id, isFields, list, literal, nullable, oneOf, optional, secret, seat, where, yes } from "./fields.ts";
import { MAX_SEATS, fitsBytes } from "./limits.ts";
import { FROZEN_SET_FIELDS, given, hostPicture, isFrozenOnce, lang, name, phonePicture, receipt, result, roomState, show } from "./parts.ts";
import { type Direction, type HostDown, type HostUp, type Messages, ONLINE_MARK, type PhoneDown, type PhoneUp, type Received, SPOKEN_VERSIONS } from "./protocol.ts";

const HOST_UP: Members<HostUp, "t"> = {
  host: fields({ t: literal("host"), key: secret }),
  show: fields<Extract<HostUp, { t: "show" }>>({ t: literal("show"), n: count, show, over: optional(yes) }),
  lock: fields<Extract<HostUp, { t: "lock" }>>({ t: literal("lock"), n: count, q: id, last: optional(yes) }),
  result: fields({ t: literal("result"), n: count, to: bySeat(result) }),
  receipt: fields({ t: literal("receipt"), n: count, to: bySeat(receipt) }),
  seat: fields<Extract<HostUp, { t: "seat" }>>({ t: literal("seat"), n: count, seat, name: optional(name), remove: optional(yes) }),
  end: fields({ t: literal("end"), n: count }),
  close: fields({ t: literal("close"), n: count }),
};

const HOST_DOWN: Members<HostDown, "t"> = {
  room: fields({ t: literal("room"), picture: hostPicture }),
  ack: fields({ t: literal("ack"), n: count }),
  seat: fields({ t: literal("seat"), seat, name, hero, state: oneOf(["in", "away", "gone"]) }),
  answered: fields({ t: literal("answered"), q: id, seat }),
  answers: where(fields<Extract<HostDown, { t: "answers" }>>({ t: literal("answers"), ...FROZEN_SET_FIELDS }), isFrozenOnce),
  bye: fields({ t: literal("bye"), why: oneOf(["expired", "replaced", "version"]) }),
};

const PHONE_UP: Members<PhoneUp, "t"> = {
  look: fields({ t: literal("look") }),
  join: fields({ t: literal("join"), name, hero }),
  back: fields({ t: literal("back"), seat, token: secret, n: count }),
  edit: fields({ t: literal("edit"), name, hero }),
  answer: fields({ t: literal("answer"), q: id, n: count, given: nullable(given) }),
  leave: fields({ t: literal("leave") }),
};

const PHONE_DOWN: Members<PhoneDown, "t"> = {
  lobby: fields({ t: literal("lobby"), lang, taken: list(hero, MAX_SEATS), state: roomState }),
  joined: fields({ t: literal("joined"), seat, token: secret, picture: phonePicture }),
  picture: fields({ t: literal("picture"), picture: phonePicture }),
  saved: fields({ t: literal("saved"), q: id, n: count }),
  refused: fields({ t: literal("refused"), q: id, n: count, why: oneOf(["late", "shape", "size"]) }),
  result: fields({ t: literal("result"), result }),
  receipt: fields({ t: literal("receipt"), receipt }),
  bye: fields({ t: literal("bye"), why: oneOf(["none", "removed", "ended", "expired", "replaced", "version", "busy"]) }),
};

/** One check per direction: a reader accepts only its own union. */
const MESSAGES: { readonly [D in Direction]: Check<Messages[D]> } = {
  hostUp: byTag<HostUp>("t", HOST_UP),
  hostDown: byTag<HostDown>("t", HOST_DOWN),
  phoneUp: byTag<PhoneUp>("t", PHONE_UP),
  phoneDown: byTag<PhoneDown>("t", PHONE_DOWN),
};

/**
 * Reads a message of one direction.
 * @param raw - anything (a parsed frame, with or without its envelope)
 * @param direction - whose union to read
 */
function readMessage<D extends Direction>(raw: unknown, direction: D): Messages[D] | null {
  const check: Check<Messages[D]> = MESSAGES[direction];
  try {
    const checked = check(raw);
    return checked === BAD ? null : checked;
  } catch {
    // Because a hand-made value (not JSON) can carry a getter or a Proxy that throws: that is a bad message too.
    return null;
  }
}

/**
 * Reads what the host's device sent the room.
 * @param raw - anything
 * @returns a fresh message with only its known fields, each checked for type, range and length; `null` for an
 * unknown `t`, a missing, wrong or out-of-range field, or a message of another union. Never throws.
 */
export function readHostUp(raw: unknown): HostUp | null {
  return readMessage(raw, "hostUp");
}

/**
 * Reads what the room sent the host's device.
 * @param raw - anything
 * @returns a fresh message with only its known fields, each checked; `null` for anything else. Never throws.
 */
export function readHostDown(raw: unknown): HostDown | null {
  return readMessage(raw, "hostDown");
}

/**
 * Reads what a phone sent the room. An answer's `given` is checked for shape and size, not yet against the open
 * question (`isGivenFor`, ON-02b).
 * @param raw - anything
 * @returns a fresh message with only its known fields, each checked; `null` for anything else. Never throws.
 */
export function readPhoneUp(raw: unknown): PhoneUp | null {
  return readMessage(raw, "phoneUp");
}

/**
 * Reads what the room sent a phone.
 * @param raw - anything
 * @returns a fresh message with only its known fields, each checked; `null` for anything else. Never throws.
 */
export function readPhoneDown(raw: unknown): PhoneDown | null {
  return readMessage(raw, "phoneDown");
}

/**
 * Reads one frame's text: first its size (before parsing), then the JSON, the envelope's `mark` and version, then the
 * message of the given direction.
 * @param text - the frame as it arrived
 * @param direction - whose union to read (a socket's role decides it after its first frame)
 * @param maxBytes - the most UTF-8 bytes the text may have (`PHONE_FRAME_MAX_BYTES`, `HOST_FRAME_MAX_BYTES`)
 * @returns the version and the checked message; `null` for a frame too large, not JSON, without our mark, of a
 * version other than `PROTOCOL` or `PROTOCOL - 1`, or whose message fails its reader. Never throws.
 */
export function readFrame<D extends Direction>(text: string, direction: D, maxBytes: number): Received<Messages[D]> | null {
  if (!fitsBytes(text, maxBytes)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    // Because a frame that is not JSON is simply a bad frame: the caller counts it.
    return null;
  }
  if (!isFields(raw) || raw["mark"] !== ONLINE_MARK) return null;
  const v = raw["v"];
  if (typeof v !== "number" || !SPOKEN_VERSIONS.includes(v)) return null;
  const message = readMessage(raw, direction);
  return message === null ? null : { v, message };
}
