// A device's inbox (docs/agents/SPEC.md §4d): what the relay does for an assistant while the device's app is closed.
// `get_guide` is answered with the app's own text. A NEW quiz (`create_quiz`) is checked in memory with the app's own
// code (closed.ts), sealed to the public key the app sent in its `hello` (seal.ts) and kept as those sealed bytes — at
// most `INBOX_MAX` of them, each for at most `INBOX_KEEP_MS` — until the app connects, takes it and answers `took`.
// The relay keeps no key that opens them. Every other tool gets one sentence: it needs the app. A device whose app
// never sent a key has no inbox: its calls are answered "not open" as before.
// Kept in the device's storage: `inbox` — the list of what waits (an id, a moment and the sign-in that made it) — and
// `inbox:<id>` — one sealed quiz. Nothing of a quiz is ever in a log line (log.ts: event names and counts only).
// After the review of 2026-12-23: quizzes are kept one at a time, so the day is charged only for a quiz that is kept;
// a quiz belongs to the sign-in that made it and is deleted when that sign-in ends (`endOf`); nothing is written when
// the sign-in or the key ended while the call was on its way; and what is over is deleted before the list is read.
import { type AppUp, CALL_INPUT_MAX_BYTES, INBOX_CLIPS_MAX, INBOX_KEEP_MS, INBOX_MAX, INBOX_PICTURES_MAX, type InboxItem, fitsBytes } from "@simeonts/quizzard-quiz-agent-link";
import type { CallAnswer } from "./answer.ts";
import { CREATE_TOOL, GUIDE_TOOL, LIST_TOOL, guideAnswer, isFailure, readClosedQuiz, takesClips } from "./closed.ts";
import { DESK_NAME, utcDay } from "./desk.ts";
import { log } from "./log.ts";
import { seal } from "./seal.ts";
import { newId } from "./secret.ts";
import type { SignIns } from "./sign-ins.ts";
import { type Opened, owe, say as sayTo } from "./socket.ts";
import { INBOX_DEVICE_FULL, INBOX_FULL, NEEDS_OPEN, closedList, fitted, saved, tooManyClips, tooManyPictures } from "./words.ts";

/** A quiz that waits for the app, as the device lists it: the sealed text is its own value, under `inbox:` and the id. */
interface Waiting {
  readonly id: string;
  /** When the assistant made it, in ms. */
  readonly since: number;
  /** The sign-in that made it: the quiz goes when that sign-in ends. */
  readonly link?: string;
}

/** The key the list of waiting quizzes is kept under; each sealed quiz is under this, a colon and its id. */
const INBOX = "inbox";

/** A sentence as a call's answer, never longer than an open app's answer may be. */
function said(ok: boolean, text: string): CallAnswer {
  return { kind: "result", ok, text: fitted(text), data: null };
}

/** What the inbox needs of its device. */
export interface InboxHost {
  /** The device's app socket, when one is open. */
  readonly app: () => WebSocket | null;
  /** Sets the device's one alarm anew: a kept quiz must end by itself. */
  readonly schedule: (now: number) => Promise<void>;
}

/** The inbox of one device. */
export class Inbox {
  /** Settles when the quiz being kept is kept or refused: the next one's turn. */
  private turn: Promise<void> = Promise.resolve();

  /**
   * @param storage - the device's storage
   * @param env - the Worker's bindings (the desk counts each kept quiz)
   * @param signIns - the device's sign-ins: a quiz is kept for one the person lets in, and names where it came from
   * @param host - the device's socket and alarm
   */
  constructor(private readonly storage: DurableObjectStorage, private readonly env: Env, private readonly signIns: SignIns, private readonly host: InboxHost) {}

  /** When each waiting quiz ends, in ms: what the device's alarm must not sleep past. */
  ends(): number[] {
    return (this.storage.kv.get<Waiting[]>(INBOX) ?? []).map((one) => one.since + INBOX_KEEP_MS);
  }

