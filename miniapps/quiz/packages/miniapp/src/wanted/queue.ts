// The free clips quizzes wait for, one at a time (agents media SPEC §6; lazy): fetched after an assistant wrote a quiz
// that names some, after one it made with Quizmage closed was added, and when a quiz that still waits for one is opened —
// also with the assistant's switch off, for the wait is the quiz's own. Nothing is fetched over a game. A clip that cannot
// be had is the person's to add (free.ts notes why) and the next one is tried. Whatever is not the clip's fault — no
// connection, Wikimedia asking to wait, no room, something that broke — leaves the quiz as it was: the clip rests, and is
// tried again by itself when the rest is over (a timer, ended with the creator), a few times in a visit.
// Every way in passes the same gate, so that no quiz can make this device download without end: at most
// `WANTED_PER_QUIZ_MAX` places of a quiz, a budget of clips and bytes for the visit, and the person's own tap before
// anything is fetched for a quiz that came from a file or on a connection that saves data.
import type { TakenBack } from "@simeonts/quizzard-quiz-agent-tools";
import { type Question, type Quiz, WANTED_PER_QUIZ_MAX, without } from "@simeonts/quizzard-quiz-core";
import { type WantedPlace, wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import type { App } from "../app/state.ts";
import { updateHold } from "../dom/update-hold.ts";
import { WANTED_WORDS } from "../i18n/wanted.ts";
import { SLOTS } from "../screens/file-slot.ts";
import { allowClips, waitsForTap } from "../storage/clip-consent.ts";
import { type Wait, afterGame, wait } from "./calm.ts";
import { tellChecklist } from "./lists.ts";
import { type UndoKeeper, offerClipUndo } from "./clip-undo.ts";
import { type FreeFilled, type FreeNotFilled, type FreeResult, fillFree } from "./free.ts";
import { showChanged } from "./redraw.ts";
import { shelfOf } from "./shelf.ts";

/** How often one clip is tried when its place asks for another file each time; then it is left alone. */
export const TRIES = 3;
/** How long a clip that could not be had just now is left alone, in ms; then it is tried again by itself. */
export const REST_MS = 60_000;
/** How long the whole queue stands still after Wikimedia asked to wait, in ms; twice as long each time it asks again… */
export const PAUSE_MS = 60_000;
/** …up to this. */
export const PAUSE_MAX_MS = 15 * 60_000;
/** How often in a visit a clip is tried again by itself after something that may cost a download (no room, a failure). */
export const RETRIES_MAX = 3;
/** How many clips a visit fetches before the person is asked to go on… */
export const BUDGET_CLIPS = 40;
/** …and how many bytes it downloads for them. */
export const BUDGET_BYTES = 300 * 1024 * 1024;

/** A place whose free clip is fetched. */
export interface ClipSpot {
  readonly quizId: string;
  readonly questionId: string;
  readonly place: WantedPlace;
}

/**
 * Why a free clip that nobody gave up is not on its way: Wikimedia asked to wait, no connection, no room on the device
 * or in the quiz, something broke — after these it is tried again by itself — or `tap`: the person is asked first.
 */
export type ClipWait = "busy" | "offline" | "space" | "quiz-full" | "failed" | "tap";

/** What became of a clip the queue was asked for: as free.ts says, or `tap` — nothing is fetched before the person says so. */
export type QueueResult = (FreeFilled & { readonly undo: TakenBack }) | FreeNotFilled | { readonly ok: false; readonly reason: "tap" };

/** A clip in the queue. */
interface Job {
  readonly spot: ClipSpot;
  /** Whoever asked for it, by the signal that ends them: it goes on while one of them is there. */
  readonly holders: Set<AbortSignal>;
  readonly stop: AbortController;
  readonly done: Promise<QueueResult>;
  readonly settle: (result: QueueResult) => void;
  /** The question before the clip was asked for: what the Undo of a clip somebody asked for goes back to. */
  before: Question | undefined;
  /** Keeps the Undo of a clip somebody asked for beyond its toast (an assistant's list of what was done). */
  keepUndo: UndoKeeper | undefined;
  tries: number;
}

/** A clip that is not fetched now, and whoever still wants it. */
interface Rest extends Pick<Job, "spot" | "holders" | "before" | "keepUndo"> {
  readonly reason: FreeNotFilled["reason"] | "tap";
  /** When it is tried again by itself, on the page's clock; `Infinity` = not in this visit, or only after a tap. */
  readonly until: number;
}

/** The reasons a rest shows to the person and an assistant. */
const SHOWN: readonly string[] = ["busy", "offline", "space", "quiz-full", "failed", "tap"] satisfies readonly ClipWait[];
const isShown = (reason: string): reason is ClipWait => SHOWN.includes(reason);
/** The reasons after which a clip is tried again by itself. */
const TRIED_AGAIN: readonly string[] = ["busy", "offline", "space", "quiz-full", "failed"];
/** Those of them that may cost a download each time: tried only {@link RETRIES_MAX} times in a visit. */
const COUNTED: readonly string[] = ["space", "quiz-full", "failed"];

const notFilled = (reason: FreeNotFilled["reason"]): FreeNotFilled => ({ ok: false, reason });

const isSame = (a: ClipSpot, b: ClipSpot): boolean => a.quizId === b.quizId && a.questionId === b.questionId && a.place === b.place;

const keyOf = ({ quizId, questionId, place }: ClipSpot): string => `${quizId}:${questionId}:${place}`;

/** Whether the browser was asked to save data (not every browser says). */
function savesData(): boolean {
  return (navigator as { readonly connection?: { readonly saveData?: boolean } }).connection?.saveData === true;
}

/** The free clips on their way into the quizzes of one mounted creator. */
export class ClipQueue {
  readonly #app: App;
  readonly #wait: Wait;
  #jobs: readonly Job[] = [];
  /** Clips that are not fetched now, with why. */
  #rests: readonly Rest[] = [];
  /** How often a clip was tried again after a reason that counts, by its place. */
  readonly #retries = new Map<string, number>();
  /** The quizzes whose clips the person allowed in this visit. */
  readonly #allowed = new Set<string>();
  /** What this visit has fetched since the person was last asked. */
  #spent = { clips: 0, bytes: 0 };
  /** Until when nothing is asked of Wikimedia, on the page's clock, and how long the last such pause was. */
  #pausedUntil = 0;
  #pauseMs = 0;
  /** Ends the wait for the next try. */
  #alarm = new AbortController();
  #isRunning = false;

  constructor(app: App, pause: Wait) {
    this.#app = app;
    this.#wait = pause;
    window.addEventListener("online", () => { this.#wake(Infinity, (rest) => rest.reason === "offline"); }, { signal: app.signal });
    app.signal.addEventListener("abort", () => { this.#alarm.abort(); }, { once: true });
  }

  /**
   * Puts every free clip a quiz still waits for in the queue; one that is there already stays where it is.
   * @param quiz - the quiz as it is now
   * @param signal - whoever asks, for as long as it lasts: a clip nobody asks for any more is not fetched
   */
  fetchAll(quiz: Quiz, signal: AbortSignal): void {
    this.#putAll(this.#freeSpots(quiz), signal);
  }

  /**
   * Goes on with the free clips of a quiz, as {@link fetchAll}, but for those that rest: they could not be had a moment
   * ago, or wait for the person's tap. Every drawing of the screen asks, and a clip that fails draws it again: without
   * the rest the two would go round for ever, with a download each time.
   * @param quiz - the quiz as it is now
   * @param signal - whoever asks, as in {@link fetchAll}
   */
  resume(quiz: Quiz, signal: AbortSignal): void {
    const spots = this.#freeSpots(quiz);
    // Whoever asks now holds a resting clip too: it goes on for them when its rest is over.
    for (const rest of this.#rests) if (spots.some((spot) => isSame(spot, rest.spot))) this.#hold(rest.holders, signal, rest.spot);
    this.#putAll(spots.filter((spot) => !this.#rests.some((rest) => isSame(rest.spot, spot))), signal);
    this.#setAlarm();
  }

  /**
   * Fetches one clip next, before the others that wait.
   * @param spot - its place
   * @param signal - whoever asks, as in {@link fetchAll}
   * @param before - the question before it was asked to wait; once the clip is there a toast offers to go back to it
   * @param keepUndo - keeps that Undo beyond the toast
   * @returns what became of it; a clip left for later settles too, with why
   */
  fetchNext(spot: ClipSpot, signal: AbortSignal, before: Question, keepUndo?: UndoKeeper): Promise<QueueResult> {
    this.#rests = this.#rests.filter((rest) => !isSame(rest.spot, spot));
    const job = this.#put(spot, signal);
    if (!job) return Promise.resolve(notFilled("stopped"));
    job.before = before;
    job.keepUndo = keepUndo;
    this.#jobs = [job, ...this.#jobs.filter((one) => one !== job)];
    void this.#run();
    return job.done;
  }

  /** Whether the free clip of a place is on its way: nobody needs to add that file now. */
  isComing(spot: ClipSpot): boolean {
    return this.#jobs.some((job) => isSame(job.spot, spot));
  }

  /**
   * Why the free clip of a place is not on its way though nobody gave it up; `null` when it is, or nothing is known of it
   * (nobody asked for it in this visit).
   * @param spot - the place
   */
  waitOf(spot: ClipSpot): ClipWait | null {
    if (this.isComing(spot)) return this.#isPaused() ? "busy" : null;
    const rest = this.#rests.find((one) => isSame(one.spot, spot));
    // One that was tried as often as a visit tries says nothing: it is not on its way, and nothing comes by itself.
    if (!rest || (rest.until === Infinity && rest.reason !== "tap")) return null;
    return isShown(rest.reason) ? rest.reason : null;
  }

  /**
   * How the free clip of a place stands for an assistant that reads the quiz: `null` = on its way; why it waits; or
   * `idle` — nobody asked for it in this visit (its quiz was not opened), or it was left alone.
   * @param spot - the place
   */
  stateOf(spot: ClipSpot): ClipWait | "idle" | null {
    return this.waitOf(spot) ?? (this.isComing(spot) ? null : "idle");
  }

  /**
   * The person said yes on a quiz's line: its clips are fetched from now on, and the visit's budget starts again.
   * @param quiz - the quiz as it is now
   * @param signal - whoever asks, as in {@link fetchAll}
   */
  allow(quiz: Quiz, signal: AbortSignal): void {
    this.#allowed.add(quiz.id);
    allowClips(this.#app.context.storage.prefs, quiz.id);
    this.#spent = { clips: 0, bytes: 0 };
    const waiting = this.#rests.filter((rest) => rest.reason === "tap" && rest.spot.quizId === quiz.id);
    this.#rests = this.#rests.filter((rest) => !waiting.includes(rest));
    for (const rest of waiting) this.#back(rest);
    this.#putAll(this.#freeSpots(quiz).filter((spot) => !this.#rests.some((rest) => isSame(rest.spot, spot))), signal);
  }

  /** The places of a quiz whose free clip nobody has given up: never more than a quiz may wait for. */
  #freeSpots(quiz: Quiz): readonly ClipSpot[] {
    // The first places a quiz may wait at, whatever became of them: a quiz that waits at more (only a file somebody
    // wrote by hand does) gets nothing fetched for the ones beyond, however often it is asked.
    return wantedFiles(quiz, this.#app.env.registries)
      .slice(0, WANTED_PER_QUIZ_MAX)
      .filter(({ wanted }) => wanted.free !== undefined && wanted.freeState === undefined)
      .map(({ questionId, place }) => ({ quizId: quiz.id, questionId, place }));
  }

  #putAll(spots: readonly ClipSpot[], signal: AbortSignal): void {
    for (const spot of spots) this.#put(spot, signal);
    void this.#run();
  }

  /** The job of a place, new or the one there; none when whoever asks is gone already. */
  #put(spot: ClipSpot, signal: AbortSignal): Job | null {
    if (signal.aborted || this.#app.signal.aborted) return null;
    const there = this.#jobs.find((job) => isSame(job.spot, spot));
    const job = there ?? this.#newJob(spot);
    if (!there) {
      this.#jobs = [...this.#jobs, job];
      tellChecklist(this.#app, spot.quizId); // the quiz's line says what is on its way
    }
    if (!job.holders.has(signal)) {
      job.holders.add(signal);
      signal.addEventListener("abort", () => { this.#letGo(job, signal); }, { once: true });
    }
    return job;
  }

  #newJob(spot: ClipSpot): Job {
    const { promise, resolve } = Promise.withResolvers<QueueResult>();
    return { spot, holders: new Set(), stop: new AbortController(), done: promise, settle: resolve, before: undefined, keepUndo: undefined, tries: 0 };
  }

  /** One more who wants a resting clip; when they go, it is theirs no longer. */
  #hold(holders: Set<AbortSignal>, signal: AbortSignal, spot: ClipSpot): void {
    if (signal.aborted || holders.has(signal)) return;
    holders.add(signal);
    signal.addEventListener("abort", () => {
      holders.delete(signal);
      if (holders.size === 0) this.#rests = this.#rests.filter((rest) => !isSame(rest.spot, spot) || rest.holders !== holders);
    }, { once: true });
  }

  /** One of those who asked is gone; with the last of them the clip is not fetched. */
  #letGo(job: Job, signal: AbortSignal): void {
    job.holders.delete(signal);
    if (job.holders.size > 0) return;
    job.stop.abort();
    this.#rests = this.#rests.filter(({ holders }) => holders.size > 0); // because a resting clip has its job's holders
    this.#end(job, notFilled("stopped"));
  }

  #end(job: Job, result: QueueResult): void {
    this.#jobs = this.#jobs.filter((one) => one !== job);
    job.settle(result);
  }

  /** A resting clip goes on, for those who still want it. */
  #back({ spot, holders, before, keepUndo }: Rest): void {
    for (const signal of holders) {
      const job = this.#put(spot, signal);
      if (!job) continue;
      job.before ??= before;
      job.keepUndo ??= keepUndo;
    }
  }

  /** The rests that are over by `now` — or that `also` names — go on, and so does a queue that stood still. */
  #wake(now: number, also: (rest: Rest) => boolean = () => false): void {
    if (this.#app.signal.aborted) return;
    const due = this.#rests.filter((rest) => rest.until <= now || also(rest));
    this.#rests = this.#rests.filter((rest) => !due.includes(rest));
    for (const rest of due) this.#back(rest);
    for (const quizId of new Set(due.map(({ spot }) => spot.quizId))) void showChanged(this.#app, quizId);
    void this.#run();
  }

  /** Waits for the next moment something is to be tried again: the end of the nearest rest, or of the queue's pause. */
  #setAlarm(): void {
    this.#alarm.abort();
    if (this.#app.signal.aborted) return;
    const times = [...this.#rests.map((rest) => rest.until), ...(this.#jobs.length > 0 && this.#isPaused() ? [this.#pausedUntil] : [])].filter((time) => Number.isFinite(time));
    if (times.length === 0) return;
    const at = Math.min(...times);
    const alarm = new AbortController();
    this.#alarm = alarm;
    void this.#wait(Math.max(0, at - performance.now()), alarm.signal).then(() => {
      if (alarm.signal.aborted) return;
      if (this.#pausedUntil <= at) this.#pausedUntil = 0;
      this.#wake(at);
    });
  }

  #isPaused(): boolean {
    return performance.now() < this.#pausedUntil;
  }

  /** Whether the visit has fetched its share of clips since the person was last asked: only then does the line ask for "more". */
  isSpent(): boolean {
    return this.#spent.clips >= BUDGET_CLIPS || this.#spent.bytes >= BUDGET_BYTES;
  }

  /** Whether the person is to be asked before a quiz's clip is fetched: its quiz waits for their tap, or the visit's budget is spent. */
  #asksFirst(quizId: string): boolean {
    if (this.isSpent()) return true;
    return !this.#allowed.has(quizId) && (savesData() || waitsForTap(this.#app.context.storage.prefs, quizId));
  }

  /** Works the queue off, with the app's updates held off until it is empty or stands still: a reload would drop what waits. */
  async #run(): Promise<void> {
    if (this.#isRunning) return;
    this.#isRunning = true;
    const release = updateHold(this.#app.context)();
    try {
      while (this.#jobs.length > 0 && !this.#isPaused() && (await afterGame(this.#app, this.#wait))) {
        const [job] = this.#jobs; // read after the game: one that nobody asks for any more is gone by now
        if (job) await this.#fetch(job);
      }
    } finally {
      this.#isRunning = false;
      release();
      this.#setAlarm();
    }
  }

  /** Tries one clip; it stays first in the queue when it is to be tried again at once. */
  async #fetch(job: Job): Promise<void> {
    if (this.#asksFirst(job.spot.quizId)) {
      this.#rest(job, "tap");
      return;
    }
    this.#spent.clips += 1;
    const result = await this.#fill(job);
    if (job.stop.signal.aborted) return;
    if (result.ok) {
      this.#pauseMs = 0;
      this.#jobs = this.#jobs.filter((one) => one !== job);
      // Whoever asked is told after the Undo was offered: the answer says whether there is one.
      const undo = await this.#offerUndo(job, result).catch((error: unknown): TakenBack => {
        console.error("Quizmage: the Undo of a free clip could not be offered", error);
        return { isFinal: true };
      });
      job.settle({ ...result, undo });
    // The place asks for another file by now: that one is tried, or found to be the person's to add.
    } else if (result.reason === "changed" && (job.tries += 1) < TRIES) return;
    else this.#rest(job, result.reason, result);
    await showChanged(this.#app, job.spot.quizId);
  }

  /** Ends a job whose clip is not in, and leaves the clip alone for as long as its reason says. */
  #rest(job: Job, reason: Rest["reason"], result: QueueResult = { ok: false, reason: "tap" }): void {
    const now = performance.now();
    if (reason === "busy") {
      // Wikimedia asked to wait: nothing more is asked of it for a while, of this clip or any other.
      this.#pauseMs = Math.min(this.#pauseMs === 0 ? PAUSE_MS : this.#pauseMs * 2, PAUSE_MAX_MS);
      this.#pausedUntil = now + this.#pauseMs;
    }
    const key = keyOf(job.spot);
    const retries = COUNTED.includes(reason) ? (this.#retries.get(key) ?? 0) + 1 : 0;
    if (retries > 0) this.#retries.set(key, retries);
    const comesBack = TRIED_AGAIN.includes(reason) && retries <= RETRIES_MAX;
    const until = !comesBack && reason !== "changed" ? Infinity : now + (reason === "busy" ? this.#pauseMs : REST_MS);
    const { spot, holders, before, keepUndo } = job;
    // Only what may come back, or what the person is asked about, is kept: a final answer is in the quiz itself.
    const isKept = comesBack || reason === "tap" || reason === "changed" || COUNTED.includes(reason);
    this.#rests = [...this.#rests.filter((rest) => !isSame(rest.spot, spot)), ...(isKept ? [{ spot, holders, before, keepUndo, reason, until }] : [])];
    this.#end(job, result);
    if (reason === "tap") tellChecklist(this.#app, spot.quizId);
  }

  /**
   * Undo of a clip that somebody asked for, or that took the place of another one; the clips of a new quiz need none.
   * What is not as it was asked — only the first minute, a file that ends earlier — is said with it, or alone.
   */
  async #offerUndo({ spot, before, keepUndo }: Job, { before: waiting, entry, text }: FreeFilled): Promise<TakenBack> {
    const { quizId, place } = spot;
    const hadFile = waiting[SLOTS[place].field] !== undefined;
    const type = entry.type === "video" ? "video" : "audio";
    const said = hadFile ? this.#app.t(`media.replaced.${type}`) : WANTED_WORDS[this.#app.lang].filled[type];
    const message = text === null ? said : `${said}. ${text}`;
    if (!before && !hadFile) {
      if (text !== null && !this.#app.signal.aborted) this.#app.context.shell.toast(message);
      return {};
    }
    // Back to the old clip and not to the wait: that would fetch the same clip again.
    const back = before ?? without(waiting, place === "question" ? "wanted" : "answerWanted");
    return offerClipUndo(shelfOf(this.#app, quizId), { before: back, place, now: entry.id, message }, { ...(keepUndo ? { keep: keepUndo } : {}) });
  }

  async #fill({ spot, stop }: Job): Promise<FreeResult> {
    try {
      return await fillFree({ app: this.#app, ...spot, signal: stop.signal, onBytes: (bytes) => { this.#spent.bytes += bytes; } });
    } catch (error) {
      // Kept for the reports from phones. One clip that breaks must not stop the ones after it — and it did not stop
      // by itself: whoever asked is told that it failed.
      console.error("Quizmage: a free clip could not be added", error);
      return notFilled("failed");
    }
  }
}

const QUEUES = new WeakMap<App, ClipQueue>();

/**
 * The queue of a creator: one for the whole visit.
 * @param app - the mounted creator
 * @param pause - how it waits; tests hand over their own
 */
export function queueOf(app: App, pause: Wait = wait): ClipQueue {
  const queue = QUEUES.get(app) ?? new ClipQueue(app, pause);
  QUEUES.set(app, queue);
  return queue;
}
