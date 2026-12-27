// A room's sockets (docs/online/ARCHITECTURE.md §4 "Allowlist per role", "Version (B5)", "Limits"): a new socket, one
// that closes (its confirmed answer written to its seat, D1), and reading a frame by the socket's role — the version
// rule, the rate limit and bad frames in a row. Parts of `roomStep`.
import { isFields } from "./fields.ts";
import { readFrame } from "./guards.ts";
import { BAD_FRAMES_TO_CLOSE, FRAME_WINDOW_MS, HOST_FRAMES_PER_WINDOW, HOST_FRAME_MAX_BYTES, PHONE_FRAMES_PER_WINDOW, PHONE_FRAME_MAX_BYTES, fitsBytes } from "./limits.ts";
import { type HostUp, ONLINE_MARK, type PhoneUp, SPOKEN_VERSIONS } from "./protocol.ts";
import type { Attachment, ConnectionId, RoomData, SocketRole } from "./room-data.ts";
import { closeSocket, type Effects, putRoom, putSeat, seatToHost, withSocket } from "./room-write.ts";
import { isSheetKept, ungathered } from "./room-sheet.ts";
import { heldAll, looseOf } from "./room-view.ts";

/** A frame as its socket's role reads it. */
export type ReadUp =
  | { readonly kind: "host"; readonly message: HostUp }
  | { readonly kind: "phone"; readonly message: PhoneUp }
  /** Our frame in a version the room does not speak: the sender is told `bye version`. */
  | { readonly kind: "version"; readonly host: boolean }
  | { readonly kind: "bad" };

const FIRST_PHONE: ReadonlySet<string> = new Set(["look", "join", "back"]);
const SEATED_PHONE: ReadonlySet<string> = new Set(["look", "answer", "edit", "leave"]);

/**
 * Returns the room with a new socket, whose role its first frame will fix.
 * @param room - the room
 * @param conn - the socket
 * @param now - the room's clock
 */
export function openSocket(room: RoomData, conn: ConnectionId, now: number): RoomData {
  return withSocket(room, conn, { role: { kind: "new" }, since: now, frames: 0, bad: 0 });
}

/**
 * Returns the room without a socket that closed or was closed: a phone's confirmed answers to the questions on show are
 * written to its seat (D1) and the host hears the seat is away; the host's newest frame number is written.
 * @param room - the room
 * @param conn - the socket
 * @param effects - the step's effects
 */
export function dropSocket(room: RoomData, conn: ConnectionId, effects: Effects): RoomData {
  const role = room.sockets[conn]?.role;
  let next = withSocket(room, conn, null);
  const row = next.stored.room;
  if (role === undefined || row === null) return next;
  if (role.kind === "host" && role.ready && role.hostN > row.hostN) return putRoom(next, { ...row, hostN: role.hostN }, effects);
  if (role.kind !== "phone" || role.seat === null) return next;
  const seat = next.stored.seats[role.seat];
  if (seat === undefined || seat.gone) return next;
  // Of a round's sheet only what no lock has gathered yet is written: the room's row holds the rest.
  const isSheet = isSheetKept(row);
  const held = isSheet ? ungathered(row, seat.seat, role.held) : role.held.filter((each) => each.opening === row.opening);
  const newest = Math.max(0, ...held.map((each) => each.n));
  if ((isSheet || row.state === "open") && newest > seat.n) {
    // Read with the socket still in: per question, the newer of its answer and the row's.
    next = putSeat(next, { ...seat, n: newest, saved: isSheet ? ungathered(row, seat.seat, looseOf(room, seat)) : heldAll(room, row, seat) }, effects);
  }
  seatToHost(next, seat, effects, "away");
  return next;
}

/**
 * Returns the room without a socket it closes now, after a last message when one was sent.
 * @param room - the room
 * @param conn - the socket
 * @param effects - the step's effects
 * @param why - why, for the shell's log
 */