  /**
   * Answers a call while no app is connected. `get_guide` is the app's own text. A device whose app sent an inbox key
   * takes a new quiz (`keep`) and says of every other tool that it needs the app; one without is simply not open.
   */
  async closed(link: string, name: string, input: string, now: number): Promise<CallAnswer> {
    if (!fitsBytes(input, CALL_INPUT_MAX_BYTES)) return { kind: "input" };
    let parsed: unknown;
    try {
      parsed = JSON.parse(input);
    } catch {
      // Because an input that is not JSON cannot be a call.
      return { kind: "input" };
    }
    if (name === GUIDE_TOOL) {
      const guide = await guideAnswer(parsed, now, this.hasClips());
      return said(guide.ok, guide.text);
    }
    const key = this.key();
    if (key === undefined) {
      log("call-absent");
      return { kind: "absent" };
    }
    if (name === CREATE_TOOL) return this.inTurn(() => this.keep(link, { input, parsed, key }, now));
    log("call-absent");
    return said(false, name === LIST_TOOL ? closedList(this.waiting(now).length) : NEEDS_OPEN);
  }

  /** Runs one keeping after the one before it: calls that come together never count or fill the inbox past each other. */
  private inTurn(work: () => Promise<CallAnswer>): Promise<CallAnswer> {
    const done = this.turn.then(work);
    this.turn = done.then(() => undefined, () => undefined);
    return done;
  }

  /**
   * Keeps a new quiz for the closed app: read with the app's own check (a refusal is the app's own sentences, and
   * nothing is kept), sealed to the device's key, then stored — unless five already wait or the day's are used up,
   * for everyone or for this device. The quiz is in memory only until it is sealed; what is stored cannot be opened
   * here. The desk is asked last, so only a quiz that is kept is counted.
   */
  private async keep(link: string, call: { readonly input: string; readonly parsed: unknown; readonly key: string }, now: number): Promise<CallAnswer> {
    const read = await readClosedQuiz(call.parsed, now, this.hasClips());
    if (isFailure(read)) {
      log("inbox-refused");
      return said(false, read.text);
    }
    if (read.pictures.length > INBOX_PICTURES_MAX) {
      log("inbox-refused");
      return said(false, tooManyPictures(read.pictures.length));
    }
    const free = read.clips.filter(({ wanted }) => wanted.free !== undefined).length;
    if (free > INBOX_CLIPS_MAX) {
      log("inbox-refused");
      return said(false, tooManyClips(free));
    }
    // What is over goes first, with its sealed text: the list read below holds only what still waits.
    this.expire(now);
    if (this.waiting(now).length >= INBOX_MAX) {
      log("inbox-full");
      return said(false, INBOX_FULL);
    }
    const id = newId();
    const sealed = await seal(call.input, call.key, id);
    // The SHA-256 of the device key: what the desk counts the device's share of the day by.
    const device = this.storage.kv.get<string>("device");
    // Because a key the platform no longer takes cannot seal: the device is as one without an inbox.
    if (sealed === null || device === undefined) return { kind: "absent" };
    const desk = this.env.DESK.getByName(DESK_NAME);
    const taken = await desk.takeInbox(device, now);
    if (taken === "device") {
      log("inbox-device-full");
      return said(false, INBOX_DEVICE_FULL);
    }
    if (taken !== "ok") {
      log(taken === "day" ? "inbox-day-full" : "rows-full");
      return { kind: "limit", why: "day" };
    }
    // Looked at again after the last wait, and no `await` until it is written: while the desk was asked the person
    // may have ended this assistant or the whole connection, or the app may have come with another key.
    const isEnded = this.signIns.stateOf(link, now) !== "allowed";
    const waiting = this.waiting(now);
    if (isEnded || this.key() !== call.key || waiting.length >= INBOX_MAX) {
      log("inbox-ended");
      await desk.returnInbox(device, utcDay(now), now);
      // A sign-in that ended has a dead token; an app that came with another key is open now and takes the call itself.
      return isEnded ? { kind: "unknown" } : { kind: "absent" };
    }
    this.storage.kv.put(`${INBOX}:${id}`, sealed);
    this.storage.kv.put(INBOX, [...waiting, { id, since: now, link }] satisfies Waiting[]);
    await this.host.schedule(now);
    log("inbox-kept", { waiting: waiting.length + 1 });
    const app = this.host.app();
    // An app that connected while the quiz was read gets it now, not at its next `hello`.
    if (app !== null) this.say(app, [{ id, since: now, link }]);
    return said(true, saved(read.quiz.rounds.length, read.questions, read.notes, { free, own: read.clips.length - free }));
  }

