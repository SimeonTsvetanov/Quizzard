// A room for the phone page's tests, run by online-core's own `roomStep` (the idea of fake-room.ts, which serves the host's
// session): the phone page's sockets are FakeSockets it asks for, the host is a bare connection the test speaks for. Frames
// wait in a queue until the test lets them through (`settle`), as they would on a network, so nothing answers inside a
// `send`. A ping is answered with a pong without the room, as the Worker's auto-response does; a socket can die quietly
// (`silence`): open on the phone's side, gone on the room's, nothing passing either way.
import { EMPTY_ROOM, type HostUp, KEEPALIVE_PING, KEEPALIVE_PONG, type Out, PROTOCOL, type PhoneDown, type RoomData, type RoomEvent, type Show, roomStep, wrapFrame } from "@simeonts/quizzard-quiz-online-core";
import { FakeSocket } from "./fake-socket.ts";

/** The room's PIN. */
export const ROOM_PIN = "482913";
/** The host key (of the right shape: 22 base64url characters). */
const KEY = "K000000000000000000001";
const HOST = "host";

/** A stand-in for SHA-256 (FNV-1a), so the stored hash never is the secret. */
function fakeHash(secret: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < secret.length; index += 1) hash = Math.imul(hash ^ secret.charCodeAt(index), 0x01000193) >>> 0;
  return `h${hash.toString(16).padStart(8, "0")}`;
}

/** The fake room and what a test can do to it. */
export class PhoneRoom {
  room: RoomData = EMPTY_ROOM;
  now = 1_000;
  /** Every phone socket the pages asked for, in order. */
  readonly sockets: FakeSocket[] = [];
  /** Every frame the phones sent, as text, in order. */
  readonly fromPhones: string[] = [];
  private readonly conns = new Map<string, FakeSocket>();
  /** The sockets that died quietly. */
  private readonly silent = new Set<FakeSocket>();
  private readonly queue: (() => void)[] = [];
  private tokens = 0;
  private hostN = 0;

  /** A room in its lobby, in `lang`, with its host attached. */
  constructor(lang: "en" | "bg" | "de" = "en") {
    this.step({ type: "created", keyHash: fakeHash(KEY), lang, v: PROTOCOL });
    this.step({ type: "opened", conn: HOST });
    this.step({ type: "frame", conn: HOST, text: wrapFrame({ t: "host", key: KEY }) });
  }

  /** The socket factory a page is handed: the room accepts each socket once the queue is let through. */
  readonly createSocket = (url: string): FakeSocket => {
    const socket = new FakeSocket(url);
    const conn = `phone${String(this.sockets.length + 1)}`;
    this.sockets.push(socket);
    this.conns.set(conn, socket);
    const send = socket.send.bind(socket);
    socket.send = (data) => {
      send(data);
      if (this.silent.has(socket)) return;
      if (data === KEEPALIVE_PING) {
        this.queue.push(() => { if (socket.readyState === 1) socket.hear(KEEPALIVE_PONG); });
        return;
      }
      this.fromPhones.push(data);
      this.queue.push(() => { this.step({ type: "frame", conn, text: data }); });
    };
    const close = socket.close.bind(socket);
    socket.close = (code) => {
      close(code);
      this.queue.push(() => { this.step({ type: "closed", conn }); });
    };
    this.queue.push(() => {
      // A socket closed or failed before the room took it never opens (as in a browser).
      if (socket.readyState !== 0) return;
      socket.open();
      this.step({ type: "opened", conn });
    });
    return socket;
  };

  /** Lets every queued frame through, and what they caused, until nothing is left. */
  settle(): void {
    for (let next = this.queue.shift(); next !== undefined; next = this.queue.shift()) next();
  }

  /** The host sends a numbered frame (`show`, `seat`, `end`, …); its running number is filled in. */
  host(message: DistributiveOmit<Exclude<HostUp, { t: "host" }>, "n">): void {
    this.hostN += 1;
    this.step({ type: "frame", conn: HOST, text: wrapFrame({ ...message, n: this.hostN }) });
  }

  /** The host shows something on the phones. */
  show(show: Show): void {
    this.host({ t: "show", show });
  }

  /** The room's alarm at the end of its life: its clock moves past `until`, and the room is wiped. */
  expire(): void {
    this.now = (this.room.stored.room?.until ?? this.now) + 1;
    this.step({ type: "alarm" });
  }

  /** The phone socket number `index` (from 0) is lost: closed by the network, no `bye`. */
  drop(index: number): void {
    const socket = this.sockets[index];
    if (socket === undefined) throw new Error(`no phone socket ${String(index)}`);
    const conn = `phone${String(index + 1)}`;
    socket.drop(1006);
    this.step({ type: "closed", conn });
  }

  /**
   * The phone socket number `index` (from 0) dies quietly, as a locked phone's often does: the room lets it go, the
   * phone's side stays open and hears nothing — not even a pong — and nothing it sends arrives.
   */
  silence(index: number): void {
    const socket = this.sockets[index];
    if (socket === undefined) throw new Error(`no phone socket ${String(index)}`);
    this.silent.add(socket);
    this.step({ type: "closed", conn: `phone${String(index + 1)}` });
  }

  /** The live seats' names and heroes. */
  seats(): { readonly seat: number; readonly name: string; readonly hero: string }[] {
    return Object.values(this.room.stored.seats).filter((seat) => !seat.gone).map(({ seat, name, hero }) => ({ seat, name, hero }));
  }

  /** The frames the phones sent, of one type. */
  sent(t: string): Record<string, unknown>[] {
    return this.fromPhones.map((text) => JSON.parse(text) as Record<string, unknown>).filter((frame) => frame["t"] === t);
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
        const token = `T${String(this.tokens).padStart(21, "0")}`;
        this.step({ type: "minted", conn: out.to, token, tokenHash: fakeHash(token), for: out.for });
        break;
      }
      case "phone":
        if (socket !== undefined) this.toPhone(socket, out.message);
        break;
      case "close":
        if (socket !== undefined) this.queue.push(() => { if (socket.readyState === 1) socket.drop(1000); });
        break;
      case "host":
        break;
    }
  }

  private toPhone(socket: FakeSocket, message: PhoneDown): void {
    this.queue.push(() => { if (socket.readyState === 1 && !this.silent.has(socket)) socket.hear(wrapFrame(message)); });
  }
}

/** `Omit` over each member of a union. */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
