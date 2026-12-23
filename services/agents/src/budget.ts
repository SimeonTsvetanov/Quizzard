// A device's share of the day (device.ts): how many calls it has passed on, how many more it may pass, and for how long
// they may wait for the app — each handed out by the desk a block at a time, so that a call costs no request to the desk
// and no row. Waiting time is the day's scarce thing: a device's object cannot sleep while a call waits, and awake time
// is what the plan bills (GB-s). What a device was handed and did not use goes back when its app goes.
import { readCallTimeout, readCaps } from "./caps.ts";
import { DESK_NAME } from "./desk.ts";
import { type Attached, type Counts, attachedOf } from "./socket.ts";

/** How many calls a device asks the desk for at a time: one request and one row per block, not per call. */
export const CALL_BLOCK = 25;
/**
 * How many full waits (`CALL_TIMEOUT_MS` each) a device asks the desk for at a time. A call is admitted only while the
 * device holds a full wait for it and for every call already waiting, and gives back what it did not use.
 */
export const WAIT_BLOCK = 4;

/** The day's calls and waiting time of one device. */
export class Budget {
  private readonly ctx: DurableObjectState;
  private readonly env: Env;
  private counts: Counts | null = null;
  private leasing: Promise<boolean> | null = null;
  /** Calls answered while no app was connected, in memory only: no row is written for them, so the count ends when the object sleeps. */
  private closed = { day: "", n: 0 };

  /**
   * @param ctx - the device's state
   * @param env - the Worker's bindings
   */
  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }

  /**
   * Takes one of the day's calls and, for a call that will wait for the app, makes sure the device holds a full wait
   * for it beside the full waits of the calls already waiting. The desk is asked a block at a time; calls that arrive
   * together wait for ONE block, so they never ask the desk for more than they use.
   * @param day - the UTC day
   * @param waiting - how many calls will be waiting with this one; 0 for a tool list, which does not wait
   * @param now - milliseconds since the epoch; the caller's clock
   * @returns "ok", or whose limit is reached: this device's calls of the day, or everyone's calls or waiting time
   */
  async take(day: string, waiting: () => number, now: number): Promise<"ok" | "device" | "day"> {
    const perLink = readCaps(this.env).callsPerLink;
    const full = readCallTimeout(this.env.CALL_TIMEOUT_MS);
    const need = (): number => waiting() * full;
    while (this.restore(day).lease <= 0 || this.restore(day).wait < need()) {
      const counts = this.restore(day);
      if (counts.lease <= 0 && counts.n >= perLink) return "device";
      this.leasing ??= this.lease(day, counts.lease <= 0 ? Math.min(CALL_BLOCK, perLink - counts.n) : 0, Math.max(0, Math.max(need(), WAIT_BLOCK * full) - counts.wait), now).finally(() => {
        this.leasing = null;
      });
      if (!(await this.leasing)) return "day";
    }
    const counts = this.restore(day);
    this.keep({ ...counts, n: counts.n + 1, lease: counts.lease - 1 });
    return "ok";
  }

  /**
   * Counts a call or tool list that comes while no app is connected against the device's calls of the day
   * (`CALLS_PER_LINK`), beside the ones its app took: an assistant that asks a closed app again and again is told to
   * stop for the day. Kept in memory — a count that survives the object's sleep would be a row per call.
   * @param day - the UTC day
   * @returns "ok", or "device" when the device has had its calls of the day
   */
  takeClosed(day: string): "ok" | "device" {
    if (this.closed.day !== day) this.closed = { day, n: 0 };
    if (this.restore(day).n + this.closed.n >= readCaps(this.env).callsPerLink) return "device";
    this.closed.n += 1;
    return "ok";
  }

  /**
   * The day's calls as they stand: from memory, else from the app's socket (it outlives the object's sleep), else from
   * what the last app left in storage when it went.
   * @param day - the UTC day
   */
  restore(day: string): Counts {
    if (this.counts?.day === day) return this.counts;
    const carried = [this.onSocket(), this.ctx.storage.kv.get<Counts>("calls")].find((calls) => calls?.day === day);
    this.counts = carried ?? { day, n: 0, lease: 0, wait: 0 };
    return this.counts;
  }

  /**
   * Takes from the device's waiting time what a call used of it.
   * @param ms - how long the call waited
   */
  spend(ms: number): void {
    const counts = this.counts;
    if (counts === null || counts.wait <= 0) return;
    this.keep({ ...counts, wait: Math.max(0, counts.wait - ms) });
  }

  /**
   * The app is gone: the day's count is kept for the next link, and the waiting time that was handed out and not used
   * goes back to the desk.
   * @param carried - the counts the app's socket carried
   * @param used - ms the calls that ended with the app had waited
   * @param now - milliseconds since the epoch
   */
  close(carried: Counts | undefined, used: number, now: number): void {
    const calls = this.counts ?? carried;
    if (calls === undefined) return;
    const back = Math.max(0, calls.wait - used);
    const left: Counts = { ...calls, wait: 0 };
    this.counts = left;
    if (left.n + left.lease > 0) this.ctx.storage.kv.put("calls", left);
    if (back > 0) this.ctx.waitUntil(this.env.DESK.getByName(DESK_NAME).returnWait(back, calls.day, now));
  }

  /**
   * Forgets the counts ("Disconnect").
   * @returns what the device still held, so that its waiting time can go back to the desk
   */
  reset(): Counts | null {
    const counts = this.counts ?? this.onSocket() ?? this.ctx.storage.kv.get<Counts>("calls") ?? null;
    this.counts = null;
    this.closed = { day: "", n: 0 };
    return counts;
  }

  private app(): WebSocket | null {
    return this.ctx.getWebSockets().find((ws) => attachedOf(ws)?.role === "app") ?? null;
  }

  private onSocket(): Counts | undefined {
    const app = this.app();
    return app === null ? undefined : attachedOf(app)?.calls;
  }

  /** Keeps the day's calls in memory and on the app's socket. */
  private keep(counts: Counts): void {
    this.counts = counts;
    const app = this.app();
    const attached = app === null ? null : attachedOf(app);
    if (app !== null && attached !== null) app.serializeAttachment({ ...attached, calls: counts } satisfies Attached);
  }

  /** Asks the desk for a block of the day's calls, of waiting time, or both; `false` when the day gave nothing of what was asked. */
  private async lease(day: string, calls: number, wait: number, now: number): Promise<boolean> {
    const granted = await this.env.DESK.getByName(DESK_NAME).takeCalls(calls, wait, now);
    const counts = this.restore(day);
    this.keep({ ...counts, lease: counts.lease + granted.calls, wait: counts.wait + granted.wait });
    return granted.calls > 0 || granted.wait > 0;
  }
}
