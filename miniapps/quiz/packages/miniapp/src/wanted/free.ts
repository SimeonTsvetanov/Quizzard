// A free clip for a place that waits for one (agents media SPEC §6; lazy): the sound a wanted file names on Wikimedia
// Commons is fetched as an MP3, cut to the part that was asked for and taken in like a picked file, with its credit. One
// that cannot be had leaves the wait to the person, with the reason on it (`freeState`). Nothing here starts by itself:
// the queue (queue.ts) calls `fillFree`, one clip at a time — Wikimedia takes at most 3 requests at once and 200 a minute
// from a browser (net.ts keeps under both). Only a reason that is about the clip itself is written in the quiz (core
// `isFreeState`); every other one — Wikimedia asks to wait, no connection, no room, something broke — changes nothing
// there: whoever called tries later.
import type { MediaEntry, MediaSource } from "@simeonts/quizzard-quiz-core";
import { type FreeClip, type FreeState, type WaitedFile, type WantedPlace, fillWanted, isFreeState, setFreeState, wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import type { App } from "../app/state.ts";
import { updateHold } from "../dom/update-hold.ts";
import { WANTED_WORDS } from "../i18n/wanted.ts";
import { SourceUnreachable, fetched } from "../screens/ai/pictures/net.ts";
import { hasRoomFor } from "../storage/space.ts";
import type { StoredQuiz } from "../storage/store.ts";
import type { Filled } from "./fill.ts";
import { type FreeSound, freeTitle, lookUpClips } from "./free-lookup.ts";
import { type PartFailure, cutPart } from "./part.ts";
import { type ClipRefusal, type Shelf, shelfOf, takeClip } from "./shelf.ts";

/** The largest file that is fetched to cut a part out of, in bytes. */
const SOURCE_MAX_BYTES = 30 * 1024 * 1024;
/** A clip longer than this many seconds is not taken whole when no part was asked for… */
const LONG_SECONDS = 180;
/** …but its first seconds, this many. */
const FIRST_SECONDS = 60;
/** How long one clip may take to come, in ms; then Wikimedia counts as busy. */
export const DOWNLOAD_MAX_MS = 120_000;
/** Kept free on the device beside a clip that comes in by itself, in bytes: nobody chose to fill the device with it. */
export const CLIP_HEADROOM_BYTES = 200 * 1024 * 1024;

/** A place whose wanted file names a free clip. */
export interface FreeRequest {
  readonly app: App;
  /** The quiz, open or only stored; the open one when left out. */
  readonly quizId?: string;
  readonly questionId: string;
  readonly place: WantedPlace;
  /** Stops the work; the creator's own signal does too. */
  readonly signal?: AbortSignal;
  /** Told how many bytes were downloaded for the clip: what a visit's budget counts (queue.ts). */
  readonly onBytes?: (bytes: number) => void;
}

/** A place that has its free clip, as {@link Filled} says, with the clip's credit and `source.commons`. */
export interface FreeFilled extends Filled {
  /** Never `whole`: a part this browser cannot cut is not taken whole in its place. */
  readonly note: "shorter" | null;
  /** No part was asked for and the clip is long: only its first minute was taken. */
  readonly isFirstMinute: boolean;
}

/**
 * Why a clip is not in. A {@link FreeState} is written on the wanted file: it is the person's turn. The others leave the
 * quiz as it was: `busy` (Wikimedia asks to wait; also when it refuses), `offline`, `space` (this device is full),
 * `quiz-full` (the quiz has no room for it), `failed` (something broke that is not the clip's fault), `stopped`,
 * `changed` (the place asks for another file by now) and `gone` (nothing waits there any more, no free clip is named,
 * or the quiz is not there).
 */
export interface FreeNotFilled {
  readonly ok: false;
  readonly reason: FreeState | "busy" | "offline" | "space" | "quiz-full" | "failed" | "stopped" | "changed" | "gone";
  /** The clip's length in seconds, when the reason is about it (`too-short`). */
  readonly seconds?: number;
}

/** What {@link fillFree} did. */
export type FreeResult = FreeFilled | FreeNotFilled;

/** A clip that was fetched and cut. */
interface ReadyClip {
  readonly ok: true;
  readonly file: File;
  readonly known: Required<Pick<MediaEntry, "credit" | "source">> & Pick<MediaEntry, "attribution">;
  readonly note: "shorter" | null;
  readonly isFirstMinute: boolean;
}

/**
 * What a part that could not be cut means for a free clip. Final only where it is about the clip: a cutter that did not
 * load or broke on a file it can read (`broken`) is tried again later.
 */
const AFTER_CUT: Readonly<Record<PartFailure, FreeNotFilled["reason"]>> = { "too-short": "too-short", "too-big": "too-big", failed: "cannot-convert", broken: "failed", stopped: "stopped" };

/** What a refusal of the usual check means for a free clip; a full quiz and a full device are not the clip's fault. */
const AFTER_CHECK: Readonly<Record<ClipRefusal, FreeNotFilled["reason"]>> = { "too-big": "too-big", "quiz-full": "quiz-full", format: "cannot-convert", unplayable: "cannot-convert", "no-space": "space", failed: "failed" };

const notFilled = (reason: FreeNotFilled["reason"]): FreeNotFilled => ({ ok: false, reason });

/** The statuses that say a file is not there, and will not be. */
const GONE_STATUSES: readonly number[] = [404, 410];

/** The bytes of an answer, read piece by piece so that one that is too big is left as soon as that shows; `null` then. */
async function readUpTo(response: Response, maxBytes: number): Promise<Uint8Array<ArrayBuffer>[] | null> {
  const pieces: Uint8Array<ArrayBuffer>[] = [];
  if (!response.body) return pieces;
  const reader = response.body.getReader();
  const announced = Number(response.headers.get("content-length") ?? 0);
  let bytes = 0;
  while (announced <= maxBytes && bytes <= maxBytes) {
    const { done, value } = await reader.read();
    if (done) return pieces;
    pieces.push(value);
    bytes += value.byteLength;
  }
  await reader.cancel();
  return null;
}

/** Fetches the clip's MP3 under a name of its own. */
async function download({ url, bytes = 0 }: FreeSound, name: string, signal: AbortSignal): Promise<File | FreeNotFilled> {
  if (bytes > SOURCE_MAX_BYTES) return notFilled("too-big");
  // Asked before the bytes come, not after: a device without room downloads nothing.
  if (!(await hasRoomFor(bytes + CLIP_HEADROOM_BYTES))) return notFilled("space");
  const clock = new AbortController();
  const timer = setTimeout(() => { clock.abort(); }, DOWNLOAD_MAX_MS);
  try {
    // Its turn at Wikimedia lasts while the bytes come (net.ts).
    return await fetched(url, AbortSignal.any([signal, clock.signal]), async (response) => {
      if (GONE_STATUSES.includes(response.status)) return notFilled("not-found");
      if (!response.ok) {
        // Kept for the reports: a refusal (403), a moved file — nothing that says there is no such clip.
        console.error("Quizmage: a free clip was not handed out", response.status);
        throw new SourceUnreachable("busy");
      }
      const pieces = await readUpTo(response, SOURCE_MAX_BYTES);
      return pieces === null ? notFilled("too-big") : new File(pieces, name, { type: "audio/mpeg" });
    });
  } catch (error) {
    if (signal.aborted || error instanceof SourceUnreachable) throw error;
    // Because it took too long, or the connection broke off half-way.
    throw new SourceUnreachable(clock.signal.aborted || navigator.onLine ? "busy" : "offline");
  } finally {
    clearTimeout(timer);
  }
}

/** The length of a fetched clip: as Commons says, else as the file does. */
async function lengthOf(file: File, { seconds }: FreeSound): Promise<number> {
  return seconds ?? (await import("../media/cut/convert.ts")).clipSeconds(file);
}

/** Whether this browser can read a fetched sound at all; taken as "yes" when the reader itself does not come. */
async function isRead(file: File): Promise<boolean> {
  try {
    return await (await import("../media/cut/convert.ts")).canRead(file, false);
  } catch {
    return true; // because nothing is known of the file then
  }
}

/** Hundredths of a second, as every source is kept (media/cut/made.ts). */
const hundredths = (seconds: number): number => Math.round(seconds * 100) / 100;

/** How a clip is fetched: what stops it, and who is told what was downloaded for it. */
interface Fetching {
  readonly signal: AbortSignal;
  readonly onBytes: ((bytes: number) => void) | undefined;
}

/** Finds, fetches and cuts the clip a wanted file names. */
async function readyClip({ type, from = 0, to }: WaitedFile, free: FreeClip, { signal, onBytes }: Fetching): Promise<ReadyClip | FreeNotFilled> {
  if (type !== "audio") return notFilled("cannot-convert"); // a free film must be converted first (PLAN MD-11)
  const title = await freeTitle(free, signal);
  const sound = title === undefined ? "missing" : (await lookUpClips([title], signal)).get(title);
  if (title === undefined || sound === undefined || sound === "missing" || sound === "not-sound") return notFilled("not-found");
  if (sound === "no-mp3") return notFilled("cannot-convert");
  const name = title.replace(/^File:/, "");
  const file = await download(sound, `${name.replace(/\.[a-z0-9]{1,5}$/i, "")}.mp3`, signal);
  if ("reason" in file) return file;
  onBytes?.(file.size);
  const seconds = await lengthOf(file, sound);
  const isFirstMinute = from === 0 && to === undefined && seconds > LONG_SECONDS;
  const end = isFirstMinute ? FIRST_SECONDS : to;
  const part = await cutPart({ file, type, signal, from, ...(end === undefined ? {} : { to: end }) });
  if (!part.ok) return { ...notFilled(AFTER_CUT[part.reason]), ...(part.seconds === undefined ? {} : { seconds: hundredths(part.seconds) }) };
  // A part was asked for and it was not cut: the whole file is not what was asked, so it is not taken. A file this
  // browser cannot even read is no clip for it; one it reads and cannot cut is the person's to add from a computer.
  if (part.note === "whole" && !isFirstMinute) return notFilled((await isRead(file)) ? "cannot-cut" : "cannot-convert");
  const whole: MediaSource = { seconds: hundredths(seconds), from: 0, to: hundredths(seconds) };
  const tookFirstMinute = isFirstMinute && part.source !== undefined;
  const isShorter = part.note === "shorter";
  // Kept with the file: nobody watched it come in, and the row and an assistant's reading say it later.
  const firstMinute: Pick<MediaSource, "note"> = tookFirstMinute ? { note: "first-minute" } : {};
  const kept: Pick<MediaSource, "note"> = isShorter ? { note: "shorter" } : firstMinute;
  return { ok: true, file: part.file, note: isShorter ? "shorter" : null, isFirstMinute: tookFirstMinute, known: { credit: sound.credit, ...(sound.attribution === undefined ? {} : { attribution: sound.attribution }), source: { ...(part.source ?? whole), name, commons: title, ...kept } } };
}

/** The same with every way to be refused as a reason. */
async function prepared(wanted: WaitedFile, free: FreeClip, fetching: Fetching): Promise<ReadyClip | FreeNotFilled> {
  const { signal } = fetching;
  try {
    const clip = await readyClip(wanted, free, fetching);
    return signal.aborted ? notFilled("stopped") : clip;
  } catch (error) {
    if (signal.aborted) return notFilled("stopped");
    if (error instanceof SourceUnreachable) return notFilled(error.reason);
    throw error;
  }
}

/** What is not as it was asked, in words for the person; `null` when the clip is as asked. */
function noteText(app: App, { note, isFirstMinute }: Pick<ReadyClip, "note" | "isFirstMinute">): string | null {
  const words = WANTED_WORDS[app.lang];
  if (note !== null) return words[note];
  return isFirstMinute ? words.firstMinute : null;
}

/** What a question of the quiz waits for at a place. */
function waitedIn(app: App, stored: StoredQuiz | null, { questionId, place }: FreeRequest): WaitedFile | undefined {
  return stored ? wantedFiles(stored.quiz, app.env.registries).find((slot) => slot.questionId === questionId && slot.place === place)?.wanted : undefined;
}

/** Stores the clip and points the question at it, while the place still waits for exactly this file. */
async function put(shelf: Shelf, clip: ReadyClip, wanted: WaitedFile, request: FreeRequest, signal: AbortSignal): Promise<FreeResult> {
  const { app } = shelf;
  const { questionId, place } = request;
  const taken = await takeClip(shelf, {
    questionId, place, file: clip.file, type: wanted.type, known: clip.known,
    point: (quiz, mediaId) => (signal.aborted ? quiz : fillWanted(quiz, questionId, place, mediaId, app.env.registries, wanted)),
  });
  if (taken.ok) return { ok: true, entry: taken.entry, before: taken.before, place, note: clip.note, text: noteText(app, clip), isFirstMinute: clip.isFirstMinute };
  if (signal.aborted) return notFilled("stopped");
  if (taken.reason !== undefined) return notFilled(AFTER_CHECK[taken.reason]);
  return notFilled(waitedIn(app, await shelf.read(), request) === undefined ? "gone" : "changed");
}

/** The work of {@link fillFree}, once updates are held off. */
async function fill(request: FreeRequest): Promise<FreeResult> {
  const { app, questionId, place, quizId = app.current?.quiz.id } = request;
  if (quizId === undefined) return notFilled("gone");
  const shelf = shelfOf(app, quizId);
  const wanted = waitedIn(app, await shelf.read(), request);
  if (!wanted?.free) return notFilled("gone");
  const signal = request.signal ? AbortSignal.any([app.signal, request.signal]) : app.signal;
  const clip = await prepared(wanted, wanted.free, { signal, onBytes: request.onBytes });
  const result = clip.ok ? await put(shelf, clip, wanted, request, signal) : clip;
  if (result.ok || !isFreeState(result.reason)) return result;
  const { reason } = result;
  const noted = await shelf.edit((quiz) => setFreeState(quiz, { questionId, place, wanted }, reason, app.env.registries));
  // Not noted: the place asks for something else by now, or its quiz is gone — then this answer is about nothing any more.
  return noted ? result : notFilled(waitedIn(app, await shelf.read(), request) === undefined ? "gone" : "changed");
}

/**
 * Tries the free clip of a wanted file: fetched from Wikimedia Commons, cut to the part that was asked for — its first
 * minute when none was and it is longer than 3 minutes — and put in the place, which stops waiting in the same change.
 * One that cannot be had is noted on the wanted file, and the person is asked for a file of their own — also when a part
 * was asked for and this browser cannot cut: the whole file is never taken in its place. A place the person
 * filled meanwhile keeps their file. Nothing is drawn and no toast is shown: whoever calls does that, and tells the
 * quiz's checklist (`tellChecklist`). The app's updates are held off meanwhile — and only they: a screen may be drawn again
 * while a clip comes in, for nothing of it is on that screen (dom/update-hold.ts `isWorking`).
 * @param request - the place in the quiz
 * @returns what was done or why not; a clip that did not get in leaves nothing on the device
 * @throws when a part of the app itself could not be loaded, the device's storage could not be read or the browser broke
 */
export async function fillFree(request: FreeRequest): Promise<FreeResult> {
  const release = updateHold(request.app.context)();
  try {
    return await fill(request);
  } finally {
    release();
  }
}
