// The running phone page (online ARCHITECTURE §4, §6 step 2, §7): one socket to the room, every frame through
// online-core's `phoneModel` (it owns the room's rules), the page's own state beside it (screen.ts), the seat kept for a
// reload (storage.ts), the one reload for a newer room (SPEC B5), and the screen drawn after every change (render.ts).
// Its clock is the monotonic one plus the sleep it missed (wake.ts); its texts are fetched again when they fail (retry.ts).
import { type Lang, PHONE_DOWN_MAX_BYTES, type PhoneInput, type PhoneModel, ROOM_LIFETIME_MS, phoneLeftMs, phoneModel, phoneStart } from "@simeonts/quizzard-quiz-online-core";
import { type SocketLike, type Transport, socketTransport } from "../link/index.ts";
import { reloadAddress } from "./address.ts";
import type { Awake } from "./awake.ts";
import type { HeroStills } from "./hero-art.ts";
import { type PhoneTexts, fill, loadTexts } from "./i18n/index.ts";
import type { LateSeen } from "./late-seen.ts";
import { newerRoomSockets } from "./newer-room.ts";
import { type Drawn, drawScreen, flushLeft, paintHeroes } from "./render.ts";
import { loadWithRetry } from "./retry.ts";
import { type PageState, screenOf } from "./screen.ts";
import { forgetSeatIn, hasReloaded, keepSeat, markReloaded, runsRoom } from "./storage.ts";
import { viewedAfter } from "./viewing.ts";
import type { ClockReading, Draft, PhoneActions, ViewContext } from "./views/context.ts";
import type { Brand } from "./views/frame.ts";

/** The parts of `location` the page uses. */
export interface PageLocation {
  readonly hash: string;
  readonly pathname: string;
  /** Loads another address in place of this one (the one reload before joining). */
  replace(url: string): void;
  /** Puts the PIN in the address, so a reload of the page keeps it; an empty PIN takes it out (another game). */
  showPin(pin: string): void;
  /** Goes back to what this tab showed before the page; left out when it showed nothing. */
  readonly back?: (() => void) | undefined;
}

/** What the page is started with; the defaults are the browser's. */
export interface JoinOptions {
  readonly root: HTMLElement;
  /** The room server's origin. */
  readonly rooms: string;
  /** The app's address ("Go to Quizmage"). */
  readonly home: string;
  /** The app's name and logo, for the page's bar. */
  readonly brand: Brand;
  readonly location: PageLocation;
  /** The browser's languages, most wanted first. */
  readonly languages: readonly string[];
  /** The page's language changed: its `lang` and title follow. */
  readonly onLanguage: (lang: Lang, title: string) => void;
  readonly createSocket?: ((url: string) => SocketLike) | undefined;
  readonly random?: (() => number) | undefined;
  /** A monotonic clock in ms (the countdown). */
  readonly now?: (() => number) | undefined;
  /** The wall clock in ms (a kept seat's `until`). */
  readonly wall?: (() => number) | undefined;
  readonly loadHeroes?: (() => Promise<HeroStills>) | undefined;
  /** Fetches a language's texts; left out = the page's own chunks. */
  readonly loadTexts?: ((lang: Lang) => Promise<PhoneTexts>) | undefined;
}

/** The page's running state; join.ts makes it, the actions and the socket change it. */
export interface Run {
  readonly options: JoinOptions;
  readonly draft: Draft;
  /** Set once, right after the run is made (the actions need the run). */
  actions: PhoneActions | null;
  /** Counts how long the changes that came too late have been visible; set with the actions. */
  lateSeen: LateSeen | null;
  /** Keeps the phone's screen awake while the team plays; set with the actions. */
  awake: Awake | null;
  page: PageState;
  transport: Transport | null;
  /** The language the page wants; its texts may still be loading. */
  lang: Lang;
  /** The texts on the page, and their language (until a new one has loaded, the old one stays). */
  texts: { readonly lang: Lang; readonly words: PhoneTexts } | null;
  /** The language whose texts are being fetched (and fetched again after a failure), or `null`. */
  loading: Lang | null;
  heroes: HeroStills | null;
  drawn: Drawn | null;
  /** A join that waits for the room's lobby on a new socket (after "the room is full", the team tried again). */
  pendingJoin: { readonly name: string; readonly hero: string } | null;
  /** The longest time left seen per question: the clock's whole ring. */
  readonly totals: Map<string, number>;
  /** The time the monotonic clock did not count while the phone slept, in ms (wake.ts): the page's clock adds it. */
  sleptMs: number;
  /** The protocol version of a room that said `bye version` (the reload by hand asks for it), or `null`. */
  roomVersion: number | null;
  /** How often the team pressed "Reload": each press asks for an address of its own. */
  reloads: number;
}

