// A room for the session's tests, run by online-core's own `roomStep` (the idea of online-core's test/room-shell.ts,
// copied: a package's tests do not reach into another's): `POST /rooms` through a fake fetch, the host's socket as a
// FakeSocket, phones as bare connections. Frames wait in a queue until the test lets them through (`settle`), as they
// would on a network, so nothing answers inside a `send`.
import { EMPTY_ROOM, type HostDown, type HostUp, type Out, PROTOCOL, type PhoneDown, type PhoneUp, type RoomData, type RoomEvent, type RoomState, readFrame, roomStep, wrapFrame } from "@simeonts/quizzard-quiz-online-core";
import type { Fetch } from "../src/link/index.ts";
import { FakeSocket } from "./fake-socket.ts";

/** The room's PIN. */
export const PIN = "123456";
/** The host key the room hands out (of the right shape: 22 base64url characters). */
export const KEY = "K000000000000000000001";

/** A stand-in for SHA-256 (FNV-1a), so the stored hash never is the secret. */
function fakeHash(secret: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < secret.length; index += 1) hash = Math.imul(hash ^ secret.charCodeAt(index), 0x01000193) >>> 0;
  return `h${hash.toString(16).padStart(8, "0")}`;
}

/** The fake room and what the test can do to it. */
export class FakeRoom {
  room: RoomData = EMPTY_ROOM;
  now = 1_000;
  /** Every host socket asked for, in order. */
  readonly sockets: FakeSocket[] = [];
  /** Every frame the host sent, read, in order. */
  readonly fromHost: HostUp[] = [];
  /** How often `POST /rooms` was asked. */
  creates = 0;
  /** A `show` opens an ended room again (the room's rule once a host may leave its final screen). */
  reopens = false;
  /** Every lock reaches the room as a lock of a question it does not have open: acknowledged, never applied nor answered. */
  losesLocks = false;
  /** A room of before the earlier answers: its picture does not say that it can keep a round's sheet. */
  isBeforeSheets = false;
  /** Every frame the room sent a phone, with the phone's connection, in order. */
  readonly toPhones: { readonly to: string; readonly message: PhoneDown }[] = [];
  private readonly conns = new Map<string, FakeSocket>();
  private readonly phones = new Set<string>();
  private readonly queue: (() => void)[] = [];
  private tokens = 0;

  /** `POST /rooms`: creates the room and answers its PIN and key. */
  readonly fetch: Fetch = () => {
    this.creates += 1;
    this.step({ type: "created", keyHash: fakeHash(KEY), lang: "en", v: PROTOCOL });
    return Promise.resolve(new Response(JSON.stringify({ pin: PIN, key: KEY, until: this.now + 3_600_000 }), { status: 201 }));
  };

  /** The socket factory: the room accepts each socket once the queue is let through. */
  readonly createSocket = (url: string): FakeSocket => {
    const socket = new FakeSocket(url);
    const conn = `host${String(this.sockets.length + 1)}`;
    this.sockets.push(socket);
    this.conns.set(conn, socket);
    const send = socket.send.bind(socket);
    socket.send = (data) => {
      send(data);
      const read = readFrame(data, "hostUp", 1 << 20);
      if (read !== null) this.fromHost.push(read.message);
      this.queue.push(() => {
        if (read?.message.t === "show" && this.reopens) this.reopen();
        const text = read?.message.t === "lock" && this.losesLocks ? wrapFrame({ ...read.message, q: "lost" }, read.v) : data;
        this.step({ type: "frame", conn, text });
      });
    };
    this.queue.push(() => {
      socket.open();
      this.step({ type: "opened", conn });
    });
    return socket;
  };

  /** Lets every queued frame through, and what they caused, until nothing is left. */
  settle(): void {
    for (let next = this.queue.shift(); next !== undefined; next = this.queue.shift()) next();
  }

  /** Lets the next `count` queued frames through (each may queue more). */
  letThrough(count: number): void {
    for (let left = count; left > 0; left -= 1) this.queue.shift()?.();
  }

  /** A phone sends frames, on a socket it opens first if it has none. */
  phone(conn: string, ...messages: readonly PhoneUp[]): void {
    if (!this.phones.has(conn)) this.step({ type: "opened", conn });
    this.phones.add(conn);
    for (const message of messages) this.step({ type: "frame", conn, text: wrapFrame(message) });
  }

  /** A phone's socket closes (the page went away). */
  closePhone(conn: string): void {
    this.phones.delete(conn);
    this.step({ type: "closed", conn });
  }

  /** The room restarts: every socket is cut (1006, no `bye`); what it stored stays. */
  reset(): void {
    this.room = { ...this.room, sockets: {} };
    this.phones.clear();
    for (const socket of this.sockets) if (socket.readyState === 1) socket.drop(1006);
  }

  /** Only the host's link is lost (1006): the room sees its socket close, the phones stay in. */
  cutHost(): void {
    for (const [conn, socket] of this.conns) {
      if (socket.readyState !== 1) continue;
      this.step({ type: "closed", conn });
      socket.drop(1006);
    }
  }

  /** The room sends the host's open socket a frame of its own making, after what is queued. */
  toHost(message: HostDown): void {
    const socket = this.sockets.findLast((each) => each.readyState === 1);
    if (socket !== undefined) this.queue.push(() => { socket.hear(wrapFrame(message)); });
  }

  /** The room's state now (`null` before it was created or after it was wiped). */
  get state(): RoomState | null {
    return this.room.stored.room?.state ?? null;
  }

  /** An ended room is idle again. */
  private reopen(): void {
    const row = this.room.stored.room;
    if (row?.state === "ended") this.room = { ...this.room, stored: { ...this.room.stored, room: { ...row, state: "idle" } } };
  }

  /** The host frames of one kind, in order. */
  sent<T extends HostUp["t"]>(t: T): Extract<HostUp, { t: T }>[] {
    return this.fromHost.filter((frame): frame is Extract<HostUp, { t: T }> => frame.t === t);
  }

  private step(event: RoomEvent): void {
    const stepped = roomStep(this.room, event, this.now);
    this.room = stepped.room;
    for (const out of stepped.out) this.deliver(out);
  }

  private deliver(out: Out): void {
    const socket = this.conns.get(out.to);
    switch (out.kind) {
      case "hash":
        this.step({ type: "hashed", conn: out.to, hash: fakeHash(out.secret), for: out.for });
        break;
      case "mint": {
        this.tokens += 1;
        // The stored hash is the token's own, so a phone can come `back` with it (as phone-room.ts does).
        const token = `T${String(this.tokens).padStart(21, "0")}`;
        this.step({ type: "minted", conn: out.to, token, tokenHash: fakeHash(token), for: out.for });
        break;
      }
      case "host":
        if (socket !== undefined) this.queue.push(() => { if (socket.readyState === 1) socket.hear(this.isBeforeSheets ? wrapFrame(out.message).replace(',"sheet":true', "") : wrapFrame(out.message)); });
        break;
      case "close":
        if (socket !== undefined) this.queue.push(() => { if (socket.readyState === 1) socket.drop(1000); });
        break;
      case "phone":
        this.toPhones.push({ to: out.to, message: out.message });
        break;
      default:
        break;
    }
  }
}