export function shutSocket(room: RoomData, conn: ConnectionId, effects: Effects, why: Parameters<typeof closeSocket>[2]): RoomData {
  closeSocket(effects, conn, why);
  return dropSocket(room, conn, effects);
}

/** The version of a frame of ours that the room does not speak; `null` for anything else. */
function unspokenVersion(text: string, maxBytes: number): { readonly host: boolean } | null {
  if (!fitsBytes(text, maxBytes)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    // Because a frame that is not JSON is a bad frame, not one of another version.
    return null;
  }
  if (!isFields(raw) || raw["mark"] !== ONLINE_MARK || typeof raw["v"] !== "number" || SPOKEN_VERSIONS.includes(raw["v"])) return null;
  return { host: raw["t"] === "host" };
}

/** Reads the first frame of a socket: `host` makes it the host; `look`, `join` or `back` a phone. */
function readFirst(text: string): ReadUp | null {
  const host = readFrame(text, "hostUp", HOST_FRAME_MAX_BYTES);
  if (host?.message.t === "host") return { kind: "host", message: host.message };
  const phone = readFrame(text, "phoneUp", PHONE_FRAME_MAX_BYTES);
  return phone !== null && FIRST_PHONE.has(phone.message.t) ? { kind: "phone", message: phone.message } : null;
}

/** Reads a frame of a socket whose role is fixed: only its own role's union, and for a phone only what its seat allows. */
function readOfRole(text: string, role: Exclude<SocketRole, { kind: "new" }>): ReadUp | null {
  if (role.kind === "host") {
    const host = readFrame(text, "hostUp", HOST_FRAME_MAX_BYTES);
    const allowed = host !== null && host.message.t !== "host" && role.ready;
    return allowed ? { kind: "host", message: host.message } : null;
  }
  const phone = readFrame(text, "phoneUp", PHONE_FRAME_MAX_BYTES);
  const allowed = phone !== null && (role.seat === null ? FIRST_PHONE : SEATED_PHONE).has(phone.message.t);
  return allowed ? { kind: "phone", message: phone.message } : null;
}

/**
 * Reads a frame by its socket's role (the allowlist per role): a new socket's first frame fixes its role.
 * @param text - the frame as it arrived
 * @param role - the socket's role
 */
export function readUp(text: string, role: SocketRole): ReadUp {
  const read = role.kind === "new" ? readFirst(text) : readOfRole(text, role);
  if (read !== null) return read;
  const version = unspokenVersion(text, role.kind === "phone" ? PHONE_FRAME_MAX_BYTES : HOST_FRAME_MAX_BYTES);
  return version === null ? { kind: "bad" } : { kind: "version", host: role.kind === "host" || (role.kind === "new" && version.host) };
}

/**
 * Counts a frame in its socket's rate window (SPEC O9): the host's socket has its own, larger allowance; a phone's, or
 * a socket whose role its first frame has not fixed yet, the phone's.
 * @param attachment - the socket's attachment
 * @param now - the room's clock
 * @returns the new attachment, or `null` when the socket sent more than its window allows
 */
export function countFrame(attachment: Attachment, now: number): Attachment | null {
  if (now - attachment.since >= FRAME_WINDOW_MS) return { ...attachment, since: now, frames: 1 };
  const allowed = attachment.role.kind === "host" ? HOST_FRAMES_PER_WINDOW : PHONE_FRAMES_PER_WINDOW;
  return attachment.frames >= allowed ? null : { ...attachment, frames: attachment.frames + 1 };
}

/**
 * Counts a bad frame (unknown, oversized, malformed, the other role's).
 * @param attachment - the socket's attachment
 * @returns the new attachment, or `null` when it was the fifth in a row
 */
export function countBad(attachment: Attachment): Attachment | null {
  return attachment.bad + 1 >= BAD_FRAMES_TO_CLOSE ? null : { ...attachment, bad: attachment.bad + 1 };
}
