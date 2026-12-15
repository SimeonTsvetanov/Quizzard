// A room socket for the smoke test (scripts/smoke.ts), in Node: opens the upgrade with the site's `Origin` (Node's
// built-in WebSocket, undici, takes `{ headers }` — the Worker refuses an upgrade from any other page), writes frames
// with online-core's `wrapFrame` and reads the room's frames back with its `readFrame`, each wait with a deadline.
import { type HostUp, type Message, type PhoneUp, readFrame, wrapFrame } from "@simeonts/quizzard-quiz-online-core";

/** The page the room accepts (wrangler.jsonc `ORIGINS`); a browser check, so a Node client says it as the site would. */
export const SITE_ORIGIN = "https://quizmage.com";
/** A plain client name, so the address's Browser Integrity Check sees a User-Agent. */
export const USER_AGENT = "quizmage-rooms-smoke";
/** How long one wait (a socket opening, a frame, a close) may take. */
const WAIT_MS = 10_000;

/** The steps of the smoke game, in order: the only words a failure can name. */
export type Step = "create" | "host" | "look" | "join" | "show" | "answer" | "lock" | "end" | "close";

/** A step that failed, and why — statuses, close codes and frame types only, never a PIN, key, token or address. */
export class SmokeError extends Error {
  readonly step: Step;

  /**
   * @param step - the step that failed
   * @param why - what was missing, in words of the smoke scripts
   */
  constructor(step: Step, why: string) {
    super(why);
    this.step = step;
  }
}

/** Frames written and read by every socket of the run: the counts the log may show. */
export const traffic = { sent: 0, received: 0 };

type Side = "host" | "phone";
type UpOf<S extends Side> = S extends "host" ? HostUp : PhoneUp;
/** A frame of type `T`. */
type FrameOf<T extends Message["t"]> = Extract<Message, { t: T }>;

function isType<T extends Message["t"]>(message: Message, t: T): message is FrameOf<T> {
  return message.t === t;
}

/** One socket to a room, from the host's or a phone's side. */
export class RoomSocket<S extends Side> {
  /** The close as this end saw it, once the socket is closed. */
  closed: { readonly code: number; readonly clean: boolean } | null = null;
  private readonly got: Message[] = [];
  private readonly listeners = new Set<() => void>();
  private seen = 0;
  // Plain fields, not parameter properties: Node runs this file by stripping types, which has no parameter properties.
  private readonly ws: WebSocket;
  private readonly side: S;

  private constructor(ws: WebSocket, side: S) {
    this.ws = ws;
    this.side = side;
    ws.addEventListener("message", (event) => {
      if (typeof event.data !== "string") return;
      // The reader of this side only: a frame of another direction or version is not counted as received.
      const read = readFrame(event.data, side === "host" ? "hostDown" : "phoneDown", Number.POSITIVE_INFINITY);
      if (read !== null) {
        traffic.received += 1;
        this.got.push(read.message);
      }
      this.wake();
    });
    ws.addEventListener("close", (event) => {
      this.closed = { code: event.code, clean: event.wasClean };
      this.wake();
    });
  }

  /**
   * Opens a room's socket and waits until it is open.
   * @param base - the room server's address
   * @param pin - the room's PIN
   * @param side - how the room's frames are read
   * @param step - the step named when it does not open
   */
  static async open<S extends Side>(base: URL, pin: string, side: S, step: Step): Promise<RoomSocket<S>> {
    const url = new URL(`/rooms/${pin}/socket`, base);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    const socket = new RoomSocket(new WebSocket(url, { headers: { Origin: SITE_ORIGIN, "User-Agent": USER_AGENT } }), side);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new SmokeError(step, `${side} socket did not open within ${String(WAIT_MS / 1000)} s`));
      }, WAIT_MS);
      socket.ws.addEventListener("open", () => {
        clearTimeout(timer);
        resolve();
      });
      // The WebSocket API does not tell the upgrade's status (403 origin, 429 rate): the Worker's log names which.
      socket.ws.addEventListener("error", () => {
        clearTimeout(timer);
        reject(new SmokeError(step, `${side} socket refused (403 origin or 429 JOIN rate limit: see the Worker's log)`));
      });
    });
    return socket;
  }

  /**
   * Sends a message in its envelope.
   * @param message - a message of this side
   */
  send(message: UpOf<S>): void {
    traffic.sent += 1;
    this.ws.send(wrapFrame(message));
  }

  /**
   * Waits for the next frame of a type (after the ones already waited for) that matches; frames before it are passed over.
   * @param step - the step named on a timeout
   * @param t - the frame's type
   * @param match - a further test of the frame
   */
  async next<T extends Message["t"]>(step: Step, t: T, match: (message: FrameOf<T>) => boolean = () => true): Promise<FrameOf<T>> {
    return this.until(step, `${this.side} "${t}" frame`, () => {
      for (let index = this.seen; index < this.got.length; index += 1) {
        const message = this.got[index];
        if (message !== undefined && isType(message, t) && match(message)) {
          this.seen = index + 1;
          return message;
        }
      }
      return null;
    });
  }

  /**
   * Closes the socket normally and waits until the room has answered the close.
   * @returns whether the close handshake completed
   */
  async close(): Promise<boolean> {
    if (this.closed === null) this.ws.close(1000, "smoke");
    const closed = await this.until("close", `${this.side} socket close`, () => this.closed);
    return closed.clean;
  }

  /** Drops the socket without waiting, after a failed step, so the process can end. */
  abort(): void {
    if (this.closed === null) this.ws.close(1000, "smoke failed");
  }

  private wake(): void {
    for (const listener of [...this.listeners]) listener();
  }

  private until<T>(step: Step, what: string, check: () => T | null): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const look = (): void => {
        const found = check();
        if (found === null) return;
        clearTimeout(timer);
        this.listeners.delete(look);
        resolve(found);
      };
      const timer = setTimeout(() => {
        this.listeners.delete(look);
        reject(new SmokeError(step, `no ${what} within ${String(WAIT_MS / 1000)} s`));
      }, WAIT_MS);
      this.listeners.add(look);
      look();
    });
  }
}
