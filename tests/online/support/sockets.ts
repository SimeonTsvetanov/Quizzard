import type { Page } from "@playwright/test";
import { type Direction, type Messages, type Received, readFrame } from "../../../miniapps/quiz/packages/online-core/src/index.ts";

// Every socket the page opens, with every frame it sends and gets, recorded from the moment the socket exists: a frame
// that arrives before a test step starts waiting (the room answers `host { key }` within milliseconds) is never missed.
// Frames are read with online-core's own reader, so an envelope or version the protocol would drop counts as nothing.

/** One socket of the page and its frames, as text, in order. */
export interface SocketLog {
  readonly url: string;
  readonly sent: string[];
  readonly received: string[];
}

/**
 * Starts recording the page's sockets; call it before the page opens any.
 * @param page - the page
 * @returns the list, filled as sockets open and frames pass
 */
export function recordSockets(page: Page): readonly SocketLog[] {
  const logs: SocketLog[] = [];
  page.on("websocket", (socket) => {
    const log: SocketLog = { url: socket.url(), sent: [], received: [] };
    logs.push(log);
    socket.on("framesent", (frame) => { log.sent.push(String(frame.payload)); });
    socket.on("framereceived", (frame) => { log.received.push(String(frame.payload)); });
  });
  return logs;
}

/**
 * Returns the frames of one direction that the protocol reads, in order; keep-alive words and anything else are left out.
 * @param texts - a socket's sent or received frames
 * @param direction - whose union they are read as
 */
export function framesOf<D extends Direction>(texts: readonly string[], direction: D): Received<Messages[D]>[] {
  return texts.flatMap((text) => {
    const read = readFrame(text, direction, Number.POSITIVE_INFINITY);
    return read === null ? [] : [read];
  });
}

/**
 * Returns the sockets that went to one room, in the order they opened.
 * @param logs - from {@link recordSockets}
 * @param pin - the room's PIN
 */
export function roomSockets(logs: readonly SocketLog[], pin: string): SocketLog[] {
  return logs.filter((log) => log.url.endsWith(`/rooms/${pin}/socket`));
}
