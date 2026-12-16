// The room as one pure function (docs/online/ARCHITECTURE.md §4, §5 "Room", §6): an event and the room's clock in,
// the new room, what to send or close and which rows to write out. The Durable Object around it (services/rooms, ON-03)
// reads the rows, keeps the attachments on its sockets, hashes and draws secrets, and does what comes out — nothing else.
import { SPOKEN_VERSIONS } from "./protocol.ts";
import { ROOM_LIFETIME_MS } from "./limits.ts";
import { countRows, isOverBudget } from "./room-budget.ts";
import type { ConnectionId, RoomData, RoomEvent, RoomRow, RoomStepped } from "./room-data.ts";
import { hostFrame, hostReady } from "./room-host.ts";
import { phoneFrame } from "./room-phone.ts";
import { backSeat, joinSeat } from "./room-seats.ts";
import { countBad, countFrame, dropSocket, openSocket, readUp, shutSocket } from "./room-sockets.ts";
import { type Effects, putRoom, wipe, withSocket } from "./room-write.ts";

/**
 * Applies one event to a room. Every event first wipes a room whose time is up (its alarm may never have run), then
 * acts on what is left; the rows it writes are counted into the room (room-budget.ts), and a step that would take the
 * room past `ROOM_ROWS_MAX` is not applied: the room ends instead, as it was before the step (`spent`: every phone hears
 * `bye ended`, the host `bye expired`, everything is deleted). Pure: the same room, event and clock always give the same
 * result.
 * @param room - the room as it is (rows and attachments)
 * @param event - what happened
 * @param now - the room's clock, in ms
 * @returns the new room — a socket whose attachment is a new object is serialized again — what the shell sends,
 * closes, hashes or draws, in order, and the rows to write
 */
export function roomStep(room: RoomData, event: RoomEvent, now: number): RoomStepped {
  const effects: Effects = { out: [], store: [] };
  const row = room.stored.room;
  const alive = row === null || now < row.until ? room : wipe(room, effects, "expired");
  const stepped = countRows(alive, { room: apply(alive, event, now, effects), out: effects.out, store: effects.store });
  if (!isOverBudget(stepped.room.stored)) return stepped;
  const spent: Effects = { out: [], store: [] };
  return { room: wipe(alive, spent, "spent"), out: spent.out, store: spent.store };
}

/** One event on a room that is not past its time. */
function apply(room: RoomData, event: RoomEvent, now: number, effects: Effects): RoomData {
  switch (event.type) {
    case "created":
      return create(room, event, now, effects);
    case "opened":
      return openSocket(room, event.conn, now);
    case "closed":
      return dropSocket(room, event.conn, effects);
    case "alarm":
      // Because an alarm that comes early (moved, or retried) must not leave the room without one.
      if (room.stored.room !== null) effects.store.push({ op: "setAlarm", at: room.stored.room.until });
      return room;
    case "frame":
      return frame(room, event.conn, event.text, now, effects);
    case "hashed":
      if (event.for.t === "host") return hostReady(room, event.conn, event.hash, now, effects);
      return backSeat(room, event.conn, { seat: event.for.seat, hash: event.hash }, now, effects);
    case "minted":
      return joinSeat(room, event.conn, event, now, effects);
  }
}

/** A new room under its PIN, in the host's version; a PIN drawn again wipes what it finds first. */
function create(room: RoomData, event: Extract<RoomEvent, { type: "created" }>, now: number, effects: Effects): RoomData {
  if (!SPOKEN_VERSIONS.includes(event.v)) return room;
  const fresh = room.stored.room === null ? room : wipe(room, effects, "expired");
  const until = now + ROOM_LIFETIME_MS;
  const row: RoomRow = { v: event.v, keyHash: event.keyHash, created: now, until, lifetimeEnd: until, lang: event.lang, state: "lobby", hostN: 0, show: { at: "lobby" }, ends: null, opening: 0, frozen: null, written: 0 };
  const next = putRoom(fresh, row, effects);
  effects.store.push({ op: "setAlarm", at: until });
  return next;
}

/** A frame: counted against the rate, read by the socket's role, then applied by the host's or the phone's part. */
function frame(room: RoomData, conn: ConnectionId, text: string, now: number, effects: Effects): RoomData {
  const attachment = room.sockets[conn];
  if (attachment === undefined) return room;
  const counted = countFrame(attachment, now);
  if (counted === null) return shutSocket(room, conn, effects, "rate");
  const read = readUp(text, counted.role);
  if (read.kind === "bad") {
    const bad = countBad(counted);
    return bad === null ? shutSocket(room, conn, effects, "bad") : withSocket(room, conn, bad);
  }
  if (read.kind === "version") {
    const bye = { t: "bye", why: "version" } as const;
    effects.out.push(read.host ? { kind: "host", to: conn, message: bye } : { kind: "phone", to: conn, message: bye });
    return shutSocket(room, conn, effects, "bye");
  }
  if (read.kind === "host") {
    const host = withSocket(room, conn, { ...counted, bad: 0, role: counted.role.kind === "new" ? { kind: "host", ready: false, hostN: 0 } : counted.role });
    if (read.message.t !== "host") return hostFrame(host, conn, read.message, now, effects);
    effects.out.push({ kind: "hash", to: conn, secret: read.message.key, for: { t: "host" } });
    return host;
  }
  const phone = withSocket(room, conn, { ...counted, bad: 0, role: counted.role.kind === "new" ? { kind: "phone", seat: null, n: 0, held: [] } : counted.role });
  return phoneFrame(phone, conn, read.message, now, effects);
}
