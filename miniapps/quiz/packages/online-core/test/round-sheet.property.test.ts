// "Handed in" is true (docs/online/EARLIER-ANSWERS.md A2, §3): 10,000 seeded random games of rounds whose answers stay
// open until the host leaves them — typing on any question shown, clearing, Next, Back, sockets of phones and host
// dropping at any point with what was in flight, both pages reloading, a team joining late. Once a round is left and the
// links are back: (a) the phone, the room and the host hold the same version of every answer; (b) no answer the room
// confirmed is missing; (c) every phone reads "held". With rooms that restart and lose their sockets' memory: (d) a phone
// reads "held" only when the host really has each answer it was told is saved, else it names the ones that are not there.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import {
  EMPTY_ROOM, type FrozenSet, HOST_START, type HostDown, type HostIntent, type HostModel, type HostPicture, type Message, PROTOCOL, type PhoneDown, type PhoneModel, type Received,
  type RoomData, type RoomEvent, type Seat, type Show, hostModel, phoneHandedIn, phoneModel, phonePictureOf, phoneRound, phoneStart, readFrame, receiptFrames, roomStep, wrapFrame,
} from "../src/index.ts";
import { fakeHash, secretOf } from "./room-shell.ts";
import { question, text } from "./round-room.ts";

const GAMES = 10_000;
const SEED = 20_261_227;
const KEY = secretOf("K", 3);

