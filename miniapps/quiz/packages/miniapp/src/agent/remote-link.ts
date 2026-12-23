// The wire of door B (agents SPEC §4a "the app's side of door B", PLAN AG-07): one WebSocket from the open creator to
// the relay (services/agents `GET /link`), every frame written and read with agent-link. The first frame is `hello`
// with the device's key and the tools; `welcome` makes the link usable. After it the relay says which assistants the
// person allowed (`links`) and asks about every sign-in that waits for the person's answer (`asking`); the answers go
// back with `allow`, `refuse` and `drop` ({@link answerFrame}). A lost socket is tried again quietly, with a
// backoff, while the page is visible and online; the relay's `bye` ends it for good and says why. While open it pings
// the relay, and a socket silent after a ping is taken for lost. Browser globals are used only as defaults: the tests
// hand in the socket, the clock and the page's state. Nothing here knows the session, the sheet or the storage.
import { APP_FRAME_MAX_BYTES, type AllowedLink, type InboxItem, type JsonObject, KEEPALIVE, type LinkAsk, RELAY_FRAME_MAX_BYTES, RESULT_TEXT_MAX, type Result, SPOKEN_VERSIONS, base64url, readFrame, versionOf, wrapFrame } from "@simeonts/quizzard-quiz-agent-link";
import type { ToolResult } from "@simeonts/quizzard-quiz-agent-tools";
import { DATA_LEFT_OUT } from "./webmcp.ts";

/** The part of a browser `WebSocket` the link uses (a fake in tests). */
export interface SocketLike {
  readonly readyState: number;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

/** `WebSocket.OPEN`, written out so a fake socket needs no class. */
const OPEN = 1;
/** The first wait before a reconnect, in ms; it doubles with each failed try. */
export const RECONNECT_BASE_MS = 1_000;
/** The longest wait before a reconnect, in ms. Every link the relay takes counts against its day, so this end is patient. */
export const RECONNECT_CAP_MS = 60_000;
/** How long a link must have been up, in ms, for the next loss to start the backoff from the beginning. */
export const STABLE_MS = 30_000;
/** How often an open link pings the relay, in ms. */
export const PING_EVERY_MS = 25_000;
/** How long the relay has to answer a ping, in ms, before the socket is taken for lost. */
export const PING_WAIT_MS = 10_000;
/** The same for the ping of {@link RemoteLink.wake}: a page that came back checks at once. */
export const WAKE_WAIT_MS = 3_000;

/** Added in the place of the end of a sentence longer than a frame takes. */
export const TEXT_CUT = "(The answer was cut here: it was too long. Ask for less at a time.)";

/**
 * Returns how long to wait before reconnect number `attempt` (from 0): an exponential backoff capped at
 * {@link RECONNECT_CAP_MS}, of which a random half is kept, so the devices of a relay that restarted do not all come
 * back in the same moment.
 * @param attempt - how many tries failed since the link was last stable
 * @param random - a number in [0, 1)
 */
export function reconnectDelay(attempt: number, random: number): number {
  const ceiling = Math.min(RECONNECT_CAP_MS, RECONNECT_BASE_MS * 2 ** Math.min(attempt, 16));
  return Math.round(ceiling / 2 + (ceiling / 2) * random);
}

/**
 * The address of a device's socket: the relay's origin over WebSocket, with the SHA-256 of the device's key — the key
 * itself travels only inside the `hello` frame, never in an address.
 * @param relay - the relay's origin (`https://agents.quizmage.com`)
 * @param key - the device's key
 */
export async function linkAddress(relay: string, key: string): Promise<string> {
  const hash = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key))));
  return `${relay.replace(/^http/, "ws")}/link?device=${hash}`;
}

/** A frame checked the way the relay will check it: `null` when it would be refused there. */
function sendable(message: Result): string | null {
  try {
    const frame = wrapFrame(message);
    return readFrame(frame, "appUp", APP_FRAME_MAX_BYTES) === null ? null : frame;
  } catch {
    // Because data that is not plain JSON (a cycle, a BigInt) cannot be written: the answer goes without it.
    return null;
  }
}

/**
 * Writes a tool's answer as the `result` frame of a call, inside the link's limits: a sentence longer than a frame
 * takes is cut with a line that says so, and data that would make the frame too large (or is not plain JSON) is left
 * out with a line that says so. Never an oversized frame.
 * @param id - the call's id, as the relay sent it
 * @param result - what the session answered
 */
export function resultFrame(id: string, result: ToolResult): string {
  const fits = (text: string, tail: string): string => (text.length + tail.length + 1 <= RESULT_TEXT_MAX ? `${text}\n${tail}` : `${text.slice(0, RESULT_TEXT_MAX - tail.length - 1)}\n${tail}`);
  const text = result.text.length <= RESULT_TEXT_MAX ? result.text : fits(result.text, TEXT_CUT);
  const plain: Result = { t: "result", id, ok: result.ok, text };
  if (!result.ok || result.data === undefined) return wrapFrame(plain);
  return sendable({ ...plain, data: result.data }) ?? wrapFrame({ ...plain, text: fits(text, DATA_LEFT_OUT) });
}

