import { type HostDown, type HostUp, type Lang, PROTOCOL, readFrame, wrapFrame } from "../../../miniapps/quiz/packages/online-core/src/index.ts";

// A stand-in host for the online e2e, in Node (as support/phone.ts is a stand-in phone): a socket to the local room
// server that attaches with the room's host key and sends numbered host frames, after the room's picture told it the
// last number the room applied. The room takes one host: attaching here lets the page's socket go (`bye replaced`).
// For what the host's page cannot do yet — removing a team (the host's lobby, ON-05b) — and for the phone's specs, which
// show questions, lock them and send results frame by frame (`standInRoom`), reading what the room sends back (`next`).

/** How long the stand-in host waits for its socket or the room's picture, in ms. */
const WAIT_MS = 10_000;

/** Node's WebSocket (undici): its constructor also takes the upgrade's headers, which the DOM lib's type has not. */
type NodeWebSocket = new (url: string, init: { readonly headers: Readonly<Record<string, string>> }) => WebSocket;
// Because this project's types include the DOM lib for the pages, while Node's global WebSocket is undici's.
const NodeSocket = WebSocket as unknown as NodeWebSocket;

/** A host frame without its running number (the stand-in counts). */
type Numbered = Exclude<HostUp, { t: "host" }>;
type Unnumbered = Numbered extends infer M ? (M extends Numbered ? Omit<M, "n"> : never) : never;

/** A frame of the room to the host, of type `T`. */
export type HostFrame<T extends HostDown["t"]> = Extract<HostDown, { t: T }>;

function isType<T extends HostDown["t"]>(message: HostDown, t: T): message is HostFrame<T> {
  return message.t === t;
}

/** The stand-in host. */
export interface HostSocket {
  /** Sends a host frame with the next running number. */
  send(message: Unnumbered): void;
  /** Waits for the next frame of type `t` the room sent after the picture (after the ones already waited for). */
  next<T extends HostDown["t"]>(t: T): Promise<HostFrame<T>>;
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
  const got: HostDown[] = [];
  const listeners = new Set<() => void>();
  ws.addEventListener("message", (event) => {
    const read = typeof event.data === "string" ? readFrame(event.data, "hostDown", Number.POSITIVE_INFINITY) : null;
    if (read !== null) got.push(read.message);
    for (const listener of [...listeners]) listener();
  });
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
  let seen = got.length;
  const take = <T extends HostDown["t"]>(t: T): HostFrame<T> | null => {
    for (let index = seen; index < got.length; index += 1) {
      const message = got[index];
      if (message !== undefined && isType(message, t)) {
        seen = index + 1;
        return message;
      }
    }
    return null;
  };
  return {
    send: (message) => {
      n += 1;
      ws.send(wrapFrame({ ...message, n }));
    },
    next: (t) => new Promise((resolve, reject) => {
      const look = (): void => {
        const found = take(t);
        if (found === null) return;
        clearTimeout(timer);
        listeners.delete(look);
        resolve(found);
      };
      const timer = setTimeout(() => { listeners.delete(look); reject(new Error(`host: no "${t}" frame within ${String(WAIT_MS)} ms`)); }, WAIT_MS);
      listeners.add(look);
      look();
    }),
    close: () => { ws.close(1000, "e2e"); },
  };
}

/**
 * Opens a room as the host's page does (`POST /rooms` in the room's language) and attaches a stand-in host to it: for
 * the phone's specs, which play the host's part frame by frame.
 * @param rooms - the room server's origin
 * @param origin - the page the room lets in (the e2e app's origin)
 * @param lang - the room's language: the phones speak it
 */
export async function standInRoom(rooms: string, origin: string, lang: Lang): Promise<{ readonly pin: string; readonly key: string; readonly host: HostSocket }> {
  const response = await fetch(`${rooms}/rooms`, { method: "POST", body: JSON.stringify({ v: PROTOCOL, lang }), headers: { Origin: origin } });
  if (response.status !== 201) throw new Error(`host: no room (${String(response.status)})`);
  const { pin, key } = (await response.json()) as { pin: string; key: string };
  return { pin, key, host: await attachHost(rooms, pin, key, origin) };
}
