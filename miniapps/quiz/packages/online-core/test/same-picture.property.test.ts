// The "same picture" property (SPEC B4, ARCHITECTURE §8 row ON-02): seeded random games of joining, typing, showing,
// locking, results, renames and removals, sockets dropping at any point (a drop loses the tail of each direction),
// pages reloading, a second phone claiming a seat, secrets hashed and drawn late, and time running past deadlines.
// Every frame goes through `wrapFrame` and the readers, as on a real socket. After every step: (a) "saved" only for
// what the room holds; (b) the host's frozen set is the room's and every final phone shows its frozen answer; (c) only
// answers confirmed in time are frozen; (d) a client with nothing in flight equals a client built from the room's whole
// picture now, reconnected or not; (e) a phone never gets another seat's answer; (f) no raw secret in the room's data.
// Some screens ask several questions at once (a Golden pyramid's `more`, ON-07b): phones answer those too — the phone
// model knows only the first, so its frame is pointed at another question on show — and (c) holds for each of them.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import {
  EMPTY_ROOM,
  HOST_START,
  type HostDown,
  type HostIntent,
  type HostModel,
  type HostUp,
  type Message,
  type PhoneDown,
  type PhoneModel,
  type PhoneQuestion,
  type PhoneUp,
  PROTOCOL,
  type Received,
  type RoomData,
  type RoomEvent,
  type RoomRow,
  type Seat,
  type Show,
  hostModel,
  hostPictureOf,
  phoneAnswerView,
  phoneModel,
  phonePictureOf,
  phoneStart,
  readFrame,
  roomStep,
  rowsWritten,
  wrapFrame,
} from "../src/index.ts";
import { heldOf, openQ } from "../src/room-view.ts";
import { fakeHash, secretOf } from "./room-shell.ts";

/** How many random games the property plays (ARCHITECTURE §8: 10,000). */
const GAMES = 10_000;
/** The seed of the first game; game `i` uses `SEED + i`, printed when it fails. */
const SEED = 20_261_215;
const KEY = secretOf("K", 7);
/** As many heroes as seats (HERO_COUNT), so every phone can join; the room refuses a taken one while free ones are left. */
const HEROES = Array.from({ length: 13 }, (_, index) => `h-${String(index)}`);
const NAMES = ["Lions", "Lions", "Tigers", "  ", "Owls"];
// The test's report: the package's types know no host (no DOM, no Node), so the one function used is declared here.
declare const console: { warn: (message: string) => void };

const TOKEN_CHARACTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** A small seeded random source (mulberry32). */
interface Rng {
  next(): number;
  int(below: number): number;
  chance(p: number): boolean;
  pick<T>(items: readonly T[]): T;
}

function rngOf(seed: number): Rng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const rng: Rng = {
    next,
    int: (below) => Math.floor(next() * below),
    chance: (p) => next() < p,
    pick: (items) => {
      const item = items[Math.floor(next() * items.length)];
      if (item === undefined) throw new Error("pick from nothing");
      return item;
    },
  };
  return rng;
}

interface Link<D extends Message> {
  readonly conn: string;
  up: string[];
  down: Received<D>[];
  /** The room closed it: what it sent first still arrives, nothing more goes up. */
  closing: boolean;
}

interface Phone {
  readonly id: number;
  model: PhoneModel;
  link: Link<PhoneDown> | null;
}

interface Host {
  model: HostModel;
  link: Link<HostDown> | null;
}

type ScriptItem = HostIntent | { readonly t: "rename" } | { readonly t: "remove" } | { readonly t: "results" };

interface Sim {
  readonly rng: Rng;
  room: RoomData;
  now: number;
  conns: number;
  readonly phones: Phone[];
  readonly host: Host;
  /** The shell's work in flight: hashes, drawn tokens, and closes of sockets left behind by a reload. */
  readonly tasks: RoomEvent[];
  readonly secrets: string[];
  /** Which seat typed an answer with this marker. */
  readonly markers: Map<string, Seat>;
  /** The last answer the room confirmed per seat and question (`seat/q`), from its own `saved` frames. */
  readonly confirmed: Map<string, { readonly opening: number; readonly given: Given | null }>;
  readonly script: ScriptItem[];
  readonly rows: number[];
  steps: number;
}

