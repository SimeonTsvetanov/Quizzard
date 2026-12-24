// A free clip for a place that waits for one (agents media SPEC §6; lazy): the sound a wanted file names on Wikimedia
// Commons is fetched as an MP3, cut to the part that was asked for and taken in like a picked file, with its credit. One
// that cannot be had leaves the wait to the person, with the reason on it (`freeState`). Nothing here starts by itself:
// the queue (queue.ts) calls `fillFree`, one clip at a time — Wikimedia takes at most 3 requests at once and 200 a minute
// from a browser. "busy" and "offline" change nothing in the quiz: whoever called tries later.
import type { MediaEntry, MediaSource } from "@simeonts/quizzard-quiz-core";
import { type FreeClip, type FreeState, type WaitedFile, type WantedPlace, fillWanted, setFreeState, wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import type { App } from "../app/state.ts";
import { updateHold } from "../dom/update-hold.ts";
import { WANTED_WORDS } from "../i18n/wanted.ts";
import type { RefusalReason } from "../media/import.ts";
import { SourceUnreachable, get } from "../screens/ai/pictures/net.ts";
import type { StoredQuiz } from "../storage/store.ts";
import type { Filled } from "./fill.ts";
import { type FreeSound, freeTitle, lookUpClips } from "./free-lookup.ts";
import { type PartFailure, type PartNote, cutPart } from "./part.ts";
import { type Shelf, shelfOf, takeClip } from "./shelf.ts";

/** The largest file that is fetched to cut a part out of, in bytes. */
const SOURCE_MAX_BYTES = 30 * 1024 * 1024;
/** A clip longer than this many seconds is not taken whole when no part was asked for… */
const LONG_SECONDS = 180;
/** …but its first seconds, this many. */
const FIRST_SECONDS = 60;

/** A place whose wanted file names a free clip. */
export interface FreeRequest {
  readonly app: App;
  /** The quiz, open or only stored; the open one when left out. */
  readonly quizId?: string;
  readonly questionId: string;
  readonly place: WantedPlace;
  /** Stops the work; the creator's own signal does too. */
  readonly signal?: AbortSignal;
}

/** A place that has its free clip, as {@link Filled} says, with the clip's credit and `source.commons`. */
export interface FreeFilled extends Filled {
  /** No part was asked for and the clip is long: only its first minute was taken. */
  readonly isFirstMinute: boolean;
}

/**
 * Why a clip is not in. A {@link FreeState} is written on the wanted file: it is the person's turn. The others leave the
 * quiz as it was: `busy` (Wikimedia asks to wait; also when it refuses), `offline`, `space` (this device is full),
 * `stopped`, `changed` (the place asks for another file by now) and `gone` (nothing waits there any more, no free clip is
 * named, or the quiz is not there).
 */
export interface FreeNotFilled {
  readonly ok: false;
  readonly reason: FreeState | "busy" | "offline" | "space" | "stopped" | "changed" | "gone";
}

/** What {@link fillFree} did. */
export type FreeResult = FreeFilled | FreeNotFilled;

/** A clip that was fetched and cut. */
interface ReadyClip {
  readonly ok: true;
  readonly file: File;
  readonly known: Required<Pick<MediaEntry, "credit" | "source">>;
  readonly note: PartNote | null;
  readonly isFirstMinute: boolean;
}

/** What a part that could not be cut means for a free clip: one that ends before the part starts is not the one meant. */
const AFTER_CUT: Readonly<Record<PartFailure, FreeNotFilled["reason"]>> = { "too-short": "not-found", "too-big": "too-big", failed: "cannot-convert", stopped: "stopped" };

/** What a refusal of the usual check means for a free clip. */
const AFTER_CHECK: Readonly<Record<RefusalReason, FreeNotFilled["reason"]>> = { "too-big": "too-big", "quiz-full": "too-big", format: "cannot-convert", unplayable: "cannot-convert", "no-space": "space" };

const notFilled = (reason: FreeNotFilled["reason"]): FreeNotFilled => ({ ok: false, reason });

/** Whether a reason ends the search for a free clip: only these are kept in the quiz. */
function isFinal(reason: FreeNotFilled["reason"]): reason is FreeState {
  return reason === "not-found" || reason === "cannot-convert" || reason === "too-big";
}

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
  const response = await get(url, signal);
  if (!response.ok) return notFilled("not-found");
  try {
    const pieces = await readUpTo(response, SOURCE_MAX_BYTES);
    return pieces === null ? notFilled("too-big") : new File(pieces, name, { type: "audio/mpeg" });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new SourceUnreachable(navigator.onLine ? "busy" : "offline"); // because the connection broke off half-way
  }
}