  /** The quizzes that wait for the app and are not yet seven days old. */
  waiting(now: number): readonly Waiting[] {
    return (this.storage.kv.get<Waiting[]>(INBOX) ?? []).filter((one) => now - one.since < INBOX_KEEP_MS);
  }

  /** Deletes waiting quizzes by their ids, and the list with the last of them. */
  private drop(ids: readonly string[]): number {
    const all = this.storage.kv.get<Waiting[]>(INBOX) ?? [];
    const gone = all.filter((one) => ids.includes(one.id));
    if (gone.length === 0) return 0;
    for (const one of gone) this.storage.kv.delete(`${INBOX}:${one.id}`);
    const left = all.filter((one) => !ids.includes(one.id));
    if (left.length === 0) this.storage.kv.delete(INBOX);
    else this.storage.kv.put(INBOX, left);
    return gone.length;
  }

  /** Deletes the quizzes that waited seven days: nothing of a quiz stays here longer, opened or not. */
  expire(now: number): void {
    const old = (this.storage.kv.get<Waiting[]>(INBOX) ?? []).filter((one) => now - one.since >= INBOX_KEEP_MS);
    const dropped = this.drop(old.map((one) => one.id));
    if (dropped > 0) log("inbox-expired", { dropped });
  }

  /**
   * Deletes what the given sign-ins left waiting: an assistant the person ended, refused or that was pushed out, and
   * one whose grant is over, adds nothing more to the device.
   * @param links - the ids of the sign-ins that ended
   */
  endOf(links: readonly string[]): void {
    if (links.length === 0) return;
    const theirs = (this.storage.kv.get<Waiting[]>(INBOX) ?? []).filter((one) => one.link !== undefined && links.includes(one.link));
    const dropped = this.drop(theirs.map((one) => one.id));
    if (dropped > 0) log("inbox-ended", { dropped });
  }

  /** Hands waiting quizzes to the app, one frame each: a sealed quiz can be as large as a frame. */
  say(app: WebSocket, waiting: readonly Waiting[]): void {
    for (const one of waiting) {
      const sealed = this.storage.kv.get<string>(`${INBOX}:${one.id}`);
      if (sealed === undefined) continue;
      const host = one.link === undefined ? undefined : this.signIns.get(one.link)?.host;
      const item: InboxItem = { id: one.id, sealed, since: one.since, ...(one.link === undefined ? {} : { link: one.link }), ...(host === undefined ? {} : { host }) };
      sayTo(app, { t: "inbox", items: [item] });
      owe(app, 1);
    }
  }

  /** The app's answer about a waiting quiz: it stored it, or cannot read it. Either way the relay's copy is deleted. */
  settled(message: Extract<AppUp, { t: "took" | "dropped" }>): boolean {
    // An id that no longer waits (its seven days were up, or it was answered before): nothing to do.
    if (this.drop([message.id]) > 0) log(message.t === "took" ? "inbox-taken" : "inbox-unreadable", { waiting: this.waiting(Date.now()).length });
    return true;
  }

  /** Whether the device's app takes audio and video in a new quiz: what its last `hello` offered says it. */
  private hasClips(): boolean {
    return takesClips(this.storage.kv.get<string>("tools") ?? null);
  }

  /** The device's public inbox key: the one of its app's last `hello` that sent one (kept with the day's links). */
  key(): string | undefined {
    return this.storage.kv.get<Opened>("opened")?.inboxKey;
  }

  /**
   * The public inbox key to keep after a `hello`: the one it sent (`hello` has checked that it is a point of the curve);
   * else the one kept before (an app that sends none changes nothing). Quizzes sealed to another key than the new one cannot be opened by
   * this app any more and are deleted with the key they were sealed to.
   */
  keyAfter(key: string | undefined): string | undefined {
    const kept = this.key();
    if (key === undefined || key === kept) return kept;
    const dropped = this.drop((this.storage.kv.get<Waiting[]>(INBOX) ?? []).map((one) => one.id));
    if (dropped > 0) log("inbox-unreadable", { dropped });
    return key;
  }
}