const QUESTION_KINDS: readonly ((no: number) => PhoneQuestion)[] = [
  (no) => ({ id: `q${String(no)}`, no, of: 9, text: "Open", type: "open" }),
  (no) => ({ id: `q${String(no)}`, no, of: 9, text: "Pick", type: "choice", options: [{ id: "a", text: "A" }, { id: "b", text: "B" }, { id: "c", text: "C" }] }),
  (no) => ({ id: `q${String(no)}`, no, of: 9, text: "List", type: "list", asks: 3 }),
  (no) => ({ id: `q${String(no)}`, no, of: 9, text: "Digit", type: "digit" }),
  (no) => ({ id: `q${String(no)}`, no, of: 9, text: "True?", type: "trueFalse" }),
  (no) => ({ id: `q${String(no)}`, no, of: 9, text: "How many?", type: "number", unit: "km" }),
];

/** The other questions of a screen that asks several at once (a Golden pyramid's), beside `q`. */
function moreOf(q: PhoneQuestion, count: number): PhoneQuestion[] {
  return Array.from({ length: count }, (_, index) => ({ id: `${q.id}m${String(index)}`, no: q.no, of: 9, text: "More", type: "list", asks: index + 2 }));
}

/** The host's evening: a question after another, each shown (maybe its clock changed), locked, its results sent. */
function scriptOf(rng: Rng): ScriptItem[] {
  const script: ScriptItem[] = [{ t: "show", show: { at: "wait" } }];
  const count = 1 + rng.int(4);
  for (let no = 1; no <= count; no += 1) {
    const q = rng.pick(QUESTION_KINDS)(rng.chance(0.1) && no > 1 ? 1 : no);
    const clock = rng.chance(0.75) ? { run: rng.chance(0.85), leftMs: 1_000 + rng.int(9_000) } : null;
    const more = rng.chance(0.3) ? moreOf(q, 1 + rng.int(3)) : [];
    const shown = { at: "question" as const, q, ...(more.length === 0 ? {} : { more }) };
    script.push({ t: "show", show: { ...shown, clock } });
    if (rng.chance(0.25)) script.push({ t: "show", show: { ...shown, clock: { run: true, leftMs: 500 + rng.int(4_000) } } });
    if (rng.chance(0.1)) script.push({ t: "remove" });
    if (rng.chance(0.15)) script.push({ t: "rename" });
    script.push({ t: "lock", q: q.id }, { t: "results" }, { t: "show", show: { at: "wait" } });
  }
  script.push({ t: "end" });
  return script;
}

function newSim(seed: number): Sim {
  const rng = rngOf(seed);
  const sim: Sim = { rng, room: EMPTY_ROOM, now: 1_000, conns: 0, phones: [], host: { model: HOST_START, link: null }, tasks: [], secrets: [KEY], markers: new Map(), confirmed: new Map(), script: scriptOf(rng), rows: [], steps: 0 };
  roomEvent(sim, { type: "created", keyHash: fakeHash(KEY), lang: "en", v: PROTOCOL });
  const phones = 1 + rng.int(6);
  for (let id = 0; id < phones; id += 1) sim.phones.push({ id, model: phoneStart(), link: null });
  return sim;
}

const versionOf = (sim: Sim): number => sim.room.stored.room?.v ?? PROTOCOL;

function newLink<D extends Message>(sim: Sim): Link<D> {
  sim.conns += 1;
  const link: Link<D> = { conn: `c${String(sim.conns)}`, up: [], down: [], closing: false };
  roomEvent(sim, { type: "opened", conn: link.conn });
  return link;
}

/** The phone a socket belongs to. */
const phoneOn = (sim: Sim, conn: string): Phone | undefined => sim.phones.find((phone) => phone.link?.conn === conn);

