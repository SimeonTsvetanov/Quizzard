// Door B (agents SPEC §4a–§4b, PLAN AG-07): assistants outside the browser — Claude, ChatGPT and others — through
// the relay. "Connect" makes the device's key (once per connection, kept in the creator's preferences, never shown or
// logged), opens the link (remote-link.ts), and on `welcome` joins the creator's session and asks for the pairing code
// the person types on the relay's sign-in page. A `call` runs in the session and its answer goes back as a `result`.
// The door is remembered per device like door A: a reload opens the link again without a tap, and the assistant's
// sign-in stays good. It ends for good with "Stop" on its row, "Disconnect" (the sheet, the app's question) or
// the beta switch going off: the socket closes, the key is DISCARDED at once — the next connection draws a new one,
// so an old sign-in can never reach this device again — and the relay is told to forget the old key, now or, without
// a network, at the next start (`forgetRemoteDoor`, `flushForgets`). The row itself is remote-row.ts.
//
// A typed code alone lets nobody in (SPEC §4b, the security review of 2026-12-23): the relay asks the app about every
// sign-in (`asking`), and that assistant can call no tool until the person says yes HERE. The question (remote-ask.ts)
// opens at once and again after every reconnect while the sign-in waits; closed without an answer, the sign-in keeps
// waiting in the row and the mark's line for its ten minutes. Who is let in is what the relay's `links` says — the row
// lists exactly that, each with its own "Disconnect" (`drop`); the device only remembers whether there was anybody,
// to know whether a press on "Connect" needs a code. All of that is remote-links.ts.
import { type AllowedLink, CODE_TTL_MS, DEVICE_KEY_BYTES, type LinkAsk, deviceKeyFrom, wrapFrame } from "@simeonts/quizzard-quiz-agent-link";
import { TOOLS, type ToolResult } from "@simeonts/quizzard-quiz-agent-tools";
import { type RemoteDoorMemory, endedRemoteDoor, readRemoteDoor, writeRemoteDoor } from "../storage/agent-door.ts";
import { type InboxStore, inboxStore } from "../storage/agent-inbox.ts";
import { type Inbox, type InboxParts, createInbox } from "./inbox.ts";
import { type CodeResult, type Fetch, forgetDevice, requestCode } from "./remote-desk.ts";
import { type LinkEnv, type LinkHandlers, type RemoteLink, linkAddress, openLink, resultFrame } from "./remote-link.ts";
import { type SignIns, createSignIns } from "./remote-links.ts";
import { type AgentSession, type AgentState, DISCONNECTED, joinSession, leaveSession, tellChanged } from "./session.ts";
import { BROKE } from "./webmcp.ts";

/** The relay's origin from the build (app.config `agents.relay`); `null` where the build has none or says "off". */
const RELAY: string | null = typeof __QUIZZARD_AGENTS__ === "string" && __QUIZZARD_AGENTS__ !== "off" ? __QUIZZARD_AGENTS__ : null;

/** This door's name among the doors that hold a session (session.ts `joinSession`). */
const DOOR = "remote";

/**
 * `unavailable`: this build has no relay. `off`: not connected. `connecting`: the first socket is on its way. `on`:
 * the relay took the hello — a signed-in assistant can call. `away` / `offline`: the socket is lost and is tried
 * again / waits for the network. `replaced`: the same device connected in another tab, this one stopped. `version`:
 * the relay speaks a newer protocol — the app must update. `budget`: the relay's free day is used up. `silent`: the
 * relay closed the link because this app let three of the assistant's calls in a row run out of time; it is opened
 * again by the person's press or a reload, never by itself.
 */
export type RemoteStatus = "unavailable" | "off" | "connecting" | "on" | "away" | "offline" | "replaced" | "version" | "budget" | "silent";

/** The pairing code as the row shows it; `until` is on this device's clock. */
export type RemoteCode =
  | { readonly kind: "none" | "asking" | "expired" }
  | { readonly kind: "shown"; readonly code: string; readonly until: number }
  | { readonly kind: "failed"; readonly why: Exclude<CodeResult["kind"], "ok"> };

