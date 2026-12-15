import { type HostDown, type HostUp, readFrame, wrapFrame } from "../../../miniapps/quiz/packages/online-core/src/index.ts";

// A stand-in host for the online e2e, in Node (as support/phone.ts is a stand-in phone): a socket to the local room
// server that attaches with the room's host key and sends numbered host frames, after the room's picture told it the
// last number the room applied. The room takes one host: attaching here lets the page's socket go (`bye replaced`).
// For what the host's page cannot do yet — removing a team (the host's lobby, ON-05b).

/** How long the stand-in host waits for its socket or the room's picture, in ms. */
const WAIT_MS = 10_000;

/** Node's WebSocket (undici): its constructor also takes the upgrade's headers, which the DOM lib's type has not. */
type NodeWebSocket = new (url: string, init: { readonly headers: Readonly<Record<string, string>> }) => WebSocket;
// Because this project's types include the DOM lib for the pages, while Node's global WebSocket is undici's.
const NodeSocket = WebSocket as unknown as NodeWebSocket;

/** A host frame without its running number (the stand-in counts). */
type Numbered = Exclude<HostUp, { t: "host" }>;
type Unnumbered = Numbered extends infer M ? (M extends Numbered ? Omit<M, "n"> : never) : never;

/** The stand-in host. */
export interface HostSocket {
  /** Sends a host frame with the next running number. */
  send(message: Unnumbered): void;
  /** Closes the socket normally. */
  close(): void;
}

/**
 * Attaches a stand-in host to a room: opens a socket, sends `host { key }`, waits for the room's picture.
 * @param rooms - the room server's origin (`http://localhost:8787`)
 * @param pin - the room's PIN
 * @param key - the room's host key (the host's saved game has it)
 * @param origin - the page the room lets in (the e2e app's origin)
 */
export async function attachHost(rooms: string, pin: string, key: string, origin: string): Promise<HostSocket> {
  const ws = new NodeSocket(`${rooms.replace(/^http/, "ws")}/rooms/${pin}/socket`, { headers: { Origin: origin } });
  const picture = new Promise<Extract<HostDown, { t: "room" }>>((resolve, reject) => {
    const timer = setTimeout(() => { reject(new Error(`host: no room picture within ${String(WAIT_MS)} ms`)); }, WAIT_MS);
    ws.addEventListener("open", () => { ws.send(wrapFrame({ t: "host", key })); });
    ws.addEventListener("error", () => { clearTimeout(timer); reject(new Error("host: socket refused (origin or rate limit)")); });
    ws.addEventListener("message", (event) => {
      const read = typeof event.data === "string" ? readFrame(event.data, "hostDown", Number.POSITIVE_INFINITY) : null;
      if (read?.message.t !== "room") return;
      clearTimeout(timer);
      resolve(read.message);
    });
  });
  let n = (await picture).picture.hostN;
  return {
    send: (message) => {
      n += 1;
      ws.send(wrapFrame({ ...message, n }));
    },
    close: () => { ws.close(1000, "e2e"); },
  };
}
