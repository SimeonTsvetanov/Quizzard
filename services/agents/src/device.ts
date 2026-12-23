// The Durable Object `Device`, one per device (its name is the SHA-256 of the device key; the key itself is only ever in
// a `hello` frame): it holds the open app's WebSocket with the Hibernation API, remembers the tools that app offers and
// the assistants' sign-ins the person allowed, passes each call to the app and matches the answer by its id.
// Kept in storage: the tool list of the app's last `hello` (names, descriptions and schemas — the app's own words, never
// a quiz's; listed to a signed-in assistant also while the app is closed), the sign-ins
// (an id, a host, a name, a moment), the day's count of calls and of links. A call's input and answer pass through memory
// only (docs/agents/PLAN.md §0a fence 5) — with one exception since 2026-12-23, the inbox (SPEC §4d): a NEW quiz an
// assistant makes while the app is closed is checked in memory with the app's own code (closed.ts), sealed to the public
// key the app sent in its `hello` (seal.ts) and kept as those sealed bytes — at most `INBOX_MAX` of them, each for at
// most `INBOX_KEEP_MS` — until the app connects, takes it and answers `took`. The relay keeps no key that opens them.
// A typed code alone reaches nothing (the security review of 2026-12-23): the sign-in it makes waits here until the app
// answers `allow`, for ten minutes; a token whose sign-in is not in this object's list is refused, whatever the sign-in
// library still keeps of it — so "Disconnect", which empties the list first, cannot lose to a refresh in flight.
// Timers: a call's own wait, which is counted against the day's waiting time (the object cannot sleep meanwhile), and
// one alarm for everything that must end by itself — a socket without a `hello`, a sign-in nobody answered, an allowed
// sign-in whose grant has ended, and the whole record: a device with no socket and no sign-in left is deleted at most
// `DEVICE_IDLE_DAYS` after its app last connected (nobody has to press "Disconnect"). An idle object sleeps.
import { type AppUp, APP_FRAMES_PER_WINDOW, APP_FRAME_MAX_BYTES, BAD_FRAMES_TO_CLOSE, CALLS_PER_WINDOW, CALL_WINDOW_MS, CLOSE, FRAME_SLACK, FRAME_WINDOW_MS, HELLO_WAIT_MS, KEEPALIVE, type LinkAsk, NO_WINDOW, PENDING_CALLS_MAX, type RateWindow, SPOKEN_VERSIONS, countIn, isDeviceHash, readFrame, readRelayDown, versionOf } from "@simeonts/quizzard-quiz-agent-link";
import { DurableObject } from "cloudflare:workers";
import type { CallAnswer, Offered } from "./answer.ts";
import { Budget } from "./budget.ts";
import { readCallTimeout, readCaps } from "./caps.ts";
import { DESK_NAME, RELINK_FREE_MAX, RELINK_WINDOW_MS, utcDay } from "./desk.ts";
import { log } from "./log.ts";
import { DEVICE_IDLE_MS, look, sift } from "./idle.ts";
import { revokeLink, storageFor } from "./oauth.ts";
import { Inbox } from "./inbox.ts";
import { importInboxKey } from "./seal.ts";
import { hashSecret } from "./secret.ts";
import { SignIns } from "./sign-ins.ts";
import { type Attached, type Opened, attachedOf, callFrame, countTimeout, end, endOldestWaiting, endSilent, owe, replaceOthers, say, sayLinks } from "./socket.ts";

export type { CallAnswer, Offered } from "./answer.ts";

/** Ids of calls whose time was up that are remembered, so that a late answer is not taken for a made-up one. */
const LATE_MAX = 32;

/** The Durable Object behind one device. */
export class Device extends DurableObject<Env> {
  private readonly pending = new Map<string, (answer: CallAnswer) => void>();
  /** When each waiting call was sent, in ms. */
  private readonly sent = new Map<string, number>();
  /** Ids of calls whose time was up, newest last: their answers may still come. Lost when the object sleeps. */
  private readonly late = new Set<string>();
  private window: RateWindow = NO_WINDOW;
  private readonly budget: Budget;
  private readonly signIns: SignIns;
  private readonly inbox: Inbox;
  /** Sockets whose `hello` is being looked at: a second one sent meanwhile is a bad frame, not a second link. */
  private readonly greeting = new WeakSet<WebSocket>();