/** Door B of one mounted creator. */
export interface RemoteDoor {
  readonly status: RemoteStatus;
  readonly code: RemoteCode;
  /** The sign-ins that wait for the person's answer, the oldest first: none of them has a tool yet. */
  readonly pending: readonly LinkAsk[];
  /** The assistants the person let in, as the relay lists them — never from the device's memory. */
  readonly assistants: readonly AllowedLink[];
  /** This device has an inbox: an assistant can make a new quiz while Quizmage is closed (SPEC §4d). */
  readonly hasInbox: boolean;
  /** The address a person gives their assistant (`https://agents.quizmage.com/mcp`); `null` without a relay. */
  readonly address: string | null;
  /** Milliseconds on the clock `code.until` is read against. */
  now(): number;
  /** The person's press: opens the link, and asks for a code unless an assistant is signed in already. */
  connect(): void;
  /** Opens the link of a door the device remembers as on, without asking for a code. */
  resume(): void;
  /** Asks for a new pairing code (the earlier one ends). */
  askCode(): void;
  /** The person lets a waiting sign-in in: its assistant may call tools from now on. */
  allow(link: string): void;
  /** The person refuses a waiting sign-in: it ends. */
  refuse(link: string): void;
  /** The person ends one assistant they let in; the others go on. */
  drop(link: string): void;
  /** Opens the question about the sign-in that waits longest, also one the person closed before without an answer. */
  ask(): void;
  /** Ends this door for good — the link, the key, the sign-ins at the relay — and leaves the session. */
  stop(): void;
}

/** Where the door's relay, requests, socket, clock and random bytes come from; each left out = the build's and the browser's own. */
export interface RemoteEnv extends LinkEnv {
  /** The relay's origin; `null` = none. */
  readonly relay?: string | null | undefined;
  readonly fetch?: Fetch | undefined;
  /** Random bytes for a new device key. */
  readonly randomBytes?: ((length: number) => Uint8Array) | undefined;
  /** What the inbox keeps on this device (storage/agent-inbox.ts). */
  readonly inbox?: InboxStore | undefined;
  /** How the inbox fetches a waiting quiz's pictures, and for how long (inbox.ts); the creator's own fetcher and wait when left out. */
  readonly pictures?: Pick<InboxParts, "fetch" | "picturesWait"> | undefined;
}

/** The area's preferences. */
type Prefs = AgentState["app"]["context"]["storage"]["prefs"];

const NONE: RemoteCode = { kind: "none" };
const DOORS = new WeakMap<AgentState, RemoteDoor>();
/** The preferences whose waiting keys are being told to the relay now: one round at a time. */
const FLUSHING = new WeakSet<Prefs>();

/**
 * Tells the relay to forget every key that still waits for it, and takes each one off the list when the relay did.
 * Without a network they stay, for the next start.
 * @param prefs - the area's preferences
 * @param relay - the relay's origin
 * @param fetcher - the `fetch` to use
 */
export async function flushForgets(prefs: Prefs, relay: string, fetcher: Fetch): Promise<void> {
  if (FLUSHING.has(prefs)) return;
  FLUSHING.add(prefs);
  try {
    for (const key of readRemoteDoor(prefs).forget) {
      if ((await forgetDevice(relay, key, fetcher)) !== "done") continue;
      const kept = readRemoteDoor(prefs);
      writeRemoteDoor(prefs, { ...kept, forget: kept.forget.filter((one) => one !== key) });
    }
  } finally {
    FLUSHING.delete(prefs);
  }
}

/**
 * The beta switch went off on a device that used door B (app/mount.ts): the key is discarded and the relay is told to
 * forget it — at once, or at the next start when there is no network now. Nothing is stored once the relay knows.
 * @param prefs - the area's preferences
 * @param env - the relay and the `fetch`; the build's and the browser's own when left out
 */
export async function forgetRemoteDoor(prefs: Prefs, env: Pick<RemoteEnv, "relay" | "fetch" | "inbox"> = {}): Promise<void> {
  const relay = env.relay === undefined ? RELAY : env.relay;
  void (env.inbox ?? inboxStore()).clear();
  const ended = endedRemoteDoor(readRemoteDoor(prefs));
  // Without a relay in this build nobody can be told: nothing is kept.
  writeRemoteDoor(prefs, relay === null ? { ...ended, forget: [] } : ended);
  if (relay !== null) await flushForgets(prefs, relay, env.fetch ?? ((input, init) => fetch(input, init)));
}

