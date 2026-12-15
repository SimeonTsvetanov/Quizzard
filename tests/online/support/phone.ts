import { type Message, type PhoneDown, type PhoneUp, readFrame, wrapFrame } from "../../../miniapps/quiz/packages/online-core/src/index.ts";

// A stand-in phone for the online e2e, in Node (after services/rooms/scripts/smoke-socket.ts): a socket to the local
// room server opened with the page's `Origin` — Node's WebSocket (undici) takes `{ headers }`, and the Worker lets in
// only the pages in ORIGINS (playwright.online.config.ts) —, frames written and read with online-core's own envelope.

/** How long a stand-in phone waits for its socket or a frame, in ms. */
const WAIT_MS = 10_000;

/** Node's WebSocket (undici): its constructor also takes the upgrade's headers, which the DOM lib's type has not. */
type NodeWebSocket = new (url: string, init: { readonly headers: Readonly<Record<string, string>> }) => WebSocket;
// Because this project's types include the DOM lib for the pages, while Node's global WebSocket is undici's.
const NodeSocket = WebSocket as unknown as NodeWebSocket;

/** A frame of the room to a phone, of type `T`. */
export type PhoneFrame<T extends PhoneDown["t"]> = Extract<PhoneDown, { t: T }>;

/** A phone's socket to one room. */
export interface Phone {
  /** Sends a message in its envelope. */
  send(message: PhoneUp): void;
  /** Waits for the next frame of type `t` (after the ones already waited for); frames before it are passed over. */
  next<T extends PhoneDown["t"]>(t: T): Promise<PhoneFrame<T>>;
  /** Closes the socket normally. */
  close(): void;
}

function isType<T extends PhoneDown["t"]>(message: Message, t: T): message is PhoneFrame<T> {
  return message.t === t;
}

/** Resolves once the socket is open; rejects when it is refused or does not open in time. */
function opened(ws: WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { reject(new Error(`phone: no socket within ${String(WAIT_MS)} ms`)); }, WAIT_MS);
    ws.addEventListener("open", () => { clearTimeout(timer); resolve(); });
    // The WebSocket API does not tell the upgrade's status: 403 (origin) or 429 (rate) — the room server's log says which.
    ws.addEventListener("error", () => { clearTimeout(timer); reject(new Error("phone: socket refused (origin or rate limit)")); });
  });
}

/**
 * Opens a stand-in phone's socket to a room and waits until it is open.
 * @param rooms - the room server's origin (`http://localhost:8787`)
 * @param pin - the room's PIN
 * @param origin - the page the room lets in (the e2e app's origin)
 */
export async function openPhone(rooms: string, pin: string, origin: string): Promise<Phone> {
  const ws = new NodeSocket(`${rooms.replace(/^http/, "ws")}/rooms/${pin}/socket`, { headers: { Origin: origin } });
  const got: PhoneDown[] = [];
  const listeners = new Set<() => void>();
  let seen = 0;
  ws.addEventListener("message", (event) => {
    const read = typeof event.data === "string" ? readFrame(event.data, "phoneDown", Number.POSITIVE_INFINITY) : null;
    if (read !== null) got.push(read.message);
    for (const listener of [...listeners]) listener();
  });
  await opened(ws);
  const take = <T extends PhoneDown["t"]>(t: T): PhoneFrame<T> | null => {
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
    send: (message) => { ws.send(wrapFrame(message)); },
    next: (t) => new Promise((resolve, reject) => {
      const look = (): void => {
        const found = take(t);
        if (found === null) return;
        clearTimeout(timer);
        listeners.delete(look);
        resolve(found);
      };
      const timer = setTimeout(() => { listeners.delete(look); reject(new Error(`phone: no "${t}" frame within ${String(WAIT_MS)} ms`)); }, WAIT_MS);
      listeners.add(look);
      look();
    }),
    close: () => { ws.close(1000, "e2e"); },
  };
}