/**
 * Writes the person's answer about a sign-in: let a waiting one in, refuse it, or end one they let in before.
 * @param t - the answer
 * @param link - the sign-in's id, as the relay named it
 */
export function answerFrame(t: "allow" | "refuse" | "drop", link: string): string {
  return wrapFrame({ t, link });
}

/**
 * Why the relay ended a link for good, as this door knows it. `silent`: the app let three calls in a row run out of
 * time, so the relay stopped waiting for it — tried again only on the person's press or a reload, never by itself.
 */
export type LinkEnd = "version" | "replaced" | "disconnected" | "budget" | "silent";

const ENDS: ReadonlySet<string> = new Set<LinkEnd>(["version", "replaced", "disconnected", "budget", "silent"]);

function isEnd(why: string): why is LinkEnd {
  return ENDS.has(why);
}

/** What the link tells its owner. */
export interface LinkHandlers {
  /** The relay took the `hello`: calls may come. Told again after every reconnect. */
  readonly onWelcome: () => void;
  /**
   * Someone typed this device's code at the sign-in page: that assistant can call no tool until the person answers. Told
   * when it happens and again after every welcome while it waits.
   */
  readonly onAsking: (ask: LinkAsk) => void;
  /** The assistants the person allowed, all of them: told after every welcome and whenever the list changes. */
  readonly onLinks: (links: readonly AllowedLink[]) => void;
  /** The relay took the person's `allow`; `host` is where that assistant's sign-in went back to. */
  readonly onLinked: (host: string) => void;
  /** Run a tool and answer with {@link RemoteLink.send}. */
  readonly onCall: (id: string, name: string, input: JsonObject) => void;
  /** The relay waits no longer for this call's answer. */
  readonly onCancel: (id: string) => void;
  /** Quizzes an assistant made while the app was closed, sealed to this device: told after a welcome when some wait. */
  readonly onInbox: (items: readonly InboxItem[]) => void;
  /** The socket is lost and will be tried again: `offline` when the device has no network, which is waited for. */
  readonly onAway: (why: "lost" | "offline") => void;
  /** The relay ended the link for good, or speaks a version this app does not: nothing is tried again. */
  readonly onBye: (why: LinkEnd) => void;
}

/** Where the link's socket, clock and page state come from; each left out = the browser's own. */
export interface LinkEnv {
  readonly createSocket?: ((url: string) => SocketLike) | undefined;
  /** Random numbers in [0, 1) for the backoff's jitter. */
  readonly random?: (() => number) | undefined;
  readonly now?: (() => number) | undefined;
  /** Whether the device has a network at all. */
  readonly isOnline?: (() => boolean) | undefined;
  /** Whether the page is on show: a hidden page does not try again by itself. */
  readonly isVisible?: (() => boolean) | undefined;
}

/** A running link. */
export interface RemoteLink {
  /** Sends a frame; `false` when no welcomed socket is open (the frame is dropped: the relay has given up its call). */
  send(frame: string): boolean;
  /** The page came back or the network did: a lost link is tried at once, an open one is checked with a ping. */
  wake(): void;
  /** Ends the link from this end: says `bye`, closes the socket, tries nothing again and tells nothing more. */
  close(): void;
}

/** One link's running state. */
interface Run {
  readonly address: string;
  readonly hello: () => string;
  readonly handlers: LinkHandlers;
  readonly env: { readonly [K in keyof LinkEnv]-?: NonNullable<LinkEnv[K]> };
  socket: SocketLike | null;
  /** The wait before the next try. */
  timer: ReturnType<typeof setTimeout> | undefined;
  /** The keep-alive's pings while the link is up. */
  beat: ReturnType<typeof setInterval> | undefined;
  /** Runs out when a ping got no answer in time; cleared by anything that arrives. */
  wait: ReturnType<typeof setTimeout> | undefined;
  /** Failed tries since the link was last stable. */
  attempt: number;
  /** When the relay welcomed the open socket; `null` while it has not. */
  upAt: number | null;
  isStopped: boolean;
}

/** Lets go of the open socket without hearing of it again. */
function drop(run: Run): void {
  clearInterval(run.beat);
  clearTimeout(run.wait);
  run.beat = undefined;
  run.wait = undefined;
  const old = run.socket;
  run.socket = null;
  run.upAt = null;
  if (old === null) return;
  old.onopen = null;
  old.onmessage = null;
  old.onclose = null;
  old.onerror = null;
  try {
    old.close(1000);
  } catch {
    // Because a socket that never opened or is already closed needs no closing.
  }
}

/** The socket is lost (closed, silent or never made): away, and tried again later while the page is on show and online. */
function lost(run: Run): void {
  if (run.isStopped) return;
  if (run.upAt !== null && run.env.now() - run.upAt >= STABLE_MS) run.attempt = 0;
  drop(run);
  clearTimeout(run.timer);
  run.timer = undefined;
  const isOffline = !run.env.isOnline();
  run.handlers.onAway(isOffline ? "offline" : "lost");
  // Offline or hidden: `wake` tries again when the network or the page is back.
  if (isOffline || !run.env.isVisible()) return;
  run.timer = setTimeout(() => { connect(run); }, reconnectDelay(run.attempt, run.env.random()));
  run.attempt += 1;
}