/** Runs one room step as the Durable Object would, checks it, and routes what came out. */
function roomEvent(sim: Sim, event: RoomEvent): void {
  const before = sim.room.stored.room;
  const answer = event.type === "frame" ? readFrame(event.text, "phoneUp", Number.POSITIVE_INFINITY)?.message : undefined;
  const stepped = roomStep(sim.room, event, sim.now);
  sim.room = stepped.room;
  sim.rows.push(rowsWritten(stepped.store));
  const stored = JSON.stringify(stepped.room);
  for (const secret of sim.secrets) expect(stored, "(f) a raw secret in the room's data").not.toContain(secret);
  for (const out of stepped.out) {
    if (out.kind === "host") (sim.host.link?.conn === out.to ? sim.host.link.down : []).push({ v: versionOf(sim), message: out.message });
    if (out.kind === "phone") {
      checkNoOtherAnswer(sim, out.to, out.message);
      if (out.message.t === "saved" && answer?.t === "answer") confirm(sim, before, out.to, answer.q, answer.given);
      phoneOn(sim, out.to)?.link?.down.push({ v: versionOf(sim), message: out.message });
    }
    if (out.kind === "close") closeLink(sim, out.to);
    if (out.kind === "hash") sim.tasks.push({ type: "hashed", conn: out.to, hash: fakeHash(out.secret), for: out.for });
    if (out.kind === "mint") {
      const token = Array.from({ length: 22 }, () => TOKEN_CHARACTERS.charAt(sim.rng.int(TOKEN_CHARACTERS.length))).join("");
      sim.secrets.push(token);
      sim.tasks.push({ type: "minted", conn: out.to, token, tokenHash: fakeHash(token), for: out.for });
    }
  }
  checkLock(sim, before);
}

function closeLink(sim: Sim, conn: string): void {
  const link = sim.host.link?.conn === conn ? sim.host.link : phoneOn(sim, conn)?.link;
  if (link === undefined || link === null) return;
  link.closing = true;
  link.up = [];
}