/** What one door keeps while the creator is mounted. */
interface Door {
  readonly state: AgentState;
  readonly prefs: Prefs;
  readonly relay: string | null;
  readonly env: RemoteEnv;
  readonly fetcher: Fetch;
  readonly now: () => number;
  status: RemoteStatus;
  code: RemoteCode;
  /** The door is meant to be on: a link is open, on its way or being tried again. */
  isActive: boolean;
  link: RemoteLink | null;
  /** Counts the door's openings: what an earlier one still had on its way is dropped. */
  run: number;
  /** A code is asked for as soon as the relay welcomes the link (the person pressed "Connect"). */
  wantsCode: boolean;
  /** Ends the code on show when its time is up. */
  expiry: ReturnType<typeof setTimeout> | undefined;
  /** The calls that run, by id: aborted when the relay cancels one or the link is lost. */
  readonly calls: Map<string, AbortController>;
  /** The sessions whose end this door already listens for. */
  readonly watched: WeakSet<AgentSession>;
  /** Who waits for the person's answer and who was let in (remote-links.ts). */
  readonly links: SignIns;
  /** The device's inbox storage, and the quizzes that waited at the relay (inbox.ts). */
  readonly store: InboxStore;
  readonly inbox: Inbox;
  /** The open link said hello with the device's inbox key. */
  hasInbox: boolean;
}

function memoryOf(door: Door): RemoteDoorMemory {
  return readRemoteDoor(door.prefs);
}

/** Closes the link and everything that hangs on it; what the device remembers is not touched. */
function close(door: Door): void {
  door.run += 1;
  door.isActive = false;
  door.link?.close();
  door.link = null;
  for (const call of door.calls.values()) call.abort();
  door.calls.clear();
  clearTimeout(door.expiry);
  door.code = NONE;
  door.wantsCode = false;
  door.links.clear();
  door.inbox.stop();
}

/** The door ends for good: the key is discarded now, and the relay is told to forget it — or will be at the next start. */
function end(door: Door): void {
  close(door);
  writeRemoteDoor(door.prefs, endedRemoteDoor(memoryOf(door)));
  // The inbox's pair lives and dies with the device's key.
  door.hasInbox = false;
  void door.store.clear();
  door.status = "off";
  if (door.relay !== null) void flushForgets(door.prefs, door.relay, door.fetcher);
}

/** Listens for the end of the creator's session: "Disconnect" ends this door for good, the creator's end only closes its link. */
function watch(door: Door): void {
  const { session, app } = door.state;
  if (session === null || door.watched.has(session)) return;
  door.watched.add(session);
  session.onStop(() => {
    if (!door.isActive) return;
    if (app.signal.aborted) close(door);
    else end(door);
    door.status = "off";
  });
}

/** Asks the relay for a pairing code and shows it until its time is up. */
async function askCode(door: Door): Promise<void> {
  const { key } = memoryOf(door);
  if (door.relay === null || key === null || door.status !== "on" || door.code.kind === "asking") return;
  const mine = door.run;
  clearTimeout(door.expiry);
  door.code = { kind: "asking" };
  tellChanged(door.state);
  const result = await requestCode(door.relay, key, door.fetcher);
  if (mine !== door.run) return;
  if (result.kind === "ok") {
    // The relay's clock and this device's may differ: a time that is not within the code's ten minutes is not believed.
    const left = result.until - door.now();
    const until = door.now() + (left > 0 && left <= CODE_TTL_MS ? left : CODE_TTL_MS);
    door.code = { kind: "shown", code: result.code, until };
    door.expiry = setTimeout(() => {
      door.code = { kind: "expired" };
      tellChanged(door.state);
    }, until - door.now());
  } else door.code = { kind: "failed", why: result.kind };
  tellChanged(door.state);
}

