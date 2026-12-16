// The loop around online-core's `roomStep` (docs/online/ARCHITECTURE.md §5 "Room"): hand an event in, write the rows,
// write back the changed attachments, send and close, then answer the machine's requests (`hash` → SHA-256, `mint` → a
// new seat token) as new events — until the machine is quiet. Used by the `Room` Durable Object for every entry.
import { PROTOCOL, type CloseWhy, type Out, type RoomData, type RoomEvent, type RoomStepped, roomStep, rowsSpent, rowsWritten, wrapFrame } from "@simeonts/quizzard-quiz-online-core";
import { log } from "./log.ts";
import { hashSecret, newSecret } from "./secret.ts";
import { type Attached, closeFor, saveAttachments, sendTo, socketOf, socketsOf, tagOf } from "./sockets.ts";
import type { RoomStore } from "./store.ts";

/** Changes a step before it is applied (the claim's end, `room-object.ts`); most entries pass none. */
export type StepShape = (stepped: RoomStepped) => RoomStepped;

/** What a close is logged as, for the reasons worth a line; a `bye` or a phone leaving is ordinary. */
const CLOSE_EVENTS = { bad: "socket-bad-frames", rate: "socket-flooding", key: "host-key-refused" } as const satisfies Partial<Record<CloseWhy, string>>;

/** The room in memory between entries, read again from SQLite and the attachments after the object woke. */
export class RoomRunner {
  private readonly ctx: DurableObjectState;
  private readonly store: RoomStore;
  private data: RoomData | null = null;
  private machineRows = 0;

  /**
   * Makes the runner of one room.
   * @param ctx - the room's state
   * @param store - its SQLite
   */
  constructor(ctx: DurableObjectState, store: RoomStore) {
    this.ctx = ctx;
    this.store = store;
  }

  /** The rows online-core's `rowsWritten` counts for every step this instance applied (compared with the store's own count). */
  get rowsByMachine(): number {
    return this.machineRows;
  }

  /** Returns the room as it is: from memory, or read once from SQLite and the sockets' attachments after a wake. */
  current(): RoomData {
    this.data ??= { stored: this.store.load(), sockets: socketsOf(this.ctx) };
    return this.data;
  }

  /**
   * Makes sure the room knows a socket that is closing: when its close wakes the object, the rebuild from the open
   * sockets leaves it out, yet its attachment (a confirmed answer, D1) is what the machine must write.
   * @param attached - the closing socket's connection id and attachment
   */
  adopt(attached: Attached): void {
    const room = this.current();
    if (room.sockets[attached.conn] !== undefined) return;
    this.data = { ...room, sockets: { ...room.sockets, [attached.conn]: attached.attachment } };
  }

  /**
   * Runs an event and every event its requests lead to, in order.
   * @param first - what happened
   * @param clock - the room's clock, read again for every step
   * @param shape - a change to the first step only
   */
  async run(first: RoomEvent, clock: () => number, shape?: StepShape): Promise<void> {
    const queue: RoomEvent[] = [first];
    let shaping = shape;
    for (let event = queue.shift(); event !== undefined; event = queue.shift()) {
      const before = this.current();
      const raw = roomStep(before, event, clock());
      const stepped = shaping === undefined ? raw : shaping(raw);
      shaping = undefined;
      this.data = stepped.room;
      this.machineRows += rowsWritten(stepped.store);
      await this.applyStore(before, stepped);
      saveAttachments(this.ctx, before.sockets, stepped.room.sockets);
      const version = stepped.room.stored.room?.v ?? before.stored.room?.v ?? PROTOCOL;
      queue.push(...(await this.perform(stepped.out, version)));
    }
  }

  /**
   * Writes a step's rows, logging a wipe with the rows this instance wrote and the seats it had; a room that used up its
   * rows is logged once more, with every row it wrote in its life (its own count, and the wipe).
   */
  private async applyStore(before: RoomData, stepped: RoomStepped): Promise<void> {
    await this.store.apply(stepped.store);
    for (const op of stepped.store) {
      if (op.op !== "deleteAll") continue;
      const seats = Math.max(0, op.rows - 1);
      if (op.why === "spent") log("room-over-budget", { rows: rowsSpent(before.stored) + op.rows, seats });
      log("room-wiped", { rows: this.store.rowsTotal, seats });
    }
  }

  /** Sends and closes in order; returns the events that answer the machine's `hash` and `mint` requests. */
  private async perform(outs: readonly Out[], version: number): Promise<RoomEvent[]> {
    const next: RoomEvent[] = [];
    for (const out of outs) {
      switch (out.kind) {
        case "host":
        case "phone": {
          const ws = socketOf(this.ctx, out.to);
          if (ws !== null) sendTo(ws, wrapFrame(out.message, version));
          break;
        }
        case "close":
          this.close(out.to, out.why);
          break;
        case "hash":
          next.push({ type: "hashed", conn: out.to, hash: await hashSecret(out.secret), for: out.for });
          break;
        case "mint": {
          const token = newSecret();
          next.push({ type: "minted", conn: out.to, token, tokenHash: await hashSecret(token), for: out.for });
          break;
        }
      }
    }
    return next;
  }

  private close(conn: string, why: CloseWhy): void {
    if (why === "bad" || why === "rate" || why === "key") log(CLOSE_EVENTS[why]);
    // Every socket with the tag, open or not: one the client is closing at the same moment must lose its attachment
    // too, or its close handler would drop it a second time.
    for (const ws of this.ctx.getWebSockets(tagOf(conn))) closeFor(ws, why);
  }
}
