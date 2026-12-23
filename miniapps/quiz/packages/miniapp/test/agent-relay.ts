// A fake relay for the tests of door B (agent/remote-link.ts, agent/remote.ts): sockets that record what the app sent
// and let a test say what the relay answers, and the two POST routes with answers a test can change.
import { type AppUp, type RelayDown, readFrame, wrapFrame, APP_FRAME_MAX_BYTES } from "@simeonts/quizzard-quiz-agent-link";
import type { SocketLike } from "../src/agent/remote-link.ts";

/** One socket the app opened. */
export class FakeSocket implements SocketLike {
  readyState = 0;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  /** Every text the app sent, in order. */
  readonly sent: string[] = [];
  /** The code the app closed it with, when it did. */
  closedWith: number | null = null;

  constructor(readonly url: string) {}

  send(data: string): void {
    this.sent.push(data);
  }

  close(code?: number): void {
    this.closedWith = code ?? 1005;
    this.readyState = 3;
  }

  /** The connection is made. */
  open(): void {
    this.readyState = 1;
    this.onopen?.(new Event("open"));
  }

  /** The relay says something. */
  say(message: RelayDown, v?: number): void {
    this.text(wrapFrame(message, v));
  }

  /** The relay sends a text as it is. */
  text(data: string): void {
    this.onmessage?.(new MessageEvent("message", { data }));
  }

  /** The connection is lost, or the relay closed it. */
  lose(code = 1006): void {
    this.readyState = 3;
    // Node has no CloseEvent: the link reads nothing of the event.
    this.onclose?.(Object.assign(new Event("close"), { code, reason: "", wasClean: false }));
  }

  /** The frames the app sent, read as the relay reads them (keep-alives and unreadable texts left out). */
  frames(): AppUp[] {
    return this.sent.flatMap((text) => {
      const frame = readFrame(text, "appUp", APP_FRAME_MAX_BYTES);
      return frame === null ? [] : [frame.message];
    });
  }

  /** The app's frames of one kind. */
  framesOf<T extends AppUp["t"]>(t: T): Extract<AppUp, { t: T }>[] {
    return this.frames().filter((frame): frame is Extract<AppUp, { t: T }> => frame.t === t);
  }
}

/** A request the app made of the relay. */
export interface Posted {
  readonly url: string;
  readonly body: { readonly v?: unknown; readonly key?: unknown };
  readonly init: RequestInit;
}

/** The relay as a test sees it. */
export interface FakeRelay {
  readonly origin: string;
  readonly sockets: FakeSocket[];
  readonly posts: Posted[];
  /** The device has a network; yes at first. With none, requests fail and the link waits. */
  online: boolean;
  /** The page is on show; yes at first. */
  visible: boolean;
  /** The answer to `POST /link/code`: a status, or `"ok"` for a fresh code. */
  code: number | "ok";
  /** The answer to `POST /link/forget`: a status. */
  forget: number;
  /** The codes given out, in order. */
  readonly codes: string[];
  /** The relay's clock, in ms. */
  now: number;
  readonly createSocket: (url: string) => SocketLike;
  readonly fetch: (input: string, init: RequestInit) => Promise<Response>;
  /** The newest socket. */
  last(): FakeSocket;
  /** The requests to one route. */
  postsTo(path: string): Posted[];
}

const CODES = ["ABCDEFGH", "JKLMNPQR", "STUVWXYZ", "23456789"];

/** Makes a fake relay at `https://relay.test`. */
export function fakeRelay(): FakeRelay {
  const relay: FakeRelay = {
    origin: "https://relay.test", sockets: [], posts: [], online: true, visible: true, code: "ok", forget: 200, codes: [], now: 1_000_000,
    createSocket(url) {
      const socket = new FakeSocket(url);
      relay.sockets.push(socket);
      return socket;
    },
    fetch(input, init) {
      if (!relay.online) return Promise.reject(new TypeError("Failed to fetch"));
      relay.posts.push({ url: input, body: JSON.parse(typeof init.body === "string" ? init.body : "null") as Posted["body"], init });
      if (input.endsWith("/link/forget")) return Promise.resolve(Response.json({ ok: relay.forget === 200 }, { status: relay.forget }));
      if (relay.code !== "ok") return Promise.resolve(Response.json({ error: "no" }, { status: relay.code }));
      const code = CODES[relay.codes.length % CODES.length] ?? "ABCDEFGH";
      relay.codes.push(code);
      return Promise.resolve(Response.json({ code, until: relay.now + 600_000 }, { status: 201 }));
    },
    last() {
      const socket = relay.sockets.at(-1);
      if (!socket) throw new Error("the app opened no socket");
      return socket;
    },
    postsTo: (path) => relay.posts.filter((post) => post.url === `${relay.origin}${path}`),
  };
  return relay;
}