/** The relay ended the link: nothing is tried again. */
function ended(run: Run, why: LinkEnd): void {
  run.isStopped = true;
  clearTimeout(run.timer);
  drop(run);
  run.handlers.onBye(why);
}

/** Pings the relay; a socket silent for `ms` after it is lost. */
function ping(run: Run, ms: number): void {
  const { socket } = run;
  if (socket?.readyState !== OPEN || run.wait !== undefined) return;
  run.wait = setTimeout(() => { lost(run); }, ms);
  socket.send(KEEPALIVE.ping);
}

/** One text off the socket: a keep-alive's answer, or a frame of the relay. */
function heard(run: Run, text: string): void {
  clearTimeout(run.wait);
  run.wait = undefined;
  if (text === KEEPALIVE.pong) return;
  const frame = readFrame(text, "relayDown", RELAY_FRAME_MAX_BYTES);
  if (frame === null) {
    // A relay newer than this app writes in a version this reader drops: the app must update.
    const v = versionOf(text, RELAY_FRAME_MAX_BYTES);
    if (v !== null && !SPOKEN_VERSIONS.includes(v)) ended(run, "version");
    return;
  }
  const { message } = frame;
  if (message.t === "bye") {
    // An ending this app has no words for (a newer relay's) is a lost link: it is tried again, with the backoff.
    if (isEnd(message.why)) ended(run, message.why);
    else lost(run);
  } else if (message.t === "welcome") {
    if (run.upAt !== null) return;
    run.upAt = run.env.now();
    run.beat = setInterval(() => { ping(run, PING_WAIT_MS); }, PING_EVERY_MS);
    run.handlers.onWelcome();
  } else if (run.upAt === null) return; // nothing but `welcome` or `bye` comes before the welcome
  else if (message.t === "asking") run.handlers.onAsking({ link: message.link, host: message.host, name: message.name, verified: message.verified });
  else if (message.t === "links") run.handlers.onLinks(message.links);
  else if (message.t === "linked") run.handlers.onLinked(message.host);
  else if (message.t === "call") run.handlers.onCall(message.id, message.name, message.input);
  else if (message.t === "inbox") run.handlers.onInbox(message.items);
  else run.handlers.onCancel(message.id);
}

/** Opens a socket and says hello on it. */
function connect(run: Run): void {
  clearTimeout(run.timer);
  run.timer = undefined;
  if (run.isStopped || run.socket !== null) return;
  if (!run.env.isOnline()) {
    run.handlers.onAway("offline");
    return;
  }
  let socket: SocketLike;
  try {
    socket = run.env.createSocket(run.address);
  } catch {
    // Because a browser may refuse to make the socket at all (a blocked address): that is a lost link too.
    lost(run);
    return;
  }
  run.socket = socket;
  socket.onopen = () => { if (run.socket === socket) socket.send(run.hello()); };
  socket.onmessage = (event) => { if (run.socket === socket && typeof event.data === "string") heard(run, event.data); };
  socket.onclose = () => { if (run.socket === socket) lost(run); };
  // A failed socket closes too: `onclose` does the work.
  socket.onerror = null;
}

/**
 * Opens the link and keeps it open until {@link RemoteLink.close} or the relay's `bye`.
 * @param address - the socket's address ({@link linkAddress})
 * @param hello - writes the first frame of every socket
 * @param handlers - what the link tells its owner
 * @param env - the socket, the clock and the page's state; the browser's own when left out
 */
export function openLink(address: string, hello: () => string, handlers: LinkHandlers, env: LinkEnv = {}): RemoteLink {
  const run: Run = {
    address, hello, handlers,
    env: {
      createSocket: env.createSocket ?? ((url) => new WebSocket(url)),
      random: env.random ?? Math.random,
      now: env.now ?? Date.now,
      isOnline: env.isOnline ?? (() => navigator.onLine),
      isVisible: env.isVisible ?? (() => document.visibilityState === "visible"),
    },
    socket: null, timer: undefined, beat: undefined, wait: undefined, attempt: 0, upAt: null, isStopped: false,
  };
  connect(run);
  return {
    send(frame) {
      if (run.socket?.readyState !== OPEN || run.upAt === null) return false;
      run.socket.send(frame);
      return true;
    },
    wake() {
      if (run.isStopped) return;
      if (run.socket === null) connect(run);
      else ping(run, WAKE_WAIT_MS);
    },
    close() {
      if (run.isStopped) return;
      run.isStopped = true;
      clearTimeout(run.timer);
      try {
        if (run.socket?.readyState === OPEN) run.socket.send(wrapFrame({ t: "bye" }));
      } catch {
        // Because the socket may have closed in this moment: the relay sees the close instead.
      }
      drop(run);
    },
  };
}
