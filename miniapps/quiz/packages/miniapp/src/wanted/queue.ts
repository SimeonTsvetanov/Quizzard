// The free clips quizzes wait for, one at a time (agents media SPEC §6; lazy): fetched after an assistant wrote a quiz
// that names some, after one it made with Quizmage closed was added, and when a quiz that still waits for one is opened —
// also with the assistant's switch off, for the wait is the quiz's own. Nothing is fetched over a game. A clip that cannot
// be had is the person's to add (free.ts notes why) and the next one is tried. Wikimedia asking to wait is tried again
// after a moment, three times in all. Without a connection a clip is left for when there is one, without room on the
// device for the quiz's next opening.
import { type Question, type Quiz, without } from "@simeonts/quizzard-quiz-core";
import { type WantedPlace, setFreeState, wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import type { App } from "../app/state.ts";
import { updateHold } from "../dom/update-hold.ts";
import { WANTED_WORDS } from "../i18n/wanted.ts";
import { SLOTS } from "../screens/file-slot.ts";
import { type Wait, afterGame, wait } from "./calm.ts";
import { tellChecklist } from "./lists.ts";
import { offerClipUndo } from "./clip-undo.ts";
import { type FreeFilled, type FreeNotFilled, type FreeResult, fillFree } from "./free.ts";
import { showChanged } from "./redraw.ts";
import { shelfOf } from "./shelf.ts";

/** How long Wikimedia is left alone after it asked to wait, in ms. */
export const RETRY_WAIT_MS = 5_000;
/** How often one clip is asked for when Wikimedia asks to wait; then it is the person's to add. */
export const TRIES = 3;
/** How long a clip that could not be had just now is left alone by {@link ClipQueue.resume}, in ms. */
export const REST_MS = 60_000;

/** A place whose free clip is fetched. */
export interface ClipSpot {
  readonly quizId: string;
  readonly questionId: string;
  readonly place: WantedPlace;
}

/** A clip in the queue. */
interface Job {
  readonly spot: ClipSpot;
  /** Whoever asked for it, by the signal that ends them: it goes on while one of them is there. */
  readonly holders: Set<AbortSignal>;
  readonly stop: AbortController;
  readonly done: Promise<FreeResult>;
  readonly settle: (result: FreeResult) => void;
  /** The question before the clip was asked for: what the Undo of a clip somebody asked for goes back to. */
  before: Question | undefined;
  tries: number;
}

const notFilled = (reason: FreeNotFilled["reason"]): FreeNotFilled => ({ ok: false, reason });

const isSame = (a: ClipSpot, b: ClipSpot): boolean => a.quizId === b.quizId && a.questionId === b.questionId && a.place === b.place;

/** The free clips on their way into the quizzes of one mounted creator. */
export class ClipQueue {
  readonly #app: App;
  readonly #wait: Wait;
  #jobs: readonly Job[] = [];
  /** Clips that wait for a connection. */
  #parked: readonly Job[] = [];
  /** Clips that could not be had, by when that was: the screen drawn after it must not ask for the same clip at once. */
  #rests: readonly { readonly spot: ClipSpot; readonly since: number }[] = [];
  #isRunning = false;

  constructor(app: App, pause: Wait) {
    this.#app = app;
    this.#wait = pause;
    window.addEventListener("online", () => { this.#unpark(); }, { signal: app.signal });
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
   * Goes on with the free clips of a quiz on show, as {@link fetchAll}, but for those that could not be had a moment ago
   * (no connection, a full device). Every drawing of the screen asks, and a clip that fails draws it again: without the
   * rest the two would go round for ever, with a download each time.
   * @param quiz - the quiz as it is now
   * @param signal - whoever asks, as in {@link fetchAll}
   */
  resume(quiz: Quiz, signal: AbortSignal): void {
    const now = performance.now();
    this.#rests = this.#rests.filter(({ since }) => now - since < REST_MS);
    this.#putAll(this.#freeSpots(quiz).filter((spot) => !this.#rests.some((rest) => isSame(rest.spot, spot))), signal);
  }

  /**
   * Fetches one clip next, before the others that wait.
   * @param spot - its place
   * @param signal - whoever asks, as in {@link fetchAll}
   * @param before - the question before it was asked to wait; once the clip is there a toast offers to go back to it
   * @returns what became of it; a clip left for later settles too, with why
   */
  fetchNext(spot: ClipSpot, signal: AbortSignal, before: Question): Promise<FreeResult> {
    const job = this.#put(spot, signal);
    if (!job) return Promise.resolve(notFilled("stopped"));
    job.before = before;
    this.#jobs = [job, ...this.#jobs.filter((one) => one !== job)];
    void this.#run();
    return job.done;
  }

  /** Whether the free clip of a place is on its way: nobody needs to add that file now. */
  isComing(spot: ClipSpot): boolean {
    return this.#jobs.some((job) => isSame(job.spot, spot));
  }

  /** The places of a quiz whose free clip nobody has given up. */
  #freeSpots(quiz: Quiz): readonly ClipSpot[] {
    return wantedFiles(quiz, this.#app.env.registries)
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
    this.#parked = this.#parked.filter((job) => !isSame(job.spot, spot));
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
    const { promise, resolve } = Promise.withResolvers<FreeResult>();
    return { spot, holders: new Set(), stop: new AbortController(), done: promise, settle: resolve, before: undefined, tries: 0 };
  }

  /** One of those who asked is gone; with the last of them the clip is not fetched. */
  #letGo(job: Job, signal: AbortSignal): void {
    job.holders.delete(signal);
    if (job.holders.size > 0) return;
    job.stop.abort();
    this.#parked = this.#parked.filter(({ holders }) => holders.size > 0); // because a clip left for later has its job's holders
    this.#end(job, notFilled("stopped"));
  }

  #end(job: Job, result: FreeResult): void {
    this.#jobs = this.#jobs.filter((one) => one !== job);
    job.settle(result);
  }

  /** There is a connection again: what was left for that goes on. */
  #unpark(): void {
    const back = this.#parked;
    this.#parked = [];
    for (const { spot, holders, before } of back) {
      for (const signal of holders) {
        const job = this.#put(spot, signal);
        if (job) job.before ??= before;
      }
    }
    for (const quizId of new Set(back.map(({ spot }) => spot.quizId))) void showChanged(this.#app, quizId);
    void this.#run();
  }

  /** Works the queue off, with the app's updates held off until it is empty: a reload would drop what waits. */
  async #run(): Promise<void> {
    if (this.#isRunning) return;
    this.#isRunning = true;
    const release = updateHold(this.#app.context)();
    try {
      while (this.#jobs.length > 0 && (await afterGame(this.#app, this.#wait))) {
        const [job] = this.#jobs; // read after the game: one that nobody asks for any more is gone by now
        if (job) await this.#fetch(job);
      }
    } finally {
      this.#isRunning = false;
      release();
    }
  }

  /** Tries one clip; it stays first in the queue when it is to be tried again. */
  async #fetch(job: Job): Promise<void> {
    const result = await this.#fill(job);
    if (job.stop.signal.aborted) return;
    if (result.ok) await this.#offerUndo(job, result);
    // The place asks for another file by now: that one is tried, or found to be the person's to add.
    else if (result.reason === "changed" && (job.tries += 1) < TRIES) return;
    else if (result.reason === "busy" && (await this.#triesAgain(job))) return;
    else if (result.reason === "offline") this.#parked = [...this.#parked, this.#again(job)];
    this.#rests = this.#rests.filter(({ spot }) => !isSame(spot, job.spot));
    if (!result.ok) this.#rests = [...this.#rests, { spot: job.spot, since: performance.now() }];
    this.#end(job, !result.ok && result.reason === "busy" ? notFilled("not-found") : result);
    await showChanged(this.#app, job.spot.quizId);
  }

  /** Whether a clip Wikimedia asked to wait for is tried once more, after the wait; the last time it is given up. */
  async #triesAgain(job: Job): Promise<boolean> {
    job.tries += 1;
    if (job.tries < TRIES) await this.#wait(RETRY_WAIT_MS, job.stop.signal);
    else await this.#giveUp(job.spot);
    return job.tries < TRIES;
  }

  /** Undo of a clip that somebody asked for, or that took the place of another one; the clips of a new quiz need none. */
  async #offerUndo({ spot, before }: Job, { before: waiting, entry }: FreeFilled): Promise<void> {
    const { quizId, place } = spot;
    const hadFile = waiting[SLOTS[place].field] !== undefined;
    if (!before && !hadFile) return;
    // Back to the old clip and not to the wait: that would fetch the same clip again.
    const back = before ?? without(waiting, place === "question" ? "wanted" : "answerWanted");
    const message = hadFile ? this.#app.t("media.replaced.audio") : WANTED_WORDS[this.#app.lang].filled.audio;
    await offerClipUndo(shelfOf(this.#app, quizId), { before: back, place, now: entry.id, message });
  }

  /** The same clip for a later time: who waited for it now is told that it is later. */
  #again(job: Job): Job {
    return { ...this.#newJob(job.spot), holders: job.holders, before: job.before };
  }

  async #fill({ spot, stop }: Job): Promise<FreeResult> {
    try {
      return await fillFree({ app: this.#app, ...spot, signal: stop.signal });
    } catch (error) {
      // Kept for the reports from phones. Because one clip that breaks must not stop the ones after it, it is left as it is.
      console.error("Quizmage: a free clip could not be added", error);
      return notFilled("stopped");
    }
  }

  /** Notes that the clip is the person's to add, though nobody knows whether there is one. */
  async #giveUp({ quizId, questionId, place }: ClipSpot): Promise<void> {
    const { registries } = this.#app.env;
    await shelfOf(this.#app, quizId).edit((quiz) => {
      const slot = wantedFiles(quiz, registries).find((one) => one.questionId === questionId && one.place === place);
      return slot ? setFreeState(quiz, slot, "not-found", registries) : quiz;
    }).catch(() => null); // because a full device cannot note it either: it is tried again with the quiz's next opening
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