/** Runs a call of the relay in the creator's session and sends its answer back, unless the relay gave it up meanwhile. */
function runCall(door: Door, id: string, name: string, input: unknown): void {
  const { session } = door.state;
  const controller = new AbortController();
  door.calls.get(id)?.abort();
  door.calls.set(id, controller);
  const answer: Promise<ToolResult> = session === null ? Promise.resolve({ ok: false, text: DISCONNECTED }) : session.run(name, input, { signal: controller.signal });
  void answer.catch((): ToolResult => ({ ok: false, text: BROKE })).then((result) => {
    if (door.calls.get(id) !== controller) return;
    door.calls.delete(id);
    door.link?.send(resultFrame(id, result));
  });
}

/** What the link of opening number `mine` tells the door. */
function handlers(door: Door, mine: number, key: string): LinkHandlers {
  const { state } = door;
  const isMine = (): boolean => mine === door.run;
  return {
    onWelcome() {
      if (!isMine()) return;
      door.status = "on";
      joinSession(state, DOOR);
      watch(door);
      if (door.wantsCode) void askCode(door);
      door.wantsCode = false;
      door.links.welcomed();
    },
    onAsking(asked) {
      if (!isMine()) return;
      // The code on show was typed: it is used up.
      clearTimeout(door.expiry);
      door.code = NONE;
      door.links.asked(asked);
    },
    onLinks(links) { if (isMine()) door.links.listed(links); },
    onLinked(host) { if (isMine()) door.links.linked(host); },
    onCall(id, name, input) { if (isMine()) runCall(door, id, name, input); },
    onInbox(items) { if (isMine()) door.inbox.take(items); },
    onCancel(id) {
      door.calls.get(id)?.abort();
      door.calls.delete(id);
    },
    onAway(why) {
      if (!isMine()) return;
      // The relay has answered the calls that ran as "Quizmage is not open": nobody waits for them (or for the person).
      for (const call of door.calls.values()) call.abort();
      door.calls.clear();
      door.links.away(why);
      door.inbox.stop();
      door.status = why === "offline" ? "offline" : "away";
      tellChanged(state);
    },
    onBye(why) {
      if (!isMine()) return;
      close(door);
      const kept = memoryOf(door);
      // Forgotten from another tab ("Disconnect" there, the switch off): the relay knows already, the key is of no use.
      if (why === "disconnected" && kept.key === key) {
        writeRemoteDoor(door.prefs, { key: null, isOn: false, host: null, forget: kept.forget });
        door.hasInbox = false;
        void door.store.clear();
      }
      door.status = why === "disconnected" ? "off" : why;
      leaveSession(state, DOOR);
      tellChanged(state);
    },
  };
}

/** Opens the link with the device's key. */
function open(door: Door, key: string): void {
  const { relay, state } = door;
  if (relay === null) return;
  const mine = (door.run += 1);
  door.isActive = true;
  door.status = "connecting";
  watch(door);
  const tools = TOOLS.map((tool) => ({ name: tool.name, title: tool.title, description: tool.description, inputSchema: tool.inputSchema, hints: tool.hints }));
  // With the public half of the device's inbox pair, where the browser can keep one: the relay seals to it.
  void Promise.all([linkAddress(relay, key), door.store.pair()]).then(([address, pair]) => {
    if (mine !== door.run || state.app.signal.aborted) return;
    const hello = wrapFrame({ t: "hello", key, tools, ...(pair === null ? {} : { inboxKey: pair.publicKey }) });
    door.hasInbox = pair !== null;
    door.link = openLink(address, () => hello, handlers(door, mine, key), door.env);
    tellChanged(state);
  });
  tellChanged(state);
}

/**
 * Turns the door on: a key when the device has none, then the link.
 * @param door - the door
 * @param wantsCode - ask for a code once the relay welcomes the link, unless an assistant is signed in (the person's press)
 */
function connect(door: Door, wantsCode: boolean): void {
  if (door.relay === null || door.isActive) return;
  const kept = memoryOf(door);
  const key = kept.key ?? deviceKeyFrom((door.env.randomBytes ?? ((length) => crypto.getRandomValues(new Uint8Array(length))))(DEVICE_KEY_BYTES));
  if (key === null) return;
  const host = kept.key === null ? null : kept.host;
  // A new key gets a new pair: nothing sealed for an earlier connection can be opened by this one.
  if (kept.key === null) void door.store.clear();
  writeRemoteDoor(door.prefs, { key, isOn: true, host, forget: kept.forget });
  door.wantsCode = wantsCode && host === null;
  open(door, key);
}