/** Both of the page's clocks at one moment, in ms. */
export interface PageClocks {
  /** The page's clock: monotonic, with the sleep it missed added. */
  readonly mono: number;
  /** The wall clock. */
  readonly wall: number;
}

/** The `bye` reasons after which the kept seat is dead. */
const SEAT_GONE: readonly NonNullable<PhoneModel["bye"]>[] = ["none", "removed", "ended", "expired"];

const nowOf = (run: Run): number => (run.options.now ?? (() => performance.now()))() + run.sleptMs;
const wallOf = (run: Run): number => (run.options.wall ?? (() => Date.now()))();

/**
 * Returns the page's two clocks now.
 * @param run - the page
 */
export function clocksOf(run: Run): PageClocks {
  return { mono: nowOf(run), wall: wallOf(run) };
}

/**
 * Opens a socket to the page's room, closing any other; its first frame is the model's (`look`, or `back` with a seat).
 * @param run - the page
 */
export function openRoom(run: Run): void {
  run.transport?.close();
  run.transport = null;
  const room = run.page.room;
  if (room === null) return;
  // Frames are read up to PHONE_DOWN_MAX_BYTES: the room's largest to a phone, a Golden pyramid's picture with every
  // field full, is over a host frame (online-core limits.ts).
  const transport: Transport = socketTransport(`${run.options.rooms.replace(/^http/, "ws")}/rooms/${room}/socket`, {
    onOpen: () => { step(run, { type: "connect" }); },
    onMessage: (received) => { step(run, { type: "down", frame: received }, received.v); },
    onLink: (link) => {
      run.page = { ...run.page, away: link === "away" };
      if (link === "away") step(run, { type: "drop" });
      else render(run);
    },
  }, { direction: "phoneDown", maxBytes: PHONE_DOWN_MAX_BYTES, random: run.options.random, createSocket: newerRoomSockets(run.options.createSocket, (v) => { if (run.transport === transport) newerRoom(run, v); }) });
  run.transport = transport;
}

/** A room newer than this page said `bye version`: its socket goes, then the page takes it as any `bye version`. */
function newerRoom(run: Run, v: number): void {
  run.transport?.close();
  run.transport = null;
  step(run, { type: "down", frame: { v: run.page.model.speak, message: { t: "bye", why: "version" } } }, v);
}

/**
 * Starts over in the same room with no seat — a new team (after the host removed this one, or a full room).
 * @param run - the page
 */
export function newTeam(run: Run): void {
  forgetSeatIn(run.page.room);
  run.page = { ...run.page, model: phoneStart(), hadSeat: false, teamError: null, away: false, editing: false };
  openRoom(run);
}

/**
 * Puts one input through the phone's model: the frames it asks for go out, the page follows the change, the screen
 * is drawn.
 * @param run - the page
 * @param input - what happened
 * @param v - the protocol version of the frame, for a frame from the room
 */
export function step(run: Run, input: PhoneInput, v?: number): void {
  const before = run.page.model;
  const { model, send } = phoneModel(before, input, nowOf(run));
  run.page = { ...run.page, model, viewed: viewedAfter(run.page.viewed, { before, after: model }, isInUse(run.options.root)) };
  for (const message of send) run.transport?.send(message, model.speak);
  follow(run, before, v);
  render(run);
}

/**
 * Sends a frame the model has no input for: `look` again, for the heroes taken now (SPEC O2: the picker is live).
 * @param run - the page
 */
export function lookAgain(run: Run): void {
  run.transport?.send({ t: "look" }, run.page.model.speak);
}

/** Whether the team is in the middle of something the quizmaster's move must not take away: a field, or an open window. */
function isInUse(root: HTMLElement): boolean {
  const focused = root.ownerDocument.activeElement;
  return (focused instanceof HTMLInputElement && root.contains(focused)) || root.querySelector("dialog[open]") !== null;
}

/** What the page does when the model changed: its language, the kept seat, a refused hero, a `bye`. */
function follow(run: Run, before: PhoneModel, v: number | undefined): void {
  const model = run.page.model;
  const lang = model.picture?.lang ?? model.lobby?.lang;
  if (lang !== undefined) setLanguage(run, lang);
  // The room sends its lobby again instead of a seat when the hero was taken a moment before.
  if (model.lobby !== before.lobby && before.link === "joining" && model.link === "looking") {
    run.page = { ...run.page, teamError: "taken" };
    run.draft.hero = null;
  }
  if (model.seat !== null && model.token !== null && (model.seat !== before.seat || model.token !== before.token) && run.page.room !== null) {
    keepSeat({ pin: run.page.room, seat: model.seat, token: model.token, until: wallOf(run) + ROOM_LIFETIME_MS });
    run.page = { ...run.page, hadSeat: true };
  }
  if (model.link === "on" && before.link !== "on") markReloaded(false);
  if (run.page.editing && model.picture !== null && model.picture.show.at !== "lobby") run.page = { ...run.page, editing: false };
  if (model.bye !== null && before.bye === null) farewell(run, before, model.bye, v);
  // A room that speaks the version before ours: the model switched to it, and the room let the socket go — a new one.
  if (model.link === "off" && model.speak !== before.speak) openRoom(run);
  const pending = run.pendingJoin;
  if (pending !== null && model.link === "looking" && model.lobby !== null) {
    run.pendingJoin = null;
    step(run, { type: "join", ...pending });
  }
}

