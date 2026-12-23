// The sign-ins a device keeps (device.ts): each made by someone who typed the device's code, each waiting for the
// person's `allow` in the app or allowed by it. An id, a host, a name and a moment — one record in the device's storage.
// A typed code alone reaches nothing (the security review of 2026-12-23): a token whose sign-in is not in this list, or
// still waits, can call no tool (it is shown the list: mcp.ts).
import { type AllowedLink, LINKS_MAX, type LinkAsk, PENDING_LINK_MS } from "@simeonts/quizzard-quiz-agent-link";

/** What a sign-in is to the device: not in its list, waiting for the app's `allow`, or allowed. */
export type LinkState = "unknown" | "pending" | "allowed";

/** A sign-in as the device keeps it. */
export interface Kept {
  readonly host: string;
  readonly name: string;
  readonly verified: boolean;
  readonly state: "pending" | "allowed";
  /** When the code was typed, in ms: also the start of the sign-in's longest life (oauth.ts `SIGN_IN_MAX_SECONDS`). */
  readonly since: number;
}

type Links = Readonly<Record<string, Kept>>;

/**
 * Whether a kept sign-in still counts at a moment: a waiting one for ten minutes; an allowed one until the device finds
 * that its grant has ended (idle.ts `sift`) or the person drops it.
 */
function isLive(kept: Kept, now: number): boolean {
  return kept.state === "allowed" || now - kept.since < PENDING_LINK_MS;
}

/** A device's sign-ins, by their id, in the device's own storage. */
export class SignIns {
  private readonly storage: DurableObjectStorage;
  private readonly onEnd: (links: readonly string[]) => void;

  /**
   * @param storage - the device's storage
   * @param onEnd - told the ids that leave the list, however they leave it (ended or refused by the person, pushed
   * out by a ninth, their ten minutes or their grant over): what a sign-in left behind in the device ends with it
   */
  constructor(storage: DurableObjectStorage, onEnd: (links: readonly string[]) => void = () => undefined) {
    this.storage = storage;
    this.onEnd = onEnd;
  }

  /**
   * What a sign-in is to the device at a moment; a waiting one whose ten minutes are over is unknown.
   * @param link - the sign-in's id
   * @param now - milliseconds since the epoch
   */
  stateOf(link: string, now: number): LinkState {
    const kept = this.get(link);
    return kept === undefined || !isLive(kept, now) ? "unknown" : kept.state;
  }

  /**
   * A sign-in as it is kept, whatever its age.
   * @param link - the sign-in's id
   */
  get(link: string): Kept | undefined {
    const links = this.all();
    return Object.hasOwn(links, link) ? links[link] : undefined;
  }

  /**
   * The sign-ins the person allowed, oldest first, as the app is told them.
   */
  allowed(): AllowedLink[] {
    return Object.entries(this.all())
      .filter(([, kept]) => kept.state === "allowed")
      .sort(([, a], [, b]) => a.since - b.since)
      .map(([link, kept]) => ({ link, host: kept.host, name: kept.name, verified: kept.verified, since: kept.since }));
  }

  /**
   * The sign-ins that wait for the person's answer at a moment, as the app is asked about them.
   * @param now - milliseconds since the epoch
   */
  waiting(now: number): LinkAsk[] {
    return Object.entries(this.all())
      .filter(([, kept]) => kept.state === "pending" && isLive(kept, now))
      .map(([link, kept]) => ({ link, host: kept.host, name: kept.name, verified: kept.verified }));
  }

  /**
   * When the next waiting sign-in ends by itself.
   * @returns the moments, in ms; empty when none waits
   */
  ends(): number[] {
    return Object.values(this.all()).flatMap((kept) => (kept.state === "pending" ? [kept.since + PENDING_LINK_MS] : []));
  }

  /**
   * Keeps a new sign-in as waiting. A ninth ends the oldest: a waiting one before an allowed one.
   * @param ask - the sign-in's id, where it went back to, and what the client calls itself
   * @param now - milliseconds since the epoch
   * @returns the sign-ins that ended for it (pushed out, or waiting ones whose time was over), with what they were
   */
  add(ask: LinkAsk, now: number): readonly (readonly [string, Kept])[] {
    const all = Object.entries(this.all());
    const live = all.filter(([, kept]) => isLive(kept, now));
    const rank = (kept: Kept): number => (kept.state === "pending" ? 0 : 1);
    const oldestFirst = [...live].sort(([, a], [, b]) => rank(a) - rank(b) || a.since - b.since);
    const pushedOut = new Set(oldestFirst.slice(0, Math.max(0, live.length - LINKS_MAX + 1)).map(([link]) => link));
    const kept = live.filter(([link]) => !pushedOut.has(link));
    this.keep({ ...Object.fromEntries(kept), [ask.link]: { host: ask.host, name: ask.name, verified: ask.verified, state: "pending", since: now } });
    return all.filter(([link, one]) => pushedOut.has(link) || !isLive(one, now));
  }

  /**
   * Marks a waiting sign-in as allowed.
   * @param link - the sign-in's id
   * @param now - milliseconds since the epoch
   * @returns the sign-in; `undefined` when it does not wait (any more)
   */
  allow(link: string, now: number): Kept | undefined {
    const kept = this.get(link);
    if (kept?.state !== "pending" || !isLive(kept, now)) return undefined;
    this.keep({ ...this.all(), [link]: { ...kept, state: "allowed" } });
    return kept;
  }

  /**
   * Takes a sign-in out of the list.
   * @param link - the sign-in's id
   * @returns what it was; `undefined` when it was not kept
   */
  remove(link: string): Kept | undefined {
    const kept = this.get(link);
    if (kept !== undefined) this.keep(Object.fromEntries(Object.entries(this.all()).filter(([id]) => id !== link)));
    return kept;
  }

  /**
   * Takes out the waiting sign-ins whose ten minutes are over.
   * @param now - milliseconds since the epoch
   * @returns their ids
   */
  expire(now: number): readonly string[] {
    const links = this.all();
    const over = Object.entries(links).filter(([, kept]) => !isLive(kept, now));
    if (over.length > 0) this.keep(Object.fromEntries(Object.entries(links).filter(([, kept]) => isLive(kept, now))));
    return over.map(([link]) => link);
  }

  /**
   * Takes several sign-ins out of the list in one write (their grants have ended).
   * @param over - their ids
   * @returns the ids that were kept until now
   */
  drop(over: readonly string[]): readonly string[] {
    const links = this.all();
    const gone = Object.keys(links).filter((id) => over.includes(id));
    if (gone.length > 0) this.keep(Object.fromEntries(Object.entries(links).filter(([id]) => !over.includes(id))));
    return gone;
  }

  /** Whether the device keeps no sign-in at all, waiting or allowed. */
  isEmpty(): boolean {
    return Object.keys(this.all()).length === 0;
  }

  /** Forgets every sign-in at once ("Disconnect"). */
  clear(): void {
    this.storage.kv.delete("links");
  }

  private all(): Links {
    return this.storage.kv.get<Links>("links") ?? {};
  }

  private keep(links: Links): void {
    const gone = Object.keys(this.all()).filter((link) => !Object.hasOwn(links, link));
    if (Object.keys(links).length === 0) this.storage.kv.delete("links");
    else this.storage.kv.put("links", links);
    if (gone.length > 0) this.onEnd(gone);
  }
}
