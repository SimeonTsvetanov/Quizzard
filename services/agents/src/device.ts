// The Durable Object `Device`, one per device (its name is the SHA-256 of the device key; the key itself is only ever in
// a `hello` frame): it holds the open app's WebSocket with the Hibernation API, remembers the tools that app offers,
// passes each call to the app and matches the answer by its id. Kept in storage: the tool list (names, descriptions and
// schemas — the app's own words, never a quiz's) and the day's count of calls. A call's input and answer pass through
// memory only (docs/agents/PLAN.md §0a fence 5). No timers but a call's own wait: an idle object sleeps.
import { APP_FRAMES_PER_WINDOW, APP_FRAME_MAX_BYTES, type AppUp, BAD_FRAMES_TO_CLOSE, CALLS_PER_WINDOW, CALL_WINDOW_MS, CLOSE, FRAME_WINDOW_MS, KEEPALIVE, NO_WINDOW, PENDING_CALLS_MAX, PROTOCOL, RELAY_FRAME_MAX_BYTES, type RateWindow, type RelayDown, SPOKEN_VERSIONS, WAITING_SOCKETS_MAX, countIn, fitsBytes, isDeviceHash, readFrame, readRelayDown, versionOf, wrapFrame } from "@simeonts/quizzard-quiz-agent-link";
import { DurableObject } from "cloudflare:workers";
import { readCallTimeout, readCaps } from "./caps.ts";
import { DESK_NAME, utcDay } from "./desk.ts";
import { log } from "./log.ts";
import { hashSecret, newId } from "./secret.ts";

/** How many calls a device asks the desk for at a time: one request and two rows per block, not per call. */
export const CALL_BLOCK = 25;

/** What became of a call, as the Worker gets it; `data` is JSON text, so nothing of an answer is read here. */
export type CallAnswer =
  | { readonly kind: "result"; readonly ok: boolean; readonly text: string; readonly data: string | null }
  /** No app is connected, or it went away before it answered. */
  | { readonly kind: "absent" }
  | { readonly kind: "timeout" }
  /** Too many calls: in ten seconds (`rate`), waiting at once (`busy`), today for this device (`device`) or for everyone (`day`). */
  | { readonly kind: "limit"; readonly why: "rate" | "busy" | "device" | "day" }
  /** The name or the input cannot be sent as a call (not a tool's name, not an object, too large). */
  | { readonly kind: "input" };

/** What the device offers an assistant now. */
export interface Offered {
  /** An app is connected. */
  readonly isOpen: boolean;
  /** The connected app's tools as the JSON text of a `LinkTool[]`; `null` when no app is connected. */
  readonly tools: string | null;
  /** Set when there were too many calls in ten seconds, or the day's calls are used up, for this device or for everyone. */
  readonly limit?: "rate" | "device" | "day";
}

/** What a socket carries through hibernation. */
interface Attached {
  /** `waiting`: no `hello` yet. `app`: the device's app. */
  readonly role: "waiting" | "app";
  /** The device this object was reached as: a `hello` must hold the key of this hash. */
  readonly device: string;
  readonly frames: RateWindow;
  /** Bad frames in a row. */
  readonly bad: number;
  /** When the socket was accepted, in ms: the oldest waiting one goes first. */
  readonly at: number;
  /** The app's socket only: the day's calls as they stand, so that they outlive the object's sleep without a row written. */
  readonly calls?: Counts;
}

/** The day's calls of this device: `n` passed on, `lease` more it may pass before it asks the desk again. */
interface Counts {
  readonly day: string;
  readonly n: number;
  readonly lease: number;
}

function attachedOf(ws: WebSocket): Attached | null {
  // Safe: only `attach` below writes an attachment, and it writes an `Attached` or null.
  return ws.deserializeAttachment() as Attached | null;
}