/**
 * The room said `bye`: the seat kept for it goes when it is dead (another room's stays); a room too new for this page
 * gets the one reload — never in the middle of a question (SPEC B5): there the page says it is out of date and the team
 * reloads it by hand.
 */
function farewell(run: Run, before: PhoneModel, why: NonNullable<PhoneModel["bye"]>, v: number | undefined): void {
  run.page = { ...run.page, hadSeat: before.seat !== null };
  if (SEAT_GONE.includes(why)) forgetSeatIn(run.page.room);
  if (why === "version" && v !== undefined) run.roomVersion = v;
  const isInQuestion = before.picture?.show.at === "question";
  if (why !== "version" || isInQuestion || hasReloaded() || run.page.room === null || v === undefined) return;
  markReloaded(true);
  run.options.location.replace(reloadAddress(run.options.location.pathname, v, run.page.room));
}

/**
 * Loads a language's texts when the page is not in it yet, then draws the page anew in it.
 * @param run - the page
 * @param lang - the room's language, or the browser's before a room is known
 */
export function setLanguage(run: Run, lang: Lang): void {
  if (lang === run.lang && (run.texts?.lang === lang || run.loading === lang)) return;
  run.lang = lang;
  run.loading = lang;
  // A newer language asked for meanwhile wins; a failed fetch is tried again (the page's own HTML says it is loading).
  loadWithRetry(() => (run.options.loadTexts ?? loadTexts)(lang), {
    isWanted: () => run.lang === lang && run.loading === lang,
    onLoad: (texts) => {
      run.loading = null;
      run.texts = { lang, words: texts };
      run.options.onLanguage(lang, texts["page.title"]);
      render(run);
    },
  });
}

/**
 * What is left of a task's or a break's time by the deadline the room stamped (a question's counts only while the room
 * is open on it: online-core `phoneLeftMs`); `null` while it stands still — then the host's time left is shown.
 */
function stampedLeft(model: PhoneModel, local: number): number | null {
  const { picture } = model;
  if (picture?.ends == null) return null;
  return Math.max(0, picture.ends - picture.now - (local - model.at));
}

/** The key the clock's whole ring is kept under for a break: one break at a time. */
const BREAK_CLOCK = "break";

/**
 * The room's clock now: what is left and the whole ring — of an open question, a task or a break —, or `null` when no
 * clock runs. A running clock counts down from the room's `ends`; a paused one shows the time the host left on it.
 */
function clockNow(run: Run): ClockReading | null {
  const { model } = run.page;
  const { picture } = model;
  const show = picture?.show;
  if (show?.at !== "break") run.totals.delete(BREAK_CLOCK);
  if (picture == null || show === undefined || !("clock" in show) || show.clock === null) return null;
  if (show.at === "question" && picture.state !== "open") return null;
  const leftMs = (show.at === "question" ? phoneLeftMs(model, nowOf(run)) : stampedLeft(model, nowOf(run))) ?? show.clock.leftMs;
  const id = show.at === "break" ? BREAK_CLOCK : show.q.id;
  const totalMs = Math.max(run.totals.get(id) ?? 0, show.clock.leftMs, leftMs);
  run.totals.set(id, totalMs);
  return { leftMs, totalMs };
}

/**
 * Draws the screen the page's state asks for (nothing before the texts are there: the page's own HTML says it is loading).
 * @param run - the page
 */
export function render(run: Run): void {
  run.awake?.follow(run.page);
  const { texts, actions } = run;
  if (texts === null || actions === null) return;
  const { options } = run;
  const context: ViewContext & { readonly brand: Brand } = {
    say: (key: keyof PhoneTexts, values: Readonly<Record<string, string | number>> = {}) => fill(texts.words[key], values),
    page: () => run.page, draft: run.draft, actions, home: options.home, brand: options.brand, lang: texts.lang,
    clock: () => clockNow(run),
    hosting: () => (run.page.room !== null && runsRoom(run.page.room) ? { back: options.location.back ?? null } : null),
  };
  // What is typed and not sent goes out before another screen comes; sending it drew the page already.
  if (flushLeft(run.drawn, screenOf(run.page), context)) return;
  run.drawn = drawScreen(options.root, run.drawn, screenOf(run.page), context);
  if (run.heroes !== null) paintHeroes(options.root, run.heroes);
  run.lateSeen?.follow(run.page);
}
