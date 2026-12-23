// The app's socket as the device holds it (device.ts): what it carries through the object's sleep, and the few things
// done to one — a frame sent, a close, a count of the frames the relay asked it for.
import { type AllowedLink, CLOSE, HELLO_WAIT_MS, PROTOCOL, RELAY_FRAME_MAX_BYTES, type RateWindow, type RelayDown, TIMEOUTS_TO_CLOSE, WAITING_SOCKETS_MAX, fitsBytes, readRelayDown, wrapFrame } from "@simeonts/quizzard-quiz-agent-link";
import { log } from "./log.ts";
import { newId } from "./secret.ts";

/** The day's calls of a device: `n` passed on, `lease` more it may pass and `wait` ms they may wait before it asks the desk again. */
export interface Counts {
  readonly day: string;
  readonly n: number;
  readonly lease: number;
  readonly wait: number;
}

/** A device's links of a day: `n` counted, the last of them `at`, and `free` uncounted ones since (an app that reconnects). */
export interface Opened {
  readonly day: string;
  readonly n: number;
  readonly at: number;
  readonly free: number;
  /**
   * The public inbox key of the app's last `hello` that sent one (agent-link `isInboxKey`), kept with the day's links
   * because this value is written at every `hello` anyway: the key costs no row of its own, when kept or when the
   * device's record ends.
   */
  readonly inboxKey?: string;
}

/** What a socket carries through hibernation. */
export interface Attached {
  /** `waiting`: no `hello` yet. `app`: the device's app. */
  readonly role: "waiting" | "app";
  /** The device this object was reached as: a `hello` must hold the key of this hash. */
  readonly device: string;
  readonly frames: RateWindow;
  /** Bad frames in a row. */
  readonly bad: number;
  /** When the socket was accepted, in ms: the oldest waiting one goes first, and each must say `hello` in time. */
  readonly at: number;
  /** Frames taken from this socket, of every kind. */
  readonly got: number;
  /** Frames the relay asked this socket for: a `result` per call, an answer per question, a `drop` per listed sign-in. */
  readonly owed: number;
  /** Calls in a row whose time was up. */
  readonly timeouts: number;
  /** The app's socket only: the day's calls as they stand, so that they outlive the object's sleep without a row written. */
  readonly calls?: Counts;
  /**
   * The app's socket only: when the device looks next at whether its allowed sign-ins' grants still live (device.ts
   * `sift`), in ms. Kept here, not in a row, so that the alarms in between ask the desk nothing.
   */
  readonly check?: number;
}

/**
 * Reads what a socket carries.
 * @param ws - a socket the device accepted
 * @returns `null` for a socket that was ended from this side
 */
export function attachedOf(ws: WebSocket): Attached | null {
  // Safe: only device.ts and this file write an attachment, and they write an `Attached` or null.
  return ws.deserializeAttachment() as Attached | null;
}

/**
 * Sends a frame; a socket that has closed meanwhile is not an error.
 * @param ws - the socket
 * @param message - the frame's message
 */
export function say(ws: WebSocket, message: RelayDown): void {
  try {
    ws.send(wrapFrame(message));
  } catch {
    // Because the socket may have closed since it was looked up: there is no one to tell.
  }
}

/**
 * Closes a socket from this side; it carries nothing from then on.
 * @param ws - the socket
 * @param code - the close code
 * @param reason - the close reason
 */
export function end(ws: WebSocket, code: number, reason: string): void {
  ws.serializeAttachment(null);
  try {
    ws.close(code, reason);
  } catch {
    // Because a socket that is already closed needs no closing.
  }
}

/**
 * Makes room for one more socket that waits for its `hello`: more than a few close the oldest.
 * @param sockets - the device's sockets
 */
export function endOldestWaiting(sockets: readonly WebSocket[]): void {
  const waiting = sockets
    .map((ws) => ({ ws, attached: attachedOf(ws) }))
    .filter((socket) => socket.attached?.role === "waiting")
    .sort((a, b) => (a.attached?.at ?? 0) - (b.attached?.at ?? 0));
  for (const old of waiting.slice(0, Math.max(0, waiting.length - WAITING_SOCKETS_MAX + 1))) end(old.ws, CLOSE.bye, "waiting");
}

/**
 * Ends the sockets that said no `hello` in time.
 * @param sockets - the device's sockets
 * @param now - milliseconds since the epoch
 */
export function endSilent(sockets: readonly WebSocket[], now: number): void {
  for (const ws of sockets) {
    const attached = attachedOf(ws);
    if (attached?.role === "waiting" && now - attached.at >= HELLO_WAIT_MS) end(ws, CLOSE.bye, "hello");
  }
}

/**
 * Counts frames the relay asked a socket for, so that their answers are not taken for a flood.
 * @param ws - the socket
 * @param frames - how many answers it may send for what it was just sent
 */
export function owe(ws: WebSocket, frames: number): void {
  const attached = attachedOf(ws);
  if (attached !== null && frames > 0) ws.serializeAttachment({ ...attached, owed: attached.owed + frames } satisfies Attached);
}

/**
 * Counts a call whose time was up on the app's socket.
 * @param app - the app's socket
 * @returns what the socket carried when this was one too many in a row (the caller ends the link); `null` otherwise
 */
export function countTimeout(app: WebSocket): Attached | null {
  const attached = attachedOf(app);
  if (attached === null) return null;
  if (attached.timeouts + 1 >= TIMEOUTS_TO_CLOSE) return attached;
  app.serializeAttachment({ ...attached, timeouts: attached.timeouts + 1 } satisfies Attached);
  return null;
}

/**
 * Writes a `call` frame with a new id.
 * @param name - the tool's name
 * @param input - the call's input as JSON text
 * @returns `null` when the name or the input cannot be a call
 */
export function callFrame(name: string, input: string): { readonly id: string; readonly text: string } | null {
  if (!fitsBytes(input, RELAY_FRAME_MAX_BYTES)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    // Because an input that is not JSON cannot be a call.
    return null;
  }
  const id = newId();
  const message = readRelayDown({ t: "call", id, name, input: parsed });
  return message === null ? null : { id, text: wrapFrame(message, PROTOCOL) };
}

/**
 * Sends the app the sign-ins the person allowed.
 * @param app - the app's socket
 * @param links - the allowed sign-ins
 */
export function sayLinks(app: WebSocket, links: readonly AllowedLink[]): void {
  say(app, { t: "links", links: [...links] });
  owe(app, links.length);
}

/**
 * A new app socket said `hello`: every other app socket of the device is told that it was replaced, and closed.
 * @param all - the device's sockets
 * @param ws - the one that stays
 */
export function replaceOthers(all: readonly WebSocket[], ws: WebSocket): void {
  for (const other of all) {
    if (other === ws || attachedOf(other)?.role !== "app") continue;
    log("link-replaced");
    say(other, { t: "bye", why: "replaced" });
    end(other, CLOSE.bye, "replaced");
  }
}