function say(ws: WebSocket, message: RelayDown): void {
  try {
    ws.send(wrapFrame(message));
  } catch {
    // Because the socket may have closed since it was looked up: there is no one to tell.
  }
}

function end(ws: WebSocket, code: number, reason: string): void {
  ws.serializeAttachment(null);
  try {
    ws.close(code, reason);
  } catch {
    // Because a socket that is already closed needs no closing.
  }
}

/** The Durable Object behind one device. */
export class Device extends DurableObject<Env> {
  private readonly pending = new Map<string, (answer: CallAnswer) => void>();
  private window: RateWindow = NO_WINDOW;
  private counts: Counts | null = null;
  private leasing: Promise<boolean> | null = null;
  /** Sockets whose `hello` is being looked at: a second one sent meanwhile is a bad frame, not a second link. */
  private readonly greeting = new WeakSet<WebSocket>();

  /**
   * Runs at every wake: keep-alives are answered by the runtime from here on, so they never wake the object.
   * @param ctx - the device's state
   * @param env - the Worker's bindings
   */
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(KEEPALIVE.ping, KEEPALIVE.pong));
  }

  /**
   * Accepts the app's socket (the Worker has checked the origin, the device's shape and the rate): it waits for its
   * `hello`. More waiting sockets than a few close the oldest.
   * @param request - the upgrade the Worker forwarded, with `?device=` the SHA-256 this object is named by
   */
  override fetch(request: Request): Response {
    const device = new URL(request.url).searchParams.get("device") ?? "";
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket" || !isDeviceHash(device)) return Response.json({ error: "upgrade" }, { status: 426 });
    const waiting = this.ctx
      .getWebSockets()
      .map((ws) => ({ ws, attached: attachedOf(ws) }))
      .filter((socket) => socket.attached?.role === "waiting")
      .sort((a, b) => (a.attached?.at ?? 0) - (b.attached?.at ?? 0));
    for (const old of waiting.slice(0, Math.max(0, waiting.length - WAITING_SOCKETS_MAX + 1))) end(old.ws, CLOSE.bye, "waiting");
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ role: "waiting", device, frames: NO_WINDOW, bad: 0, at: Date.now() } satisfies Attached);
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
    const counted = countIn(attached.frames, Date.now(), APP_FRAMES_PER_WINDOW, FRAME_WINDOW_MS);
    if (!counted.ok) {
      log("link-flooding");
      this.dropped(ws, attached, CLOSE.flooding, "rate");
      return;
    }
    const text = typeof message === "string" ? message : "";
    const v = versionOf(text, APP_FRAME_MAX_BYTES);
    if (v !== null && !SPOKEN_VERSIONS.includes(v)) {
      say(ws, { t: "bye", why: "version" });
      this.dropped(ws, attached, CLOSE.bye, "version");
      return;
    }
    const frame = readFrame(text, "appUp", APP_FRAME_MAX_BYTES);
    if (frame === null || !(await this.take(ws, attached, frame.message))) {
      if (attached.bad + 1 >= BAD_FRAMES_TO_CLOSE) {
        log("link-bad-frames");
        this.dropped(ws, attached, CLOSE.badFrames, "frames");
      } else if (attachedOf(ws) !== null) ws.serializeAttachment({ ...attached, frames: counted.window, bad: attached.bad + 1 } satisfies Attached);
      return;
    }
    const now = attachedOf(ws);
    if (now !== null) ws.serializeAttachment({ ...now, frames: counted.window, bad: 0 } satisfies Attached);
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
   * What the device offers an assistant now; counted as one of the day's calls.
   * @param now - milliseconds since the epoch; the caller's clock
   */
  async offered(now: number): Promise<Offered> {
    const admitted = await this.admit(now);
    const isOpen = this.app() !== null;
    if (admitted !== "ok") return { isOpen, tools: null, limit: admitted };
    return { isOpen, tools: isOpen ? (this.ctx.storage.kv.get<string>("tools") ?? "[]") : null };
  }

  /**
   * Passes a call to the app and waits for its answer, at most `CALL_TIMEOUT_MS`.
   * @param name - the tool's name
   * @param input - the call's input as JSON text
   * @param now - milliseconds since the epoch; the caller's clock
   */
  async call(name: string, input: string, now: number): Promise<CallAnswer> {
    const admitted = await this.admit(now);
    if (admitted !== "ok") return { kind: "limit", why: admitted };
    const app = this.app();
    if (app === null) {
      log("call-absent");
      return { kind: "absent" };
    }
    if (this.pending.size >= PENDING_CALLS_MAX) return { kind: "limit", why: "busy" };
    const frame = callFrame(name, input);
    if (frame === null) return { kind: "input" };
    return new Promise<CallAnswer>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(frame.id);
        log("call-timeout");
        say(app, { t: "cancel", id: frame.id });
        resolve({ kind: "timeout" });
      }, readCallTimeout(this.env.CALL_TIMEOUT_MS));
      this.pending.set(frame.id, (answer) => {
        clearTimeout(timer);
        this.pending.delete(frame.id);
        resolve(answer);
      });
      try {
        app.send(frame.text);
      } catch {
        // Because the socket closed between the lookup and the send: the app is not there.
        this.pending.get(frame.id)?.({ kind: "absent" });
      }
    });
  }

  /**
   * Tells the app an assistant signed in with its code.
   * @param host - where the sign-in went back to
   */
  linked(host: string): void {
    const app = this.app();
    const message = readRelayDown({ t: "linked", host });
    if (app !== null && message !== null) say(app, message);
  }

  /** Forgets the device ("Disconnect"): every socket is told and closed, waiting calls end, what was kept is deleted. */
  async forget(): Promise<void> {
    for (const ws of this.ctx.getWebSockets()) {
      say(ws, { t: "bye", why: "disconnected" });
      end(ws, CLOSE.bye, "disconnected");
    }
    this.failPending();
    this.counts = null;
    this.window = NO_WINDOW;
    await this.ctx.storage.deleteAll();
  }

  /** The device's app socket, when one is open. */
  private app(): WebSocket | null {
    return this.ctx.getWebSockets().find((ws) => attachedOf(ws)?.role === "app") ?? null;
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
    if (message.t !== "result") return false;
    // An answer nobody waits for (its call's time was up) is dropped: it is not a bad frame.
    this.pending.get(message.id)?.({ kind: "result", ok: message.ok, text: message.text, data: message.data === undefined ? null : JSON.stringify(message.data) });
    return true;
  }

  /** Takes a `hello`: the key must be this device's, the day must have a link left; an older app socket is replaced. */
  private async hello(ws: WebSocket, attached: Attached, message: Extract<AppUp, { t: "hello" }>): Promise<boolean> {
    if ((await hashSecret(message.key)) !== attached.device) {
      log("link-key-refused");
      end(ws, CLOSE.badFrames, "key");
      return true;
    }
    const taken = await this.env.DESK.getByName(DESK_NAME).takeLink(Date.now());
    if (!taken.ok) {
      log(taken.why === "links" ? "links-full" : "rows-full");
      say(ws, { t: "bye", why: "budget" });
      end(ws, CLOSE.bye, "budget");
      return true;
    }
    // The day's calls so far, from the app that is replaced or from storage, go on with this socket.
    const calls = this.restore(utcDay(Date.now()));
    for (const other of this.ctx.getWebSockets()) {
      if (other === ws || attachedOf(other)?.role !== "app") continue;
      log("link-replaced");
      say(other, { t: "bye", why: "replaced" });
      end(other, CLOSE.bye, "replaced");
    }
    this.failPending();
    const tools = JSON.stringify(message.tools);
    if (this.ctx.storage.kv.get<string>("tools") !== tools) this.ctx.storage.kv.put("tools", tools);
    ws.serializeAttachment({ ...attached, role: "app", calls } satisfies Attached);
    say(ws, { t: "welcome" });
    log("link-opened", { linksToday: taken.links, tools: message.tools.length });
    return true;
  }

  /** Closes a socket from this side and does what its going asks for. */
  private dropped(ws: WebSocket, attached: Attached, code: number, reason: string): void {
    end(ws, code, reason);
    this.gone(attached);
  }

  /** An app socket that is gone: its waiting calls end as "absent", and the day's count is kept for the next link. */
  private gone(attached: Attached): void {
    if (attached.role !== "app") return;
    this.failPending();
    const calls = this.counts ?? attached.calls;
    if (calls !== undefined && calls.n + calls.lease > 0) this.ctx.storage.kv.put("calls", calls);
  }

  private failPending(): void {
    for (const resolve of [...this.pending.values()]) resolve({ kind: "absent" });
  }

  /**
   * The day's calls as they stand: from memory, else from the app's socket (it outlives the object's sleep), else from
   * what the last app left in storage when it went.
   */
  private restore(day: string): Counts {
    if (this.counts?.day === day) return this.counts;
    const app = this.app();
    const carried = [app === null ? undefined : attachedOf(app)?.calls, this.ctx.storage.kv.get<Counts>("calls")].find((calls) => calls?.day === day);
    this.counts = carried ?? { day, n: 0, lease: 0 };
    return this.counts;
  }

  /** Keeps the day's calls in memory and on the app's socket. */
  private keep(counts: Counts): void {
    this.counts = counts;
    const app = this.app();
    const attached = app === null ? null : attachedOf(app);
    if (app !== null && attached !== null) app.serializeAttachment({ ...attached, calls: counts } satisfies Attached);
  }

  /** Asks the desk for a block of the day's calls; `false` when the day has none left. */
  private async lease(day: string, perLink: number, now: number): Promise<boolean> {
    const granted = await this.env.DESK.getByName(DESK_NAME).takeCalls(Math.min(CALL_BLOCK, perLink - this.restore(day).n), now);
    if (granted <= 0) return false;
    const counts = this.restore(day);
    this.keep({ ...counts, lease: counts.lease + granted });
    return true;
  }

  /**
   * Admits one call or tool list: not too many in ten seconds, and — while an app is connected, so that the call costs
   * more than this answer — one of the day's calls, for which the desk is asked a block at a time. With no app there is
   * nothing to pass on and nothing is counted: the answer is the one sentence.
   */
  private async admit(now: number): Promise<"ok" | "rate" | "device" | "day"> {
    const counted = countIn(this.window, now, CALLS_PER_WINDOW, CALL_WINDOW_MS);
    this.window = counted.window;
    if (!counted.ok) return "rate";
    if (this.app() === null) return "ok";
    const day = utcDay(now);
    const perLink = readCaps(this.env).callsPerLink;
    // Calls that arrive together wait for ONE block, so they never ask the desk for more than they use.
    while (this.restore(day).lease <= 0) {
      if (this.restore(day).n >= perLink) return "device";
      this.leasing ??= this.lease(day, perLink, now).finally(() => {
        this.leasing = null;
      });
      if (!(await this.leasing)) {
        log("calls-full");
        return "day";
      }
    }
    const counts = this.restore(day);
    this.keep({ day, n: counts.n + 1, lease: counts.lease - 1 });
    return "ok";
  }
}

/** Writes a `call` frame with a new id; `null` when the name or the input cannot be one. */
function callFrame(name: string, input: string): { readonly id: string; readonly text: string } | null {
  if (!fitsBytes(input, RELAY_FRAME_MAX_BYTES)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    // Because an input that is not JSON cannot be a call.
    return null;
  }
  const id = newId();
  const message = readRelayDown({ t: "call", id, name, input: parsed });
  return message === null ? null : { id, text: wrapFrame(message, PROTOCOL) };
}