/** (e): every answer marker in a frame to a phone was typed on the seat that socket holds. */
function checkNoOtherAnswer(sim: Sim, conn: string, message: PhoneDown): void {
  const role = sim.room.sockets[conn]?.role;
  const seat = role?.kind === "phone" ? role.seat : null;
  for (const marker of JSON.stringify(message).match(/#p\d+-\d+#/g) ?? []) expect(sim.markers.get(marker), "(e) another seat's answer").toBe(seat);
}

/** (c): a `saved` only while the question is open and in time; remembered as the seat's confirmed answer. */
function confirm(sim: Sim, row: RoomRow | null, conn: string, q: string, given: Given | null): void {
  const role = sim.room.sockets[conn]?.role;
  expect(row?.state, "(c) saved while not open").toBe("open");
  if (row === null || role?.kind !== "phone" || role.seat === null) throw new Error("saved for no seat");
  expect(row.ends === null || sim.now <= row.ends, "(c) saved after the deadline").toBe(true);
  sim.confirmed.set(`${String(role.seat)}/${q}`, { opening: row.opening, given });
}

/** (b), (c): at a lock the frozen set of each question on show is exactly each seat's last confirmed answer to it of this opening (none cleared). */
function checkLock(sim: Sim, before: RoomRow | null): void {
  const row = sim.room.stored.room;
  if (row === null || before?.state !== "open" || row.state !== "locked" || row.frozen === null) return;
  for (const frozen of [row.frozen, ...(row.frozen.more ?? [])]) {
    const expected: Record<Seat, Given> = {};
    for (const seat of Object.values(sim.room.stored.seats)) {
      const confirmed = sim.confirmed.get(`${String(seat.seat)}/${frozen.q}`);
      if (!seat.gone && confirmed?.opening === row.opening && confirmed.given !== null) expected[seat.seat] = confirmed.given;
    }
    expect(frozen.by, `(c) the frozen set of ${frozen.q} is not the confirmed answers`).toEqual(expected);
  }
  const shown = before.show.at === "question" ? [before.show.q, ...(before.show.more ?? [])].map((question) => question.id) : [];
  expect([row.frozen, ...(row.frozen.more ?? [])].map((frozen) => frozen.q), "(c) the lock froze other questions than those on show").toEqual(shown);
}

function sendUp(link: Link<Message> | null, messages: readonly (PhoneUp | HostUp)[], v: number): void {
  if (link === null || link.closing) return;
  for (const message of messages) link.up.push(wrapFrame(message, v));
}

function phoneInput(sim: Sim, phone: Phone, input: Parameters<typeof phoneModel>[1]): void {
  const stepped = phoneModel(phone.model, input, sim.now);
  phone.model = stepped.model;
  sendUp(phone.link, stepped.send, phone.model.speak);
}

function hostInput(sim: Sim, input: Parameters<typeof hostModel>[1]): void {
  const stepped = hostModel(sim.host.model, input);
  sim.host.model = stepped.model;
  sendUp(sim.host.link, stepped.send, PROTOCOL);
}

/** An answer of the question's type — now and then of another shape, or cleared — marked with its phone. */
function randomGiven(sim: Sim, phone: Phone, question: PhoneQuestion): Given | null {
  const { rng } = sim;
  const marker = `#p${String(phone.id)}-${String(rng.int(1e6))}#`;
  if (phone.model.seat !== null) sim.markers.set(marker, phone.model.seat);
  if (rng.chance(0.08)) return null;
  if (rng.chance(0.05)) return { type: "open", text: marker };
  switch (question.type) {
    case "choice":
      return { type: "choice", picked: rng.chance(0.05) ? ["zz"] : [rng.pick(["a", "b", "c"])] };
    case "list":
      return { type: "list", items: Array.from({ length: 1 + rng.int((question.asks ?? 1) + 1) }, () => marker) };
    case "digit":
      return { type: "digit", digit: rng.int(10) };
    case "trueFalse":
      return { type: "trueFalse", value: rng.chance(0.5) };
    case "open":
    case "number":
      return { type: question.type, text: marker };
  }
}

/**
 * A phone answers a question on show: the first through its model, or — on a screen of several — now and then another
 * one, by pointing the model's frame at that question (its running number stays the model's).
 */
function answerOnShow(sim: Sim, phone: Phone, show: Extract<Show, { at: "question" }>): void {
  const other = (show.more ?? []).length > 0 && sim.rng.chance(0.5) ? sim.rng.pick(show.more ?? []) : null;
  if (other === null) {
    phoneInput(sim, phone, { type: "answer", given: randomGiven(sim, phone, show.q) });
    return;
  }
  const given = randomGiven(sim, phone, other);
  const stepped = phoneModel(phone.model, { type: "answer", given }, sim.now);
  phone.model = stepped.model;
  sendUp(phone.link, stepped.send.map((message) => (message.t === "answer" ? { ...message, q: other.id, given } : message)), phone.model.speak);
}

function connectPhone(sim: Sim, phone: Phone): void {
  if (phone.link !== null || phone.model.link === "gone") return;
  phone.link = newLink(sim);
  phoneInput(sim, phone, { type: "connect" });
}

function deliverToPhone(sim: Sim, phone: Phone): void {
  const link = phone.link;
  const frame = link?.down.shift();
  if (link === null || frame === undefined) return;
  phoneInput(sim, phone, { type: "down", frame });
  const { lobby } = phone.model;
  if (phone.model.link === "looking" && lobby !== null && phone.model.seat === null) {
    const free = HEROES.filter((hero) => !lobby.taken.includes(hero));
    const hero = free.length > 0 && sim.rng.chance(0.85) ? sim.rng.pick(free) : sim.rng.pick(HEROES);
    phoneInput(sim, phone, { type: "join", name: sim.rng.pick(NAMES), hero });
  }
}

/** A socket breaks: a part of what each side sent arrives, the rest is lost; then both sides see it closed. */
function dropLink<D extends Message>(sim: Sim, link: Link<D>, deliver: (frame: Received<D>) => void): void {
  const ups = link.closing ? 0 : sim.rng.int(link.up.length + 1);
  for (const text of link.up.splice(0, ups)) roomEvent(sim, { type: "frame", conn: link.conn, text });
  for (const frame of link.down.splice(0, sim.rng.int(link.down.length + 1))) deliver(frame);
  link.up = [];
  link.down = [];
}

function dropPhone(sim: Sim, phone: Phone, reload: boolean): void {
  const link = phone.link;
  if (link === null) return;
  dropLink(sim, link, (frame) => {
    phoneInput(sim, phone, { type: "down", frame });
  });
  phone.link = null;
  phoneInput(sim, phone, { type: "drop" });
  // A reload: the page starts again from what it kept (seat and token); the room may see the old socket close late.
  if (reload) phone.model = { ...phoneStart(phone.model.seat === null || phone.model.token === null ? null : { seat: phone.model.seat, token: phone.model.token }), link: phone.model.link === "gone" ? "gone" : "off" };
  const closed: RoomEvent = { type: "closed", conn: link.conn };
  if (reload) sim.tasks.push(closed);
  else roomEvent(sim, closed);
}

function dropHost(sim: Sim, reload: boolean): void {
  const link = sim.host.link;
  if (link === null) return;
  dropLink(sim, link, (frame) => {
    hostInput(sim, { type: "down", frame });
  });
  sim.host.link = null;
  hostInput(sim, { type: "drop" });
  if (reload) sim.host.model = sim.host.model.link === "gone" ? sim.host.model : HOST_START;
  const closed: RoomEvent = { type: "closed", conn: link.conn };
  if (reload) sim.tasks.push(closed);
  else roomEvent(sim, closed);
}

/** The host's next move, through its link model (numbered, kept until acknowledged). */
function hostActs(sim: Sim): void {
  const item = sim.script[0];
  if (item === undefined || sim.host.model.state === null) return;
  sim.script.shift();
  const { seats, frozen } = sim.host.model;
  if (item.t === "rename" || item.t === "remove") {
    const seat = seats.length === 0 ? undefined : sim.rng.pick(seats);
    if (seat !== undefined) hostInput(sim, { type: "send", intent: item.t === "remove" ? { t: "seat", seat: seat.seat, remove: true } : { t: "seat", seat: seat.seat, name: sim.rng.pick(NAMES) } });
    return;
  }
  if (item.t === "results") {
    if (frozen === null) return;
    const to = Object.fromEntries(seats.map((seat) => [seat.seat, { q: frozen.q, right: "R", own: frozen.by[seat.seat] ?? null, mark: "wait" as const, points: null }]));
    hostInput(sim, { type: "send", intent: { t: "result", to } });
    return;
  }
  hostInput(sim, { type: "send", intent: item });
}

function runTask(sim: Sim): void {
  const task = sim.tasks.splice(sim.rng.int(sim.tasks.length), 1)[0];
  if (task !== undefined) roomEvent(sim, task);
}

function deliverUp<D extends Message>(sim: Sim, link: Link<D>): void {
  const text = link.up.shift();
  if (text !== undefined) roomEvent(sim, { type: "frame", conn: link.conn, text });
}

/** Finishes a socket the room closed once all it sent has arrived. */
function settleClosing(sim: Sim): void {
  for (const phone of sim.phones) {
    if (phone.link?.closing === true && phone.link.down.length === 0) dropPhone(sim, phone, false);
  }
  if (sim.host.link?.closing === true && sim.host.link.down.length === 0) dropHost(sim, false);
}

/** One random thing happens. */
function randomStep(sim: Sim): void {
  const { rng } = sim;
  sim.now += rng.chance(0.05) ? 3_000 + rng.int(6_000) : rng.int(400);
  const phone = rng.pick(sim.phones);
  const roll = rng.next();
  if (roll < 0.16) deliverToPhone(sim, phone);
  else if (roll < 0.3) {
    if (phone.link !== null) deliverUp(sim, phone.link);
  } else if (roll < 0.38) {
    const link = sim.host.link;
    const frame = link?.down.shift();
    if (frame !== undefined) hostInput(sim, { type: "down", frame });
  } else if (roll < 0.46) {
    if (sim.host.link !== null) deliverUp(sim, sim.host.link);
  } else if (roll < 0.54) runTask(sim);
  else if (roll < 0.66) {
    const question = phone.model.picture?.show;
    if (question?.at === "question") answerOnShow(sim, phone, question);
  } else if (roll < 0.74) hostActs(sim);
  else if (roll < 0.8) connectPhone(sim, phone);
  else if (roll < 0.83) {
    if (sim.host.link === null && sim.host.model.link !== "gone") {
      sim.host.link = newLink(sim);
      hostInput(sim, { type: "connect", key: KEY });
    }
  } else if (roll < 0.87) dropPhone(sim, phone, rng.chance(0.3));
  else if (roll < 0.89) dropHost(sim, rng.chance(0.3));
  else if (roll < 0.9) claimSeat(sim, phone);
  else if (roll < 0.905) phoneInput(sim, phone, { type: "edit", name: rng.pick(NAMES), hero: rng.pick(HEROES) });
  else if (roll < 0.907) phoneInput(sim, phone, { type: "leave" });
  settleClosing(sim);
}

/** A second phone comes with the same seat and token (copied): it takes the seat over. */
function claimSeat(sim: Sim, phone: Phone): void {
  const { seat, token } = phone.model;
  if (seat === null || token === null || sim.phones.length >= 9) return;
  const claimer: Phone = { id: sim.phones.length, model: phoneStart({ seat, token }), link: null };
  sim.phones.push(claimer);
  connectPhone(sim, claimer);
}

/** Whether a client's socket has nothing in flight either way and no shell work is pending for it. */
const isQuiet = (sim: Sim, link: Link<Message> | null): link is Link<Message> =>
  link !== null && !link.closing && link.up.length === 0 && link.down.length === 0 && !sim.tasks.some((task) => "conn" in task && task.conn === link.conn);

const hostView = (model: HostModel): object => ({ state: model.state, seats: model.seats, open: model.open, frozen: model.frozen });
const phoneView = (model: PhoneModel): object => ({
  state: model.picture?.state,
  show: model.picture?.show,
  name: model.picture?.name,
  hero: model.picture?.hero,
  saved: model.answers.map((answer) => answer.saved),
  sending: model.sending.length,
});

/** The checks after every step. */
function checkClients(sim: Sim): void {
  const row = sim.room.stored.room;
  if (row === null) return;
  const { host } = sim;
  if (host.model.link === "on" && host.model.outbox.length === 0 && isQuiet(sim, host.link)) {
    // (b), (d): a host with nothing in flight equals a host that just connected and got the whole picture.
    const fresh = hostModel(hostModel(HOST_START, { type: "connect", key: KEY }).model, { type: "down", frame: { v: row.v, message: { t: "room", picture: hostPictureOf(sim.room, row, sim.now) } } }).model;
    expect(hostView(host.model), "(b)/(d) the host's model is not the room's picture").toEqual(hostView(fresh));
  }
  for (const phone of sim.phones) checkPhone(sim, row, phone);
}

function checkPhone(sim: Sim, row: RoomRow, phone: Phone): void {
  const link = phone.link;
  const role = link === null ? undefined : sim.room.sockets[link.conn]?.role;
  if (link === null || link.closing || link.down.length > 0 || phone.model.link !== "on" || role?.kind !== "phone" || role.seat === null) return;
  const seat = sim.room.stored.seats[role.seat];
  if (seat === undefined) throw new Error("a seated socket without its seat");
  const view = phoneAnswerView(phone.model);
  const q = phone.model.answers[0]?.q;
  // (a): "saved" — and (b): "final" — only for exactly what the room holds for this seat.
  if (view !== null && view.state !== "sending") {
    expect(q, "(a) the phone shows an answer to a question the room is not on").toBe(openQ(row));
    const holds = row.state === "locked" ? (row.frozen?.by[seat.seat] ?? null) : (heldOf(sim.room, row, seat)?.given ?? null);
    if (view.state === "saved" || row.state === "locked") expect(view.given, "(a)/(b) the phone's answer is not the room's").toEqual(holds);
  }
  if (!isQuiet(sim, link)) return;
  const fresh = phoneModel({ ...phoneStart({ seat: seat.seat, token: "x" }), link: "on" }, { type: "down", frame: { v: row.v, message: { t: "picture", picture: phonePictureOf(sim.room, row, seat, sim.now) } } }, sim.now).model;
  expect(phoneView(phone.model), "(d) the phone's model is not the room's picture").toEqual(phoneView(fresh));
}

/** Everything in flight arrives; every client that may come back does; then each is checked once more. */
function drain(sim: Sim): void {
  for (let round = 0; round < 20_000; round += 1) {
    settleClosing(sim);
    const busy = sim.phones.find((phone) => (phone.link?.up.length ?? 0) > 0 || (phone.link?.down.length ?? 0) > 0);
    if (busy?.link != null) {
      deliverUp(sim, busy.link);
      deliverToPhone(sim, busy);
    } else if ((sim.host.link?.up.length ?? 0) > 0 || (sim.host.link?.down.length ?? 0) > 0) {
      if (sim.host.link !== null) deliverUp(sim, sim.host.link);
      const frame = sim.host.link?.down.shift();
      if (frame !== undefined) hostInput(sim, { type: "down", frame });
    } else if (sim.tasks.length > 0) runTask(sim);
    else if (sim.room.stored.room !== null && sim.phones.some((phone) => phone.link === null && phone.model.link !== "gone")) {
      for (const phone of sim.phones) connectPhone(sim, phone);
    } else return;
    checkClients(sim);
  }
  throw new Error("the game did not settle");
}

/** Plays one game; returns its rows written and steps. */
function playGame(seed: number): { readonly rows: number; readonly steps: number } {
  const sim = newSim(seed);
  sim.host.link = newLink(sim);
  hostInput(sim, { type: "connect", key: KEY });
  const limit = 120 + sim.script.length * 25;
  while ((sim.script.length > 0 || sim.rng.chance(0.9)) && sim.steps < limit) {
    sim.steps += 1;
    randomStep(sim);
    checkClients(sim);
  }
  drain(sim);
  sim.now = (sim.room.stored.room?.until ?? sim.now) + 1;
  roomEvent(sim, { type: "alarm" });
  expect(sim.room.stored, "the alarm leaves nothing").toEqual(EMPTY_ROOM.stored);
  return { rows: sim.rows.reduce((sum, rows) => sum + rows, 0), steps: sim.steps };
}

describe("the same picture (B4)", () => {
  it(`${String(GAMES)} random games: phones, room and host agree after every step`, { timeout: 180_000 }, () => {
    const started = Date.now();
    let steps = 0;
    for (let game = 0; game < GAMES; game += 1) {
      try {
        steps += playGame(SEED + game).steps;
      } catch (error: unknown) {
        throw new Error(`game ${String(game)} failed; replay with playGame(${String(SEED + game)})`, { cause: error });
      }
    }
    console.warn(`same-picture: ${String(GAMES)} games, ${String(steps)} random steps, ${String(Date.now() - started)} ms`);
  });
});

/** A whole evening by script (g): 13 teams × 40 questions; `drops` = phones whose socket closes inside each question. */
function scriptedRows(drops: number): number {
  const sim = newSim(1);
  sim.phones.length = 0;
  sim.host.link = newLink(sim);
  hostInput(sim, { type: "connect", key: KEY });
  for (let id = 0; id < 13; id += 1) sim.phones.push({ id, model: phoneStart(), link: null });
  const settle = (): void => {
    drain(sim);
  };
  for (const phone of sim.phones) connectPhone(sim, phone);
  settle();
  for (const phone of sim.phones.slice(0, 6)) phoneInput(sim, phone, { type: "edit", name: `Team ${String(phone.id)}`, hero: phone.model.picture?.hero ?? "h-a" });
  const send = (intent: HostIntent): void => {
    hostInput(sim, { type: "send", intent });
    settle();
  };
  send({ t: "show", show: { at: "wait" } });
  for (let no = 1; no <= 40; no += 1) {
    const q: PhoneQuestion = { id: `q${String(no)}`, no, of: 40, text: "Open", type: "open" };
    const show: Show = { at: "question", q, clock: { run: true, leftMs: 60_000 } };
    send({ t: "show", show });
    if (no % 2 === 0) send({ t: "show", show: { ...show, clock: { run: true, leftMs: 30_000 } } });
    for (const phone of sim.phones) phoneInput(sim, phone, { type: "answer", given: { type: "open", text: `a${String(phone.id)}` } });
    settle();
    for (const phone of sim.phones.slice(0, drops)) dropPhone(sim, phone, false);
    settle();
    send({ t: "lock", q: q.id });
    send({ t: "show", show: { at: "wait" } });
  }
  send({ t: "end" });
  sim.now = (sim.room.stored.room?.until ?? sim.now) + 1;
  roomEvent(sim, { type: "alarm" });
  return sim.rows.reduce((sum, rows) => sum + rows, 0);
}

describe("rows written for 13 teams × 40 questions (g)", () => {
  it("reports the typical and the worst case, to compare with ARCHITECTURE §4 (about 190, ceiling 622)", () => {
    const none = scriptedRows(0);
    const typical = scriptedRows(1);
    const worst = scriptedRows(13);
    console.warn(`rows written, 13 teams × 40 questions: no drops ${String(none)}, one drop per question ${String(typical)}, every phone drops in every question ${String(worst)}`);
    expect(none).toBeLessThan(typical);
    expect(typical).toBeLessThan(worst);
  });
});
