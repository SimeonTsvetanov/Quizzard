// A room newer than the page (SPEC B5 (b); online ARCHITECTURE §4 "Version (B5)"): such a room writes its `bye version`
// in its own protocol version, which the link's reader drops — it reads only the versions this page speaks (online-core
// `readFrame`). So the page looks at each frame's envelope once more here, for exactly that one message, and learns the
// room's version from it: the one reload asks for it (`?v=`). Pure but for the socket it wraps.
import { ONLINE_MARK, PROTOCOL } from "@simeonts/quizzard-quiz-online-core";
import type { SocketLike } from "../link/index.ts";

/** The longest text read as a newer room's `bye`: the frame is about 60 characters; anything longer is not parsed. */
export const NEWER_BYE_MAX_CHARS = 256;

/**
 * Returns the version of a newer room that said `bye version`, or `null` for any other text (a frame this page speaks,
 * another message, a keep-alive word, not JSON). Never throws.
 * @param data - a socket message's data, as it arrived
 */
export function newerRoomVersion(data: unknown): number | null {
  if (typeof data !== "string" || data.length > NEWER_BYE_MAX_CHARS) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(data);
  } catch {
    // Because a text that is not JSON (the keep-alive's words) is no `bye`.
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const { mark, v, t, why } = raw as Record<string, unknown>;
  const isNewer = typeof v === "number" && Number.isSafeInteger(v) && v > PROTOCOL;
  return mark === ONLINE_MARK && t === "bye" && why === "version" && isNewer ? v : null;
}

/**
 * Wraps a socket so that a newer room's `bye version` is told to `onNewer` — after the link has seen the frame (and
 * dropped it). Everything else passes as it is, both ways.
 * @param socket - the socket the link would use
 * @param onNewer - called with the room's version
 * @returns the socket for the link
 */
export function watchNewerRoom(socket: SocketLike, onNewer: (v: number) => void): SocketLike {
  const watched: SocketLike = {
    get readyState() {
      return socket.readyState;
    },
    onopen: null,
    onmessage: null,
    onclose: null,
    onerror: null,
    send: (data) => { socket.send(data); },
    close: (code, reason) => { socket.close(code, reason); },
  };
  socket.onopen = (event) => { watched.onopen?.(event); };
  socket.onclose = (event) => { watched.onclose?.(event); };
  socket.onerror = (event) => { watched.onerror?.(event); };
  socket.onmessage = (event) => {
    watched.onmessage?.(event);
    const v = newerRoomVersion(event.data);
    if (v !== null) onNewer(v);
  };
  return watched;
}

/**
 * Returns the link's socket factory with every socket watched for a newer room's `bye version`.
 * @param create - the page's factory; left out = the browser's `WebSocket` (as the link's own default)
 * @param onNewer - called with the room's version
 */
export function newerRoomSockets(create: ((url: string) => SocketLike) | undefined, onNewer: (v: number) => void): (url: string) => SocketLike {
  const make = create ?? ((url: string): SocketLike => new WebSocket(url));
  return (url) => watchNewerRoom(make(url), onNewer);
}
