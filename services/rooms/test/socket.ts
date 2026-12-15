// A test client for a room's socket (run in workerd): opens the upgrade through the Worker, writes frames as online-core
// writes them, reads the room's frames back with online-core's readers, and waits for the one a test needs.
import { type HostDown, type HostUp, PROTOCOL, type PhoneDown, type PhoneUp, readFrame, wrapFrame } from "@simeonts/quizzard-quiz-online-core";
import { type Sender, openSocket } from "./support.ts";

/** How long a test waits for a frame or a close before it fails with what it got. */
const WAIT_MS = 3_000;
/** The longest a wait sleeps before it looks again, when no frame woke it. */
const TICK_MS = 50;

/** Which way the room's frames to this client are read. */
type Side = "host" | "phone";
type DownOf<S extends Side> = S extends "host" ? HostDown : PhoneDown;
type UpOf<S extends Side> = S extends "host" ? HostUp : PhoneUp;

/** A close as the client saw it. */
export interface Closed {
  readonly code: number;
  readonly reason: string;
}

/** What every client of a test file sent so far: socket upgrades (HTTP requests) and messages (frames, and anything raw). */
export const traffic = { upgrades: 0, frames: 0 };

/** One socket to a room, from the host's or a phone's side. */
export class Client<S extends Side> {
  /** Every frame the room sent, read by the side's reader; `null` for a frame the reader refused. */
  readonly got: (DownOf<S> | null)[] = [];
  /** Raw texts that are not frames (the keep-alive's reply). */
  readonly raw: string[] = [];
  closed: Closed | null = null;
  private readonly ws: WebSocket;
  private readonly side: S;
  private waiters: (() => void)[] = [];
  private seen = 0;

  private constructor(ws: WebSocket, side: S) {
    this.ws = ws;
    this.side = side;
    ws.addEventListener("message", (event) => {
      this.take(event.data);
    });
    ws.addEventListener("close", (event) => {
      this.closed = { code: event.code, reason: event.reason };
      this.wake();
    });
  }

  /**
   * Opens a socket to a room through the Worker.
   * @param pin - the room's PIN
   * @param side - how the room's frames are read
   * @param sender - origin and address
   */
  static async open<S extends Side>(pin: string, side: S, sender: Sender = {}): Promise<Client<S>> {
    traffic.upgrades += 1;
    const response = await openSocket(pin, sender);
    const ws = response.webSocket;
    if (response.status !== 101 || ws === null) throw new Error(`no socket: ${String(response.status)}`);
    ws.accept();
    return new Client(ws, side);
  }

  /**
   * Sends a message in its envelope.
   * @param message - a message of this side
   * @param v - the version written
   */
  send(message: UpOf<S>, v = PROTOCOL): void {
    traffic.frames += 1;
    this.ws.send(wrapFrame(message, v));
  }

  /**
   * Sends anything as it is.
   * @param data - text or bytes
   */
  sendRaw(data: string | ArrayBuffer): void {
    traffic.frames += 1;
    this.ws.send(data);
  }

  /** Closes the socket from the client's side. */
  close(): void {
    this.ws.close(1000, "test");
  }

  /**
   * Waits for the next frame (after the ones already waited for) that matches; frames before it are passed over.
   * @param match - what the test waits for
   */
  async next<T extends DownOf<S>>(match: (message: DownOf<S>) => message is T): Promise<T>;
  async next(match: (message: DownOf<S>) => boolean): Promise<DownOf<S>>;
  async next(match: (message: DownOf<S>) => boolean): Promise<DownOf<S>> {
    const found = await this.until(() => {
      for (let index = this.seen; index < this.got.length; index += 1) {
        const message = this.got[index];
        if (message !== null && message !== undefined && match(message)) return { index, message };
      }
      return null;
    }, "a frame");
    this.seen = found.index + 1;
    return found.message;
  }

  /**
   * Waits for the next frame of a type.
   * @param t - the frame's `t`
   */
  async nextOf<T extends DownOf<S>["t"]>(t: T): Promise<Extract<DownOf<S>, { t: T }>> {
    return this.next((message): message is Extract<DownOf<S>, { t: T }> => message.t === t);
  }

  /** Waits until the room closed the socket. */
  async whenClosed(): Promise<Closed> {
    return this.until(() => this.closed, "a close");
  }

  /** Waits for a raw text that is not a frame. */
  async nextRaw(): Promise<string> {
    return this.until(() => this.raw[0] ?? null, "a raw text");
  }

  private take(data: unknown): void {
    if (typeof data === "string") {
      const read = readFrame(data, this.side === "host" ? "hostDown" : "phoneDown", Number.POSITIVE_INFINITY);
      // because the reader for this side was chosen by `side`, its message is this side's
      if (read === null && !data.startsWith("{")) this.raw.push(data);
      else this.got.push(read === null ? null : (read.message as DownOf<S>));
    }
    this.wake();
  }

  private wake(): void {
    const waiters = this.waiters;
    this.waiters = [];
    for (const wake of waiters) wake();
  }

  // Rounds of at most TICK_MS, not a deadline on the clock: tests move `Date.now` to play with the room's time.
  private async until<T>(check: () => T | null, what: string): Promise<T> {
    for (let round = 0, found = check(); ; round += 1, found = check()) {
      if (found !== null) return found;
      if (round * TICK_MS > WAIT_MS) throw new Error(`waited for ${what}; got ${JSON.stringify(this.got)}, closed ${JSON.stringify(this.closed)}`);
      await new Promise<void>((resolve) => {
        this.waiters.push(resolve);
        setTimeout(resolve, TICK_MS);
      });
    }
  }
}
