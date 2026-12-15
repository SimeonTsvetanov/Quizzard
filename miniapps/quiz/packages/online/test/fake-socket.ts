// A stand-in for the browser's WebSocket in the link's and the session's tests: it records what was sent and lets a
// test open it, hand it text and close it (with a code, as a reset room does with 1006).
import type { SocketLike } from "../src/link/index.ts";

/** One fake socket. */
export class FakeSocket implements SocketLike {
  readyState = 0;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  /** Every text this end sent, in order. */
  readonly sent: string[] = [];
  /** The code this end closed with; `undefined` while it did not. */
  closedWith: number | undefined;

  constructor(readonly url: string) {}

  send(data: string): void {
    this.sent.push(data);
  }

  close(code?: number): void {
    this.closedWith = code ?? 1005;
    this.readyState = 3;
  }

  /** The room accepted the socket. */
  open(): void {
    this.readyState = 1;
    this.onopen?.(new Event("open"));
  }

  /** The room sent a text. */
  hear(data: unknown): void {
    this.onmessage?.(new MessageEvent("message", { data }));
  }

  /** The socket was closed from the other end or by the network. */
  drop(code = 1006): void {
    this.readyState = 3;
    // Node has no CloseEvent: an event with its fields is one.
    const event: CloseEvent = Object.assign(new Event("close"), { code, reason: "", wasClean: code === 1000 });
    this.onclose?.(event);
  }
}

/** A socket factory that keeps every socket it made. */
export function socketFactory(): { readonly sockets: FakeSocket[]; readonly create: (url: string) => FakeSocket; last(): FakeSocket } {
  const sockets: FakeSocket[] = [];
  return {
    sockets,
    create: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      return socket;
    },
    last() {
      const socket = sockets.at(-1);
      if (socket === undefined) throw new Error("no socket was made");
      return socket;
    },
  };
}
