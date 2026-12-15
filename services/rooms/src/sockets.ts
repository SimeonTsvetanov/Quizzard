// A room's sockets under the WebSocket Hibernation API (docs/online/ARCHITECTURE.md §4 "Only in a socket's attachment",
// D1): each socket carries an opaque connection id as its one tag and, in its attachment, the id with online-core's
// `Attachment`. The sockets half of `RoomData` lives there, never in SQLite, and is rebuilt from it when the object wakes.
import { KEEPALIVE_PING, KEEPALIVE_PONG } from "@simeonts/quizzard-quiz-online-core";
import type { Attachment, CloseWhy, ConnectionId, RoomData } from "@simeonts/quizzard-quiz-online-core";

/**
 * The keep-alive a client sends and the reply the runtime gives without waking the room (`setWebSocketAutoResponse`).
 * @remarks Raw text, not a protocol frame; the two words are online-core's, the ones the host's and the phone's links send.
 */
export const KEEPALIVE = { ping: KEEPALIVE_PING, pong: KEEPALIVE_PONG } as const;

/** The text handed to the machine for a frame that is not text: it reads as a bad frame, like any other. */
export const NOT_TEXT = "";

/** Close codes by reason: a normal close, or a policy violation (bad frames, flooding, a wrong key). */
const CLOSE_CODES: Readonly<Record<CloseWhy, number>> = { bye: 1000, left: 1000, bad: 1008, rate: 1008, key: 1008 };

/** What a socket's attachment holds: its connection id and the machine's attachment for it. */
export interface Attached {
  readonly conn: ConnectionId;
  readonly attachment: Attachment;
}

const TAG_PREFIX = "c:";

/** Returns a new opaque connection id: random, so it says nothing about who is connected. */
export function newConnection(): ConnectionId {
  return crypto.randomUUID();
}

/**
 * Returns the tag a socket is accepted with: its connection id. Tags are fixed at `acceptWebSocket`, before the first
 * frame tells a host from a phone, so the role and the seat live in the attachment, not in tags.
 * @param conn - the socket's connection id
 */
export function tagOf(conn: ConnectionId): string {
  return `${TAG_PREFIX}${conn}`;
}

function isAttached(value: unknown): value is Attached {
  if (typeof value !== "object" || value === null) return false;
  const conn: unknown = Reflect.get(value, "conn");
  const attachment: unknown = Reflect.get(value, "attachment");
  return typeof conn === "string" && typeof attachment === "object" && attachment !== null;
}

/**
 * Returns a socket's connection id and attachment, or `null` for one that has none yet.
 * @param ws - a socket of this room
 */
export function attachedOf(ws: WebSocket): Attached | null {
  const value: unknown = ws.deserializeAttachment();
  return isAttached(value) ? value : null;
}

/**
 * Rebuilds the sockets half of `RoomData` from the open sockets' attachments, after the object woke. A socket the room
 * already closed may still be listed while its close handshake runs; only open ones count.
 * @param ctx - the room's state
 */
export function socketsOf(ctx: DurableObjectState): Readonly<Record<ConnectionId, Attachment>> {
  const sockets: Record<ConnectionId, Attachment> = {};
  for (const ws of ctx.getWebSockets()) {
    const attached = attachedOf(ws);
    if (attached !== null && ws.readyState === WebSocket.OPEN) sockets[attached.conn] = attached.attachment;
  }
  return sockets;
}

/**
 * Returns the open socket of a connection, if it is still there.
 * @param ctx - the room's state
 * @param conn - the connection id
 */
export function socketOf(ctx: DurableObjectState, conn: ConnectionId): WebSocket | null {
  return ctx.getWebSockets(tagOf(conn)).find((ws) => ws.readyState === WebSocket.OPEN) ?? null;
}

/**
 * Writes back the attachments a step changed (online-core makes a new object for every one it changes), and only those.
 * @param ctx - the room's state
 * @param before - the sockets before the step
 * @param after - the sockets after it
 */
export function saveAttachments(ctx: DurableObjectState, before: RoomData["sockets"], after: RoomData["sockets"]): void {
  for (const [conn, attachment] of Object.entries(after)) {
    if (before[conn] === attachment) continue;
    const attached: Attached = { conn, attachment };
    socketOf(ctx, conn)?.serializeAttachment(attached);
  }
}

/**
 * Sends a frame's text to a socket. A socket that can no longer take one is already closing; its close handler follows.
 * @param ws - the socket
 * @param text - the frame
 */
export function sendTo(ws: WebSocket, text: string): void {
  try {
    ws.send(text);
  } catch {
    // because `send()` throws once a Close frame went either way (Workers WebSockets, "State and error behavior"),
    // and that socket's `closed` event reaches the machine through `webSocketClose` anyway
  }
}

/**
 * Closes a socket from the room's side with the code for its reason. Its attachment is cleared first: the machine has
 * already dropped the socket, so the close handler that runs when the client answers finds nothing to drop again.
 * @param ws - the socket
 * @param why - why the machine closes it
 */
export function closeFor(ws: WebSocket, why: CloseWhy): void {
  ws.serializeAttachment(null);
  ws.close(CLOSE_CODES[why], why);
}

/**
 * Completes the close handshake a client started: hibernatable sockets need the reply even with automatic replies on
 * (Workers WebSockets, "State and error behavior"). Codes that cannot be sent back are answered without one.
 * @param ws - the socket that closed
 * @param code - the client's close code
 */
export function replyToClose(ws: WebSocket, code: number): void {
  const sendable = code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code);
  if (sendable) ws.close(code);
  else ws.close();
}