/** The length of a fetched clip: as Commons says, else as the file does. */
async function lengthOf(file: File, { seconds }: FreeSound): Promise<number> {
  return seconds ?? (await import("../media/cut/convert.ts")).clipSeconds(file);
}

/** Hundredths of a second, as every source is kept (media/cut/made.ts). */
const hundredths = (seconds: number): number => Math.round(seconds * 100) / 100;

/** Finds, fetches and cuts the clip a wanted file names. */
async function readyClip({ type, from = 0, to }: WaitedFile, free: FreeClip, signal: AbortSignal): Promise<ReadyClip | FreeNotFilled> {
  if (type !== "audio") return notFilled("cannot-convert"); // a free film must be converted first (PLAN MD-11)
  const title = await freeTitle(free, signal);
  const sound = title === undefined ? "missing" : (await lookUpClips([title], signal)).get(title);
  if (title === undefined || sound === undefined || sound === "missing" || sound === "not-sound") return notFilled("not-found");
  if (sound === "no-mp3") return notFilled("cannot-convert");
  const name = title.replace(/^File:/, "");
  const file = await download(sound, `${name.replace(/\.[a-z0-9]{1,5}$/i, "")}.mp3`, signal);
  if ("reason" in file) return file;
  const seconds = await lengthOf(file, sound);
  const isFirstMinute = from === 0 && to === undefined && seconds > LONG_SECONDS;
  const end = isFirstMinute ? FIRST_SECONDS : to;
  const part = await cutPart({ file, type, signal, from, ...(end === undefined ? {} : { to: end }) });
  if (!part.ok) return notFilled(AFTER_CUT[part.reason]);
  const whole: MediaSource = { seconds: hundredths(seconds), from: 0, to: hundredths(seconds) };
  return { ok: true, file: part.file, note: part.note, isFirstMinute: isFirstMinute && part.source !== undefined, known: { credit: sound.credit, source: { ...(part.source ?? whole), name, commons: title } } };
}

/** The same with every way to be refused as a reason. */
async function prepared(wanted: WaitedFile, free: FreeClip, signal: AbortSignal): Promise<ReadyClip | FreeNotFilled> {
  try {
    const clip = await readyClip(wanted, free, signal);
    return signal.aborted ? notFilled("stopped") : clip;
  } catch (error) {
    if (signal.aborted) return notFilled("stopped");
    if (error instanceof SourceUnreachable) return notFilled(error.reason);
    throw error;
  }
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
  if (taken.ok) return { ok: true, entry: taken.entry, before: taken.before, place, note: clip.note, text: clip.note && WANTED_WORDS[app.lang][clip.note], isFirstMinute: clip.isFirstMinute };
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
  const clip = await prepared(wanted, wanted.free, signal);
  const result = clip.ok ? await put(shelf, clip, wanted, request, signal) : clip;
  if (result.ok || !isFinal(result.reason)) return result;
  const { reason } = result;
  const noted = await shelf.edit((quiz) => setFreeState(quiz, { questionId, place, wanted }, reason, app.env.registries));
  // Not noted: the place asks for something else by now, or its quiz is gone — then this answer is about nothing any more.
  return noted ? result : notFilled(waitedIn(app, await shelf.read(), request) === undefined ? "gone" : "changed");
}

/**
 * Tries the free clip of a wanted file: fetched from Wikimedia Commons, cut to the part that was asked for — its first
 * minute when none was and it is longer than 3 minutes — and put in the place, which stops waiting in the same change.
 * One that cannot be had is noted on the wanted file, and the person is asked for a file of their own. A place the person
 * filled meanwhile keeps their file. Nothing is drawn and no toast is shown: whoever calls does that, and tells the
 * quiz's checklist (`tellChecklist`). The app's updates are held off meanwhile — and only they: a screen may be drawn again
 * while a clip comes in, for nothing of it is on that screen (dom/update-hold.ts `isWorking`).
 * @param request - the place in the quiz
 * @returns what was done or why not; a clip that did not get in leaves nothing on the device
 * @throws when a part of the app itself could not be loaded or the browser broke; the quiz is as it was
 */
export async function fillFree(request: FreeRequest): Promise<FreeResult> {
  const release = updateHold(request.app.context)();
  try {
    return await fill(request);
  } finally {
    release();
  }
}