/** Tells the link when the page or the network came back, and the relay what it still has to forget. */
function listen(door: Door): void {
  const { signal } = door.state.app;
  if (door.relay === null || typeof document === "undefined") return;
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") door.link?.wake(); }, { signal });
  window.addEventListener("online", () => {
    door.link?.wake();
    if (door.relay !== null) void flushForgets(door.prefs, door.relay, door.fetcher);
  }, { signal });
  // An open socket that the network left is checked at once, so the row says "offline" without waiting for a ping.
  window.addEventListener("offline", () => { door.link?.wake(); }, { signal });
}

/**
 * Door B of a mounted creator; the same one when asked again.
 * @param state - what "Connect an assistant" keeps for the creator
 * @param env - the relay, the requests, the socket and the clock; the build's and the browser's own when left out
 */
export function connectRemoteDoor(state: AgentState, env: RemoteEnv = {}): RemoteDoor {
  const kept = DOORS.get(state);
  if (kept) return kept;
  const relay = env.relay === undefined ? RELAY : env.relay;
  const store = env.inbox ?? inboxStore();
  const door: Door = {
    state, prefs: state.app.context.storage.prefs, relay, env, fetcher: env.fetch ?? ((input, init) => fetch(input, init)), now: env.now ?? Date.now,
    status: relay === null ? "unavailable" : "off", code: NONE, isActive: false, link: null, run: 0, wantsCode: false, expiry: undefined, calls: new Map(), watched: new WeakSet(),
    links: createSignIns({
      state, now: env.now ?? Date.now,
      isOn: () => door.status === "on",
      send: (frame) => door.link?.send(frame) === true,
      // The device remembers only whether somebody is let in: a press on "Connect" then needs no code.
      keep(host) {
        const kept = memoryOf(door);
        if (door.isActive && kept.key !== null && kept.host !== host) writeRemoteDoor(door.prefs, { ...kept, host });
      },
    }),
    store, inbox: createInbox({ state, store, send: (frame) => door.link?.send(frame) === true, ...env.pictures }), hasInbox: false,
  };
  // A session another door starts while this one is still connecting is watched too: "Disconnect" ends both.
  state.changed.add(() => { if (door.isActive) watch(door); });
  state.app.signal.addEventListener("abort", () => {
    close(door);
    if (relay !== null) door.status = "off";
  }, { once: true });
  listen(door);
  const remote: RemoteDoor = {
    get status() { return door.status; },
    get code() { return door.code; },
    get pending() { return door.links.pending; },
    get assistants() { return door.links.assistants; },
    get hasInbox() { return door.hasInbox; },
    address: relay === null ? null : `${relay}/mcp`,
    now: door.now,
    connect: () => { connect(door, true); },
    resume: () => { connect(door, false); },
    askCode: () => { void askCode(door); },
    allow: (link) => { door.links.answer("allow", link); },
    refuse: (link) => { door.links.answer("refuse", link); },
    // What that assistant left waiting and is not yet added is not added: the relay deletes its copies with the sign-in.
    drop: (link) => { door.links.drop(link); door.inbox.endOf(link); },
    ask: () => { door.links.ask(); },
    stop() {
      if (door.relay === null) return;
      end(door);
      leaveSession(state, DOOR);
      tellChanged(state);
    },
  };
  DOORS.set(state, remote);
  return remote;
}

/**
 * Opens the link again where the door was on before (a reload, a later visit), without a tap, and tells the relay
 * what an earlier visit could not. Called when "Connect an assistant" arrives in a creator, so only while the beta
 * switch is on.
 * @param state - what "Connect an assistant" keeps for the creator
 * @param env - as for {@link connectRemoteDoor}
 */
export function resumeRemoteDoor(state: AgentState, env: RemoteEnv = {}): void {
  const door = connectRemoteDoor(state, env);
  const relay = env.relay === undefined ? RELAY : env.relay;
  if (relay === null) return;
  const { prefs } = state.app.context.storage;
  void flushForgets(prefs, relay, env.fetch ?? ((input, init) => fetch(input, init)));
  if (door.status === "off" && readRemoteDoor(prefs).isOn) door.resume();
}
