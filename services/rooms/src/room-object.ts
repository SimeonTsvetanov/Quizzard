// The Durable Object `Room`, one per PIN (docs/online/ARCHITECTURE.md §5 "Room", "Alarm"): a thin shell around
// online-core's `roomStep`. `claim` opens it for the Worker's `POST /rooms`; `fetch` accepts a socket with the Hibernation
// API; frames, closes and the alarm go to the machine through `RoomRunner`. No timers: they would keep it awake.
import type { Lang, RoomStepped, StoreOp } from "@simeonts/quizzard-quiz-online-core";
import { DurableObject } from "cloudflare:workers";
import { RoomRunner } from "./room-run.ts";
import { KEEPALIVE, NOT_TEXT, attachedOf, newConnection, replyToClose, tagOf } from "./sockets.ts";
import { RoomStore, type RowsWritten } from "./store.ts";

/** What a new room is opened with. */
export interface RoomClaim {
  /** The protocol version the host spoke. */
  readonly v: number;
  readonly lang: Lang;
  /** SHA-256 of the host key, base64url; the key itself never reaches the room. */
  readonly keyHash: string;
  /** When the room is gone whatever its state, in milliseconds since the epoch (SPEC O7). */
  readonly until: number;
}

/** The room's clock: read at every step, never kept. */
function clock(): number {
  return Date.now();
}

/**
 * Returns the creation step with the room's end moved to the one the host was told, when that is sooner: the Worker
 * hands out `until` in its `201`, and the room must not outlive it (in practice both are `now + ROOM_LIFETIME_MS`).
 * @param until - the end the Worker promised
 */
function endingBy(until: number): (stepped: RoomStepped) => RoomStepped {
  return (stepped) => {
    const row = stepped.room.stored.room;
    if (row === null || row.until <= until) return stepped;
    const capped = { ...row, until, lifetimeEnd: Math.min(row.lifetimeEnd, until) };
    const store = stepped.store.map((op): StoreOp => {
      if (op.op === "putRoom") return { op: "putRoom", row: capped };
      return op.op === "setAlarm" ? { op: "setAlarm", at: until } : op;
    });
    return { ...stepped, room: { ...stepped.room, stored: { ...stepped.room.stored, room: capped } }, store };
  };
}

/** Rows this instance wrote since it woke: as the store counted them, and as online-core's `rowsWritten` counts the same steps. */
export interface RoomRows extends RowsWritten {
  readonly machine: number;
}

/** The Durable Object behind one PIN. */
export class Room extends DurableObject<Env> {
  private readonly runner: RoomRunner;
  private readonly store: RoomStore;

  /**
   * Runs at every wake: keep-alives are answered by the runtime from here on, so they never wake the room.
   * @param ctx - the room's state
   * @param env - the Worker's bindings
   */
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(KEEPALIVE.ping, KEEPALIVE.pong));
    this.store = new RoomStore(ctx.storage);
    this.runner = new RoomRunner(ctx, this.store);
  }

  /** Rows written by this instance since it woke (the measuring game reads them; the wipe logs the store's total). */
  get rows(): RoomRows {
    return { ...this.store.rows, machine: this.runner.rowsByMachine };
  }

  /**
   * Opens the room for a host when its PIN is free: never used, or used by a room whose time has passed (that one is
   * wiped first — the second way to delete, ARCHITECTURE §5). Sets the alarm that deletes the room at `until`.
   * @param claim - the new room's version, language, key hash and end
   * @param now - milliseconds since the epoch; the caller's clock
   * @returns `true` when the room is now this host's; `false` when a live room holds the PIN
   */
  async claim(claim: RoomClaim, now: number): Promise<boolean> {
    const held = this.runner.current().stored.room;
    if (held !== null && now < held.until) return false;
    await this.runner.run({ type: "created", keyHash: claim.keyHash, lang: claim.lang, v: claim.v }, () => now, endingBy(claim.until));
    return this.runner.current().stored.room !== null;
  }

  /**
   * Accepts a socket (the Worker has checked the origin, the PIN and the rate): an opaque connection id as its tag, then
   * the machine's `opened`. A PIN without a room still gets a socket: its first frame is answered `bye none`.
   * @param request - the upgrade the Worker forwarded
   */
  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return Response.json({ error: "upgrade" }, { status: 426 });
    const { 0: client, 1: server } = new WebSocketPair();
    const conn = newConnection();
    this.ctx.acceptWebSocket(server, [tagOf(conn)]);
    await this.runner.run({ type: "opened", conn }, clock);
    return new Response(null, { status: 101, webSocket: client });
  }

  /**
   * Hands a frame to the machine as it arrived; a binary frame is read as a bad one.
   * @param ws - the socket
   * @param message - the frame
   */
  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const attached = attachedOf(ws);
    if (attached === null) return;
    await this.runner.run({ type: "frame", conn: attached.conn, text: typeof message === "string" ? message : NOT_TEXT }, clock);
  }

  /**
   * Answers the client's close, then tells the machine the socket is gone.
   * @param ws - the socket
   * @param code - the client's close code
   */
  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    replyToClose(ws, code);
    await this.closed(ws);
  }

  /**
   * Tells the machine a socket failed: it is gone, as if closed.
   * @param ws - the socket
   */
  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.closed(ws);
  }

  /** Runs at the room's end: the machine says `bye expired` and wipes; an early alarm is set again by the machine. */
  override async alarm(): Promise<void> {
    await this.runner.run({ type: "alarm" }, clock);
  }

  /**
   * A socket the client closed or that failed, handed to the machine once: one the room closed itself has no attachment
   * left (`closeFor`), and one handled here is cleared, so an error and a close for the same socket count once.
   */
  private async closed(ws: WebSocket): Promise<void> {
    const attached = attachedOf(ws);
    if (attached === null) return;
    ws.serializeAttachment(null);
    this.runner.adopt(attached);
    await this.runner.run({ type: "closed", conn: attached.conn }, clock);
  }
}