type Rng = () => number;
/** A small seeded random source (mulberry32). */
function rngOf(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

interface Link<D extends Message> { readonly conn: string; readonly up: string[]; readonly down: Received<D>[] }
interface Phone { model: PhoneModel; link: Link<PhoneDown> | null; readonly hero: string }
interface Version { readonly n: number; readonly given: Given | null }

/** The host's device as a plain machine: where it is in the round, what it waits for and which versions it holds. */
interface Host {
  model: HostModel;
  link: Link<HostDown> | null;
  round: number;
  at: number;
  phase: "open" | "locking" | "left";
  /** Where the held move goes; `null` = out of the round. */
  target: number | null;
  asked: ReadonlySet<number>;
  held: ReadonlyMap<string, Version>;
}

class Game {
  room: RoomData = EMPTY_ROOM;
  now = 1_000;
  private conns = 0;
  readonly phones: Phone[];
  readonly host: Host = { model: HOST_START, link: null, round: 1, at: 1, phase: "open", target: null, asked: new Set([1]), held: new Map() };
  /** The newest version the room confirmed, by `seat/question`, of the round being played. */
  readonly confirmed = new Map<string, Version>();
  readonly questions: number;

  constructor(readonly rng: Rng) {
    this.questions = 1 + this.int(5);
    this.phones = Array.from({ length: 1 + this.int(3) }, (_, index) => ({ model: phoneStart(), link: null, hero: `h-${String(index)}` }));
    this.event({ type: "created", keyHash: fakeHash(KEY), lang: "en", v: PROTOCOL });
    this.connectHost();
    this.send({ t: "show", show: this.show() });
  }

  int(below: number): number { return Math.floor(this.rng() * below); }
  get key(): string { return `s${String(this.host.round)}`; }

  private show(): Show {
    if (this.host.phase === "left") return { at: "wait" };
    const earlier = [...this.host.asked].filter((no) => no !== this.host.at).sort((a, b) => a - b).map(question);
    return { at: "question", q: question(this.host.at), clock: { run: true, leftMs: 500 }, round: this.key, soft: true, ...(earlier.length === 0 ? {} : { earlier }) };
  }

  /** One step of the room, its hashes and tokens at once; what it sends waits on each link. */
  event(event: RoomEvent): void {
    const answer = event.type === "frame" ? readFrame(event.text, "phoneUp", 1 << 20)?.message : undefined;
    const stepped = roomStep(this.room, event, this.now);
    this.room = stepped.room;
    for (const out of stepped.out) {
      if (out.kind === "hash") this.event({ type: "hashed", conn: out.to, hash: fakeHash(out.secret), for: out.for });
      if (out.kind === "mint") {
        this.conns += 1;
        const token = secretOf("T", this.conns);
        this.event({ type: "minted", conn: out.to, token, tokenHash: fakeHash(token), for: out.for });
      }
      if (out.kind === "host" && this.host.link?.conn === out.to) this.host.link.down.push({ v: PROTOCOL, message: out.message });
      if (out.kind === "phone") this.toPhone(out.to, out.message, answer?.t === "answer" ? answer : null);
    }
  }

  private toPhone(conn: string, message: PhoneDown, answer: { readonly q: string; readonly n: number; readonly given: Given | null } | null): void {
    const role = this.room.sockets[conn]?.role;
    if (message.t === "saved" && answer !== null && role?.kind === "phone") this.confirmed.set(`${String(role.seat)}/${answer.q}`, { n: answer.n, given: answer.given });
    this.phones.find((phone) => phone.link?.conn === conn)?.link?.down.push({ v: PROTOCOL, message });
  }

  private link<D extends Message>(): Link<D> {
    this.conns += 1;
    const link: Link<D> = { conn: `c${String(this.conns)}`, up: [], down: [] };
    this.event({ type: "opened", conn: link.conn });
    return link;
  }

  // --- phones ---
  phone(phone: Phone, input: Parameters<typeof phoneModel>[1]): void {
    const stepped = phoneModel(phone.model, input, this.now);
    phone.model = stepped.model;
    phone.link?.up.push(...stepped.send.map((message) => wrapFrame(message)));
  }

  connectPhone(phone: Phone): void {
    phone.link = this.link();
    this.phone(phone, { type: "connect" });
  }

  /** The socket goes, with everything in flight both ways; `reload`: the page forgets all but its seat and token. */
  dropPhone(phone: Phone, reload: boolean): void {
    if (phone.link !== null) this.event({ type: "closed", conn: phone.link.conn });
    phone.link = null;
    const { seat, token } = phone.model;
    phone.model = reload ? phoneStart(seat === null || token === null ? null : { seat, token }) : phoneModel(phone.model, { type: "drop" }, this.now).model;
  }

  type(phone: Phone): void {
    if (phone.model.link === "looking" && phone.model.lobby !== null) this.phone(phone, { type: "join", name: "Team", hero: phone.hero });
    const open = [...phone.model.answers, ...phone.model.earlier];
    const picked = open[this.int(open.length)];
    if (picked !== undefined) this.phone(phone, { type: "answer", q: picked.q, given: this.rng() < 0.15 ? null : text(`${picked.q} v${String(this.int(1e6))}`) });
  }

  // --- the host's device ---
  connectHost(): void {
    this.host.link = this.link();
    this.toRoom(hostModel(this.host.model, { type: "connect", key: KEY }));
  }

  dropHost(reload: boolean): void {
    if (this.host.link !== null) this.event({ type: "closed", conn: this.host.link.conn });
    this.host.link = null;
    this.host.model = reload ? HOST_START : hostModel(this.host.model, { type: "drop" }).model;
  }

  private toRoom({ model, send }: ReturnType<typeof hostModel>): void {
    this.host.model = model;
    this.host.link?.up.push(...send.map((message) => wrapFrame(message)));
  }

  private send(intent: HostIntent): void { this.toRoom(hostModel(this.host.model, { type: "send", intent })); }

  private lock(): void { this.send({ t: "lock", q: question(this.host.at).id, ...(this.host.target === null ? { last: true as const } : {}) }); }

  /** Next, Back or out of the round, as the host presses it; it waits for the room's sheet. */
  move(): void {
    if (this.host.phase !== "open" || this.host.model.link !== "on") return;
    const to = this.rng() < 0.25 ? this.host.at - 1 : this.host.at + 1;
    this.host.target = to >= 1 && to <= this.questions && this.rng() < 0.92 ? to : null;
    this.host.phase = "locking";
    this.lock();
  }

  private take(set: FrozenSet): void {
    const { host } = this;
    if (set.round !== this.key || host.phase === "left") return;
    const held = new Map(host.held);
    for (const { q, by, at = {} } of [set, ...(set.more ?? [])]) for (const [seat, n] of Object.entries(at)) held.set(`${seat}/${q}`, { n, given: by[Number(seat)] ?? null });
    host.held = held;
    const isAwaited = host.phase === "locking" && set.q === question(host.at).id && (set.last === true) === (host.target === null);
    if (!isAwaited) return;
    host.phase = host.target === null ? "left" : "open";
    if (host.target !== null) host.at = host.target;
    host.asked = new Set([...host.asked, host.at]);
    this.send({ t: "show", show: this.show() });
    if (host.phase === "left") this.receipts();
  }

  private receipts(): void {
    const have = (seat: Seat) => [...this.host.held].flatMap(([key, { n }]) => (key.startsWith(`${String(seat)}/`) ? [{ q: key.slice(key.indexOf("/") + 1), n }] : []));
    const to = Object.fromEntries(this.host.model.seats.map(({ seat }) => [seat, { round: this.key, have: have(seat) }]));
    for (const frame of receiptFrames(to, this.host.model.n + 1)) this.send({ t: "receipt", to: frame.to });
  }

  /** After a picture: the sheet it holds, then what the room does not show or was not asked, as the session's sync does. */
  private follow(picture: HostPicture): void {
    if (this.host.model.outbox.length > 0) return;
    const before = this.host.phase;
    if (picture.frozen !== undefined) this.take(picture.frozen);
    if (this.host.phase !== before) return;
    const isShown = this.host.phase !== "left" && picture.open?.q === question(this.host.at).id && picture.open.round === this.key;
    if (!isShown) this.send({ t: "show", show: this.show() });
    if (this.host.phase === "locking") this.lock();
    if (this.host.phase === "left") this.receipts();
  }

  private heard(frame: Received<HostDown>): void {
    this.toRoom(hostModel(this.host.model, { type: "down", frame }));
    const { message } = frame;
    if (message.t === "answers") this.take(message);
    if (message.t === "room") this.follow(message.picture);
    if (message.t === "seat" && message.state === "in" && this.host.phase === "left" && this.host.model.link === "on") this.receipts();
  }

  // --- the network ---
  /** One frame of one queue arrives; `false` when nothing is on its way. */
  deliver(pick: number = this.int(1 << 20)): boolean {
    const queues: (() => void)[] = [];
    const { host } = this;
    const up = (link: Link<Message>): void => { if (link.up.length > 0) queues.push(() => { this.event({ type: "frame", conn: link.conn, text: link.up.shift() ?? "" }); }); };
    if (host.link !== null) {
      up(host.link);
      const [frame] = host.link.down;
      if (frame !== undefined) queues.push(() => { host.link?.down.shift(); this.heard(frame); });
    }
    for (const phone of this.phones) {
      if (phone.link === null) continue;
      up(phone.link);
      const [frame] = phone.link.down;
      if (frame !== undefined) queues.push(() => { phone.link?.down.shift(); this.phone(phone, { type: "down", frame }); });
    }
    queues[pick % Math.max(1, queues.length)]?.();
    return queues.length > 0;
  }

  /** Every link is back and nothing is on its way. */
  settle(): void {
    this.now += 20_000;
    if (this.host.link === null) this.connectHost();
    for (const phone of this.phones) if (phone.link === null) this.connectPhone(phone);
    for (let left = 5_000; left > 0 && this.deliver(); left -= 1);
  }

  /** A round's random play, then the way out of it. */
  round(): void {
    for (let left = 15 + this.int(45); left > 0 && this.host.phase !== "left"; left -= 1) this.turn();
    this.settle();
    for (let left = 200; this.host.phase !== "left" && left > 0; left -= 1) {
      this.move();
      this.settle();
    }
  }

  private turn(): void {
    // The time between two frames, so nobody runs into the rate limit.
    this.now += 700;
    const phone = this.phones[this.int(this.phones.length)];
    const dice = this.rng();
    if (dice < 0.55) this.deliver();
    else if (dice < 0.57) this.hostLink();
    else if (dice < 0.67) this.move();
    else if (phone === undefined) return;
    else if (phone.link === null) this.connectPhone(phone);
    else if (dice < 0.71) this.dropPhone(phone, this.rng() < 0.4);
    else this.type(phone);
  }

  private hostLink(): void {
    if (this.host.link === null) this.connectHost();
    else this.dropHost(this.rng() < 0.5);
  }

  /** The next round (or the same one after "Start the game again"): the same questions under a new key. */
  again(): void {
    Object.assign(this.host, { round: this.host.round + 1, at: 1, phase: "open", target: null, asked: new Set([1]), held: new Map() });
    this.confirmed.clear();
    this.send({ t: "show", show: { at: "round", round: { no: 1, of: 1, name: "Again", kind: "standard" } } });
    this.send({ t: "show", show: this.show() });
  }

  /** The room restarts: its rows stay, every socket and what only a socket held is gone, and nobody hears `closed`. */
  restart(): void {
    this.room = { ...this.room, sockets: {} };
    for (const phone of this.phones) {
      phone.link = null;
      phone.model = phoneModel(phone.model, { type: "drop" }, this.now).model;
    }
    this.host.link = null;
    this.host.model = hostModel(this.host.model, { type: "drop" }).model;
  }
}

/** The room's versions of a seat's answers, by question, as its phone's picture has them. */
function inRoom(game: Game, seat: Seat): Readonly<Record<string, Version>> {
  const { room, seats } = game.room.stored;
  const row = seats[seat];
  if (room === null || row === undefined) throw new Error("no such seat");
  const { sheet } = phonePictureOf(game.room, room, row, game.now);
  return Object.fromEntries((sheet?.own ?? []).map(({ q, n = -1, given }) => [q, { n, given }]));
}

function bySeat(versions: ReadonlyMap<string, Version>, seat: Seat): Readonly<Record<string, Version>> {
  return Object.fromEntries([...versions].flatMap(([key, version]) => (key.startsWith(`${String(seat)}/`) ? [[key.slice(key.indexOf("/") + 1), version] as const] : [])));
}

function checkSame(game: Game, where: string): void {
  expect(game.host.phase, `${where}: the round was left`).toBe("left");
  for (const { model } of game.phones) {
    if (model.seat === null) continue;
    const confirmed = Object.fromEntries((model.sheet?.confirmed ?? []).map(({ q, n, given }) => [q, { n, given }]));
    const truth = bySeat(game.confirmed, model.seat);
    expect(inRoom(game, model.seat), `${where}: (b) the room holds what it confirmed`).toEqual(truth);
    expect(confirmed, `${where}: (a) the phone`).toEqual(truth);
    expect(bySeat(game.host.held, model.seat), `${where}: (a) the host`).toEqual(truth);
    const given = Object.values(truth).filter((version) => version.given !== null).length;
    expect(phoneHandedIn(model), `${where}: (c)`).toMatchObject({ state: "held", sent: given, have: given, missing: [] });
    expect(phoneRound(model).every((item) => !item.isOpen && JSON.stringify(item.view?.given ?? null) === JSON.stringify(truth[item.question.id]?.given ?? null)), `${where}: the phone's list`).toBe(true);
  }
}

describe("a round's sheet after any order of show, answer, drop, reconnect, lock and reload", () => {
  it(`(a)–(c) the phone, the room and the host agree in ${String(GAMES)} games`, { timeout: 180_000 }, () => {
    let answers = 0;
    for (let index = 0; index < GAMES; index += 1) {
      const game = new Game(rngOf(SEED + index));
      for (let round = 1; round <= 2; round += 1) {
        if (round > 1) game.again();
        game.round();
        checkSame(game, `game ${String(SEED + index)} round ${String(round)}`);
        answers += game.confirmed.size;
      }
    }
    // The games did type: a property of empty games would prove nothing.
    expect(answers).toBeGreaterThan(GAMES);
  });

  it("(d) a room that restarts can lose an answer it confirmed; the phone then never reads 'held'", { timeout: 60_000 }, () => {
    let lost = 0;
    let stale = 0;
    for (let index = 0; index < GAMES / 5; index += 1) {
      const game = new Game(rngOf(SEED + 50_000 + index));
      const everyone = (): void => {
        game.settle();
        for (const phone of game.phones) game.type(phone);
      };
      // Joining, then a first answer each.
      everyone();
      everyone();
      game.settle();
      // The host's device holds this version from here on; the change after it is what the restart can lose.
      game.move();
      everyone();
      for (let left = game.int(12); left > 0; left -= 1) game.deliver();
      game.restart();
      game.round();
      for (const { model } of game.phones) {
        const mine = model.sheet?.confirmed ?? [];
        const held = bySeat(game.host.held, model.seat ?? 0);
        const gone = mine.filter(({ q, n, given }) => (held[q] === undefined ? given !== null : held[q].n < n)).map(({ q }) => q);
        expect(phoneHandedIn(model), `game ${String(SEED + 50_000 + index)}`).toMatchObject({ state: gone.length === 0 ? "held" : "missing", missing: gone });
        const same = mine.filter(({ q, n }) => held[q]?.n === n);
        expect(same.map(({ q }) => held[q]?.given)).toEqual(same.map(({ given }) => given));
        lost += gone.length;
        stale += gone.filter((q) => held[q] !== undefined).length;
      }
    }
    expect(lost).toBeGreaterThan(20);
    // An older version held in place of the newer one: the reason the receipt compares numbers, not only questions.
    expect(stale).toBeGreaterThan(20);
  });
});