  /**
   * Runs at every wake: keep-alives are answered by the runtime from here on, so they never wake the object.
   * @param ctx - the device's state
   * @param env - the Worker's bindings
   */
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.budget = new Budget(ctx, env);
    // A sign-in that leaves the list — ended, refused, pushed out, its grant over — takes what it left waiting with it.
    this.signIns = new SignIns(ctx.storage, (links) => { this.inbox.endOf(links); });
    this.inbox = new Inbox(ctx.storage, env, this.signIns, { app: () => this.app(), schedule: (now) => this.schedule(now) });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(KEEPALIVE.ping, KEEPALIVE.pong));
  }

  /**
   * Accepts the app's socket (the Worker has checked the origin, the device's shape, the rate and the day's links): it
   * waits for its `hello`, for a few seconds. More waiting sockets than a few close the oldest.
   * @param request - the upgrade the Worker forwarded, with `?device=` the SHA-256 this object is named by
   */
  override async fetch(request: Request): Promise<Response> {
    const device = new URL(request.url).searchParams.get("device") ?? "";
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket" || !isDeviceHash(device)) return Response.json({ error: "upgrade" }, { status: 426 });
    endOldestWaiting(this.ctx.getWebSockets());
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ role: "waiting", device, frames: NO_WINDOW, bad: 0, at: Date.now(), got: 0, owed: 0, timeouts: 0 } satisfies Attached);
    await this.schedule(Date.now());
    return new Response(null, { status: 101, webSocket: client });
  }

  /**
   * Reads a frame of the app: counts it, refuses a version it does not read, then acts on it.
   * @param ws - the socket
   * @param message - the frame
   */
  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const attached = attachedOf(ws);
    if (attached === null) return;
    // A socket is owed nothing but answers: one that sends more than it was asked for, and a few, is closed for good.
    const got = attached.got + 1;
    const counted = countIn(attached.frames, Date.now(), APP_FRAMES_PER_WINDOW, FRAME_WINDOW_MS);
    if (!counted.ok || got > attached.owed + FRAME_SLACK) {
      log("link-flooding");
      this.dropped(ws, attached, CLOSE.flooding, "rate");
      return;
    }
    // Counted before anything is awaited, so that frames that arrive together each see the ones before.
    ws.serializeAttachment({ ...attached, frames: counted.window, got } satisfies Attached);
    const text = typeof message === "string" ? message : "";
    const v = versionOf(text, APP_FRAME_MAX_BYTES);
    if (v !== null && !SPOKEN_VERSIONS.includes(v)) {
      say(ws, { t: "bye", why: "version" });
      this.dropped(ws, attached, CLOSE.bye, "version");
      return;
    }
    const frame = readFrame(text, "appUp", APP_FRAME_MAX_BYTES);
    const isGood = frame !== null && (await this.take(ws, attached, frame.message));
    // Read again: the frame's own work (a `hello`, a call that was sent meanwhile) may have written the attachment.
    const now = attachedOf(ws);
    if (now === null) return;
    if (isGood) {
      if (now.bad !== 0) ws.serializeAttachment({ ...now, bad: 0 } satisfies Attached);
    } else if (now.bad + 1 >= BAD_FRAMES_TO_CLOSE) {
      log("link-bad-frames");
      this.dropped(ws, now, CLOSE.badFrames, "frames");
    } else ws.serializeAttachment({ ...now, bad: now.bad + 1 } satisfies Attached);
  }

  /**
   * Answers the client's close; an app that goes takes its waiting calls with it.
   * @param ws - the socket
   * @param code - the client's close code
   */
  override webSocketClose(ws: WebSocket, code: number): void {
    const attached = attachedOf(ws);
    // 1005 and 1006 are never sent: they stand for "no code" and "connection lost".
    end(ws, code === 1005 || code === 1006 ? 1000 : code, "");
    if (attached !== null) this.gone(attached);
  }

  /**
   * A socket that failed is gone, as if closed.
   * @param ws - the socket
   */
  override webSocketError(ws: WebSocket): void {
    const attached = attachedOf(ws);
    ws.serializeAttachment(null);
    if (attached !== null) this.gone(attached);
  }

  /**
   * Ends what must end by itself: sockets that said no `hello` in time; sign-ins nobody answered in ten minutes (their
   * grants are revoked); allowed sign-ins whose grants have ended; and, when no socket and no sign-in is left and the
   * app has not connected for `DEVICE_IDLE_DAYS`, the whole record. Sets itself again while anything is kept.
   */
  override async alarm(): Promise<void> {
    const now = Date.now();
    endSilent(this.ctx.getWebSockets(), now);
    const over = this.signIns.expire(now);
    for (const link of over) await this.revoke(link);
    if (over.length > 0) log("link-unanswered", { dropped: over.length });
    this.inbox.expire(now);
    // The record itself: sign-ins whose grants have ended leave the list, and a device nobody uses any more ends here.
    const app = this.app();
    const looked = await look({ app, sockets: this.ctx.getWebSockets().length, signIns: this.signIns, storage: this.ctx.storage, env: this.env }, now);
    if (looked.next === null) return;
    if (app !== null && looked.dropped.length > 0) sayLinks(app, this.signIns.allowed());
    await this.schedule(now, looked.next);
  }

  /**
   * What the device offers an assistant now; counted as one of the day's calls when an app is connected and the
   * sign-in is allowed. The tool list is the one the app sent in its last `hello`, kept in storage: a sign-in that still
   * waits and one whose app is closed get it too, because an assistant's client asks for the list once, often before the
   * person's yes, and keeps it (DECISIONS 2026-12-23). The list is the app's fixed catalogue, never a quiz; what stays
   * shut until `allow` is `call`.
   * @param link - the id of the token's sign-in
   * @param now - milliseconds since the epoch; the caller's clock
   */
  async offered(link: string, now: number): Promise<Offered> {
    const admitted = await this.admit(link, now, false);
    const isOpen = this.app() !== null;
    if (admitted === "unknown") return { state: admitted, isOpen, tools: null, inbox: null };
    if (admitted !== "ok" && admitted !== "pending") return { state: "allowed", isOpen, tools: null, inbox: null, limit: admitted };
    const inbox = this.inbox.key() === undefined ? null : this.inbox.waiting(now).length;
    return { state: admitted === "pending" ? "pending" : "allowed", isOpen, tools: this.ctx.storage.kv.get<string>("tools") ?? null, inbox };
  }

  /**
   * Passes a call to the app and waits for its answer, at most `CALL_TIMEOUT_MS`. With no app connected the device
   * answers itself (`closed`): the guide, a new quiz for the inbox, or the sentence that says what needs the app.
   * @param link - the id of the token's sign-in
   * @param name - the tool's name
   * @param input - the call's input as JSON text
   * @param now - milliseconds since the epoch; the caller's clock
   */
  async call(link: string, name: string, input: string, now: number): Promise<CallAnswer> {
    const admitted = await this.admit(link, now, true);
    if (admitted === "unknown" || admitted === "pending") return { kind: admitted };
    if (admitted !== "ok") return { kind: "limit", why: admitted };
    const app = this.app();
    if (app === null) return this.inbox.closed(link, name, input, now);
    if (this.pending.size >= PENDING_CALLS_MAX) return { kind: "limit", why: "busy" };
    const frame = callFrame(name, input);
    if (frame === null) return { kind: "input" };
    const limit = readCallTimeout(this.env.CALL_TIMEOUT_MS);
    const started = Date.now();
    const answer = await new Promise<CallAnswer>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(frame.id);
        log("call-timeout");
        say(app, { t: "cancel", id: frame.id });
        this.timedOut(app, frame.id);
        resolve({ kind: "timeout" });
      }, limit);
      this.pending.set(frame.id, (result) => {
        clearTimeout(timer);
        this.pending.delete(frame.id);
        resolve(result);
      });
      this.sent.set(frame.id, started);
      try {
        app.send(frame.text);
        owe(app, 1);
      } catch {
        // Because the socket closed between the lookup and the send: the app is not there.
        this.pending.get(frame.id)?.({ kind: "absent" });
      }
    });
    // What the call did not use of the wait it was admitted with stays with the device for its next calls. (When the
    // app went meanwhile, `gone` has already taken this call's part and given the rest back.)
    if (this.sent.delete(frame.id)) this.budget.spend(Math.min(limit, Math.max(0, Date.now() - started)));
    return answer;
  }

  /**
   * Keeps a sign-in that someone made with this device's code, and asks the app about it: until the app answers
   * `allow`, its token can call no tool; unanswered, it ends in ten minutes. A ninth sign-in ends the oldest (a waiting one
   * before an allowed one).
   * @param device - the SHA-256 of the device key, as the grant names its user
   * @param ask - the sign-in's id, where it went back to, and what the client calls itself
   * @param now - milliseconds since the epoch; the caller's clock
   */
  async asked(device: string, ask: LinkAsk, now: number): Promise<void> {
    const message = readRelayDown({ t: "asking", ...ask });
    if (message?.t !== "asking" || !isDeviceHash(device)) return;
    const ended = this.signIns.add(message, now);
    if (this.ctx.storage.kv.get<string>("device") !== device) this.ctx.storage.kv.put("device", device);
    await this.schedule(now);
    const app = this.app();
    if (app !== null) {
      say(app, message);
      owe(app, 1);
      if (ended.some(([, one]) => one.state === "allowed")) sayLinks(app, this.signIns.allowed());
    }
    for (const [link] of ended) await this.revoke(link);
  }

  /**
   * Since when a sign-in is in the device's list (waiting or allowed), in ms: asked before its token is refreshed,
   * which also needs its age (oauth.ts: a sign-in has a longest life).
   * @param link - the sign-in's id
   * @param now - milliseconds since the epoch; the caller's clock
   * @returns `null` when the device does not know the sign-in (any more)
   */
  since(link: string, now: number): number | null {
    return this.signIns.stateOf(link, now) === "unknown" ? null : (this.signIns.get(link)?.since ?? null);
  }

  /**
   * Forgets the device ("Disconnect"). The list of sign-ins goes first and for good: whatever a refresh in flight still
   * writes into the sign-in library's records, its token names a sign-in this device no longer knows. Then every socket
   * is told and closed, waiting calls end, and what was kept is deleted.
   */
  async forget(): Promise<void> {
    this.signIns.clear();
    const counts = this.budget.reset();
    for (const ws of this.ctx.getWebSockets()) {
      say(ws, { t: "bye", why: "disconnected" });
      end(ws, CLOSE.bye, "disconnected");
    }
    this.failPending();
    this.window = NO_WINDOW;
    this.late.clear();
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    if (counts !== null && counts.wait > 0) await this.env.DESK.getByName(DESK_NAME).returnWait(counts.wait, counts.day, Date.now());
  }

  /** The device's app socket, when one is open. */
  private app(): WebSocket | null {
    return this.ctx.getWebSockets().find((ws) => attachedOf(ws)?.role === "app") ?? null;
  }

  /** Ends the grant of a sign-in in the sign-in library's records. */
  private async revoke(link: string): Promise<void> {
    const device = this.ctx.storage.kv.get<string>("device") ?? this.ctx.getWebSockets().map((ws) => attachedOf(ws)?.device).find((hash) => hash !== undefined);
    if (device !== undefined) await revokeLink({ ...this.env, OAUTH_KV: storageFor(this.env) }, device, link);
  }

  /**
   * Sets the alarm to the next moment something must end by itself — a socket's time to say `hello`, a waiting
   * sign-in's ten minutes, a waiting quiz's seven days, the look at the record itself — unless it is already set to then or sooner. (An alarm is a
   * row written: no more than needed.) Whatever the object keeps, an alarm is set: nothing stays for ever.
   * @param now - milliseconds since the epoch
   * @param look - when the record is looked at next (`alarm`); `DEVICE_IDLE_DAYS` from now when nothing says sooner
   */
  private async schedule(now: number, look = now + DEVICE_IDLE_MS): Promise<void> {
    const sockets = this.ctx.getWebSockets().map((ws) => attachedOf(ws)).flatMap((attached) => (attached?.role === "waiting" ? [attached.at + HELLO_WAIT_MS] : []));
        const next = Math.max(now, Math.min(look, ...sockets, ...this.signIns.ends(), ...this.inbox.ends()));
    const set = await this.ctx.storage.getAlarm();
    if (set === null || set > next) await this.ctx.storage.setAlarm(next);
  }

  /** Acts on a checked frame; `false` = a frame that has no place here (counted as bad). */
  private async take(ws: WebSocket, attached: Attached, message: AppUp): Promise<boolean> {
    if (message.t === "bye") {
      this.dropped(ws, attached, 1000, "bye");
      return true;
    }
    if (attached.role === "waiting") {
      if (message.t !== "hello" || this.greeting.has(ws)) return false;
      this.greeting.add(ws);
      try {
        return await this.hello(ws, attached, message);
      } finally {
        this.greeting.delete(ws);
      }
    }
    if (message.t === "hello") return false;
    if (message.t === "result") return this.result(ws, message);
    if (message.t === "took" || message.t === "dropped") return this.inbox.settled(message);
    return this.answer(ws, message);
  }

  /**
   * Takes the answer to a call: one that waits gets it; one whose time was just up is dropped quietly; an answer to
   * a call that was never sent is a bad frame.
   */
  private result(ws: WebSocket, message: Extract<AppUp, { t: "result" }>): boolean {
    const waiting = this.pending.get(message.id);
    if (waiting === undefined) return this.late.delete(message.id);
    const attached = attachedOf(ws);
    if (attached !== null && attached.timeouts !== 0) ws.serializeAttachment({ ...attached, timeouts: 0 } satisfies Attached);
    waiting({ kind: "result", ok: message.ok, text: message.text, data: message.data === undefined ? null : JSON.stringify(message.data) });
    return true;
  }

  /** Takes the person's answer about a sign-in: allow a waiting one, refuse it, or drop one they allowed before. */
  private async answer(ws: WebSocket, message: Extract<AppUp, { t: "allow" | "refuse" | "drop" }>): Promise<boolean> {
    // An id this device does not keep (its ten minutes were up, or it is another device's): nothing to do, nothing to tell.
    if (message.t === "allow") {
      const allowed = this.signIns.allow(message.link, Date.now());
      if (allowed === undefined) return true;
      log("link-allowed");
      say(ws, { t: "linked", host: allowed.host });
      sayLinks(ws, this.signIns.allowed());
      return true;
    }
    const removed = this.signIns.remove(message.link);
    if (removed === undefined) return true;
    log(message.t === "refuse" ? "link-refused" : "link-dropped");
    if (removed.state === "allowed") sayLinks(ws, this.signIns.allowed());
    await this.revoke(message.link);
    return true;
  }

  /**
   * Takes a `hello`: the key must be this device's, and the device must have a link left of its day; an older app
   * socket is replaced. The app is then told what it allowed and asked about every sign-in that still waits.
   */
  private async hello(ws: WebSocket, attached: Attached, message: Extract<AppUp, { t: "hello" }>): Promise<boolean> {
    if ((await hashSecret(message.key)) !== attached.device) {
      log("link-key-refused");
      end(ws, CLOSE.badFrames, "key");
      return true;
    }
    const now = Date.now();
    const day = utcDay(now);
    // Before the app is told its list: an assistant whose grant has ended is not shown as connected.
    const check = (await sift(this.signIns, this.ctx.storage, this.env, now)).next;
    // Counted here, where the key was shown, and kept by the device itself: nobody else can use up a device's links.
    // An app that reconnects within a short while of a counted link is the same link, as at the desk.
    // Looked at before anything is counted, and with no `await` after the count is read.
    const sentKey = message.inboxKey !== undefined && (await importInboxKey(message.inboxKey)) !== null ? message.inboxKey : undefined;
    const opened = this.ctx.storage.kv.get<Opened>("opened");
    const today = opened?.day === day ? opened : { day, n: 0, at: 0, free: 0 };
    const isAgain = now - today.at < RELINK_WINDOW_MS && today.free < RELINK_FREE_MAX;
    if (!isAgain && today.n >= readCaps(this.env).linksPerDevice) {
      log("links-full");
      say(ws, { t: "bye", why: "budget" });
      end(ws, CLOSE.bye, "budget");
      return true;
    }
    const inboxKey = this.inbox.keyAfter(sentKey);
    const counted = isAgain ? { day, n: today.n, at: today.at, free: today.free + 1 } : { day, n: today.n + 1, at: now, free: 0 };
    this.ctx.storage.kv.put("opened", { ...counted, ...(inboxKey === undefined ? {} : { inboxKey }) } satisfies Opened);
    // The day's calls so far, from the app that is replaced or from storage, go on with this socket.
    const calls = this.budget.restore(day);
    replaceOthers(this.ctx.getWebSockets(), ws);
    this.failPending();
    const tools = JSON.stringify(message.tools);
    if (this.ctx.storage.kv.get<string>("tools") !== tools) this.ctx.storage.kv.put("tools", tools);
    ws.serializeAttachment({ ...(attachedOf(ws) ?? attached), role: "app", calls, check } satisfies Attached);
    say(ws, { t: "welcome" });
    sayLinks(ws, this.signIns.allowed());
    const waiting = this.signIns.waiting(now);
    for (const ask of waiting) say(ws, { t: "asking", ...ask });
    owe(ws, waiting.length);
    this.inbox.say(ws, this.inbox.waiting(now));
    log("link-opened", { tools: message.tools.length });
    return true;
  }

  /** Counts a call whose time was up: three in a row end the link, so that an app that hangs keeps nothing awake. */
  private timedOut(app: WebSocket, id: string): void {
    this.late.add(id);
    for (const old of [...this.late].slice(0, Math.max(0, this.late.size - LATE_MAX))) this.late.delete(old);
    const attached = countTimeout(app);
    if (attached === null) return;
    log("link-silent");
    say(app, { t: "bye", why: "silent" });
    this.dropped(app, attached, CLOSE.bye, "silent");
  }

  /** Closes a socket from this side and does what its going asks for. */
  private dropped(ws: WebSocket, attached: Attached, code: number, reason: string): void {
    end(ws, code, reason);
    this.gone(attached);
  }

  /**
   * An app socket that is gone: its waiting calls end as "absent", the waiting time it was handed and did not use goes
   * back to the desk, and the day's count is kept for the next link.
   */
  private gone(attached: Attached): void {
    if (attached.role !== "app") return;
    const now = Date.now();
    const full = readCallTimeout(this.env.CALL_TIMEOUT_MS);
    // What the calls that end with the app have waited so far is used; `call` finds them gone from `sent` and adds nothing.
    const used = [...this.sent.values()].reduce((sum, started) => sum + Math.min(full, Math.max(0, now - started)), 0);
    this.sent.clear();
    this.failPending();
    this.budget.close(attached.calls, used, now);
  }

  private failPending(): void {
    for (const resolve of [...this.pending.values()]) resolve({ kind: "absent" });
  }

  /**
   * Admits one call or tool list. First the ten-second window; then the token's sign-in, which the person must have
   * allowed in the app; then — while an app is connected, so that the call costs more than this answer — one of the
   * day's calls and, for a call that will wait for the app, a full wait of the day's waiting time beside the full waits
   * of the calls already waiting. The desk is asked a block at a time. With no app there is nothing to pass on: the
   * call is counted in memory against the device's calls of the day (no row, no request to the desk), and the answer
   * is a sentence, or a quiz for the inbox, which the desk counts (`keep`).
   */
  private async admit(link: string, now: number, waits: boolean): Promise<"ok" | "rate" | "device" | "day" | "pending" | "unknown"> {
    const counted = countIn(this.window, now, CALLS_PER_WINDOW, CALL_WINDOW_MS);
    this.window = counted.window;
    if (!counted.ok) return "rate";
    const state = this.signIns.stateOf(link, now);
    if (state !== "allowed") return state;
    if (this.app() === null) return this.budget.takeClosed(utcDay(now));
    const taken = await this.budget.take(utcDay(now), () => (waits ? this.pending.size + 1 : 0), now);
    if (taken === "day") log("calls-full");
    return taken;
  }
}
