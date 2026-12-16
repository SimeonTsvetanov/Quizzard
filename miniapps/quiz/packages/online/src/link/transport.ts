// The socket under "Play online" (online ARCHITECTURE §1 `link/`, §4): one WebSocket to the room, every frame written
// with `wrapFrame` and read back with `readFrame` (anything else is dropped), reconnected with backoff and jitter until
// the room says `bye` or this end closes it. Browser globals live only here; the socket factory and the random source are
// handed in by tests. While open it pings the room; a socket silent after a ping is taken for lost. A page that comes
// back (a phone unlocked) asks it to check at once (`wake`). Used by the host's session; the phone page (ON-06) reuses it.
import { type Direction, KEEPALIVE_EVERY_MS, KEEPALIVE_PING, KEEPALIVE_PONG, KEEPALIVE_WAIT_MS, type Message, type Messages, PROTOCOL, type Received, readFrame, wrapFrame } from "@simeonts/quizzard-quiz-online-core";

/** The part of a browser `WebSocket` the transport uses (a fake in tests). */
export interface SocketLike {
  readonly readyState: number;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

/** Whether the socket is connected (`on`) or lost and being tried again (`away`). */
export type Link = "on" | "away";

/** What the transport tells its owner. */
export interface TransportHandlers<D extends Direction> {
  /** A socket opened: the first frame of the role goes out here (`host { key }`, `back`, `look`). */
  readonly onOpen: () => void;
  /** A frame of the expected direction, checked field by field. */
  readonly onMessage: (received: Received<Messages[D]>) => void;
  /** The link changed; told only on a change. */
  readonly onLink: (link: Link) => void;
}

/** How the transport reads and where its socket comes from. */
export interface TransportOptions<D extends Direction> {
  /** Whose union an incoming frame is read as. */
  readonly direction: D;
  /** The most UTF-8 bytes an incoming frame may have; a longer one is dropped unread. */
  readonly maxBytes: number;
  /** Opens a socket; left out = the browser's `WebSocket`. */
  readonly createSocket?: ((url: string) => SocketLike) | undefined;
  /** Random numbers in [0, 1) for the jitter; left out = `Math.random`. */
  readonly random?: (() => number) | undefined;
}

/** A running transport. */
export interface Transport {
  /**
   * Sends one message in its envelope.
   * @param v - the version to speak: {@link PROTOCOL}, or the room's when it is older
   * @returns `false` when no socket is open (nothing is queued: the owner sends again from the room's picture)
   */
  send(message: Message, v?: number): boolean;
  /** Closes the socket for good: no more reconnects, no more calls to the handlers. */
  close(): void;
  /**
   * Checks the link at once, for a page that comes back (shown again, out of the back/forward cache, online again): a
   * lost socket is opened again now, the backoff started over; an open one is pinged and dropped and opened again when
   * nothing answers within {@link WAKE_WAIT_MS}; one still opening gets the same time to open.
   */
  wake(): void;
}

/** `WebSocket.OPEN`, written out so a fake socket needs no class. */
const OPEN = 1;
/** The first wait before a reconnect, in ms; it doubles with each failed try. */
export const RECONNECT_BASE_MS = 500;
/** The longest wait before a reconnect, in ms (a phone that lost the pub's Wi-Fi tries at least this often). */
export const RECONNECT_CAP_MS = 15_000;
/** The close code a transport closes its own socket with ("normal closure"). */
const NORMAL_CLOSE = 1000;
/**
 * How long a socket has to answer the ping of {@link Transport.wake}, in ms: a room answers a ping at once, so a socket
 * silent this long after the page came back died while it slept (a locked phone's socket often dies quietly).
 */
export const WAKE_WAIT_MS = 3_000;

/**
 * Returns how long to wait before reconnect number `attempt` (from 0): an exponential backoff capped at
 * {@link RECONNECT_CAP_MS}, of which a random half is kept ("equal jitter"), so many phones that lost the same Wi-Fi do
 * not all come back in the same moment.
 * @param attempt - how many tries failed since the socket was last open
 * @param random - a number in [0, 1)
 */
export function reconnectDelay(attempt: number, random: number): number {
  const ceiling = Math.min(RECONNECT_CAP_MS, RECONNECT_BASE_MS * 2 ** Math.min(attempt, 16));
  return Math.round(ceiling / 2 + (ceiling / 2) * random);
}

/** One transport's running state. */
interface Run<D extends Direction> {
  readonly url: string;
  readonly handlers: TransportHandlers<D>;
  readonly options: TransportOptions<D>;
  socket: SocketLike | null;
  timer: ReturnType<typeof setTimeout> | undefined;
  /** The keep-alive's pings while a socket is open. */
  beat: ReturnType<typeof setInterval> | undefined;
  /** Runs out when a ping got no answer in time; cleared by anything that arrives. */
  wait: ReturnType<typeof setTimeout> | undefined;
  /** Failed tries since the socket was last open. */
  attempt: number;
  isStopped: boolean;
  /** The link last told; `null` before the first. */
  link: Link | null;
}

/** Tells the owner of a change of the link (never after the stop). */
function tell<D extends Direction>(run: Run<D>, link: Link): void {
  if (run.link === link || run.isStopped) return;
  run.link = link;
  run.handlers.onLink(link);
}

/** A socket was lost (closed without a `bye` — a reset room closes with 1006 —, silent, or never made): away, retry later. */
function retry<D extends Direction>(run: Run<D>): void {
  quiet(run);
  run.socket = null;
  tell(run, "away");
  if (run.isStopped) return;
  run.timer = setTimeout(() => { connect(run); }, reconnectDelay(run.attempt, (run.options.random ?? Math.random)()));
  run.attempt += 1;
}

/** The transport ends: no reconnect, the socket closed by this end. */
function stop<D extends Direction>(run: Run<D>): void {
  run.isStopped = true;
  clearTimeout(run.timer);
  quiet(run);
  const open = run.socket;
  run.socket = null;
  open?.close(NORMAL_CLOSE);
}

/** Stops the keep-alive of the socket that was open. */
function quiet<D extends Direction>(run: Run<D>): void {
  clearInterval(run.beat);
  clearTimeout(run.wait);
  run.beat = undefined;
  run.wait = undefined;
}

/**
 * Starts the keep-alive of an open socket: a ping every {@link KEEPALIVE_EVERY_MS}; no answer of any kind within
 * {@link KEEPALIVE_WAIT_MS} and the socket is dropped and opened again — on a dead network `close` may never come.
 */
function keepAlive<D extends Direction>(run: Run<D>, socket: SocketLike): void {
  quiet(run);
  run.beat = setInterval(() => {
    if (run.socket !== socket || run.wait !== undefined) return;
    socket.send(KEEPALIVE_PING);
    // `retry` lets go of the socket first, so its late `close` starts no second try.
    run.wait = setTimeout(() => { retry(run); socket.close(NORMAL_CLOSE); }, KEEPALIVE_WAIT_MS);
  }, KEEPALIVE_EVERY_MS);
}

/** One incoming frame: read and checked, or dropped. The pong (and any frame) says the socket is alive. */
function receive<D extends Direction>(run: Run<D>, event: MessageEvent): void {
  if (run.isStopped || typeof event.data !== "string") return;
  clearTimeout(run.wait);
  run.wait = undefined;
  if (event.data === KEEPALIVE_PONG || event.data === KEEPALIVE_PING) return;
  const received = readFrame(event.data, run.options.direction, run.options.maxBytes);
  if (received === null) return;
  // The room's `bye` ends the room for this end (expired, replaced, version): no reconnect could bring it back.
  const isBye = received.message.t === "bye";
  run.handlers.onMessage(received);
  if (isBye) stop(run);
}

/** The socket is let go and a new one opened now, with the backoff started over. */
function renew<D extends Direction>(run: Run<D>): void {
  const old = run.socket;
  quiet(run);
  clearTimeout(run.timer);
  run.socket = null;
  run.attempt = 0;
  if (old !== null) tell(run, "away");
  old?.close(NORMAL_CLOSE);
  connect(run);
}

/** The page came back: see {@link Transport.wake}. */
function wake<D extends Direction>(run: Run<D>): void {
  const socket = run.socket;
  if (run.isStopped) return;
  if (socket === null) {
    renew(run);
    return;
  }
  clearTimeout(run.wait);
  // A socket still opening clears this wait when it opens (`keepAlive`); an open one when anything arrives (`receive`).
  if (socket.readyState === OPEN) socket.send(KEEPALIVE_PING);
  run.wait = setTimeout(() => { if (run.socket === socket) renew(run); }, WAKE_WAIT_MS);
}

/** Opens a socket and wires it. */
function connect<D extends Direction>(run: Run<D>): void {
  run.timer = undefined;
  if (run.isStopped) return;
  let opened: SocketLike;
  try {
    opened = (run.options.createSocket ?? ((address: string): SocketLike => new WebSocket(address)))(run.url);
  } catch {
    // Because a refused address (a CSP block, a bad URL) throws at once: it is tried again like a lost socket.
    retry(run);
    return;
  }
  run.socket = opened;
  opened.onopen = () => {
    run.attempt = 0;
    keepAlive(run, opened);
    tell(run, "on");
    run.handlers.onOpen();
  };
  opened.onmessage = (event) => { receive(run, event); };
  opened.onclose = () => { if (run.socket === opened) retry(run); };
  // An error is always followed by `close`, where the retry happens.
  opened.onerror = () => undefined;
}

/**
 * Opens a socket to `url` and keeps it open: a lost socket is opened again after {@link reconnectDelay}, until a `bye`
 * arrives or {@link Transport.close} is called.
 * @param url - the socket's address (`wss://…/rooms/<pin>/socket`)
 * @param handlers - what to tell the owner
 * @param options - the direction read, its size limit and the injectable socket and random source
 */
export function socketTransport<D extends Direction>(url: string, handlers: TransportHandlers<D>, options: TransportOptions<D>): Transport {
  const run: Run<D> = { url, handlers, options, socket: null, timer: undefined, beat: undefined, wait: undefined, attempt: 0, isStopped: false, link: null };
  connect(run);
  return {
    send(message, v = PROTOCOL) {
      if (run.socket?.readyState !== OPEN) return false;
      run.socket.send(wrapFrame(message, v));
      return true;
    },
    close: () => { stop(run); },
    wake: () => { wake(run); },
  };
}
