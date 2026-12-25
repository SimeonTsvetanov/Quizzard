// A free clip for a place that waits for one (agents media SPEC §6; lazy): the sound or the film a wanted file names on
// Wikimedia Commons is fetched — a sound as an MP3, a film as a WebM that becomes an MP4 here —, cut to the part that was
// asked for and taken in like a picked file, with its credit. One that cannot be had leaves the wait to the person, with
// the reason on it (`freeState`). Nothing here starts by itself: the queue (queue.ts) calls `fillFree`, one clip at a time —
// Wikimedia takes at most 3 requests at once and 200 a minute from a browser (net.ts keeps under both). Only a reason that
// is about the clip itself is written in the quiz (core `isFreeState`); every other one — Wikimedia asks to wait, no
// connection, no room, something broke — changes nothing there: whoever called tries later.
import type { MediaEntry, MediaSource } from "@simeonts/quizzard-quiz-core";
import { type FreeClip, type FreeState, type WaitedFile, type WantedPlace, fillWanted, isFreeState, setFreeState, wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import type { App } from "../app/state.ts";
import { updateHold } from "../dom/update-hold.ts";
import { WANTED_WORDS } from "../i18n/wanted.ts";
import { canCut } from "../media/cut/can-cut.ts";
import { rightsOf } from "../media/cut/made.ts";
import { SourceUnreachable } from "../screens/ai/pictures/net.ts";
import type { StoredQuiz } from "../storage/store.ts";
import type { Filled } from "./fill.ts";
import type { ClipType } from "./free-copy.ts";
import { download } from "./free-fetch.ts";
import { type ClipFound, type FreeFile, freeTitle, lookUpClips } from "./free-lookup.ts";
import { type PartFailure, type PartRequest, type PartResult, cutPart } from "./part.ts";
import { type ClipRefusal, type Shelf, shelfOf, takeClip } from "./shelf.ts";

/** A clip longer than this many seconds is not taken whole when no part was asked for… */
const LONG_SECONDS = 180;
/** …but its first seconds, this many. */
const FIRST_SECONDS = 60;
/** How long turning a film into an MP4 may take, in ms: the clips after it must not wait for a device that is too slow for it. */
export const CONVERT_MAX_MS = 5 * 60_000;

/** A place whose wanted file names a free clip. */
export interface FreeRequest {
  readonly app: App;
  /** The quiz, open or only stored; the open one when left out. */
  readonly quizId?: string;
  readonly questionId: string;
  readonly place: WantedPlace;
  /** Stops the work; the creator's own signal does too. */
  readonly signal?: AbortSignal;
  /** Told how many bytes are downloaded for the clip, as they come: what a visit's budget counts (queue.ts). */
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

/** What a title without a clip on Commons means for a wanted file. */
const AFTER_LOOKUP: Readonly<Record<Extract<ClipFound, string>, FreeState>> = { missing: "not-found", "other-type": "not-found", "no-copy": "cannot-convert", "too-big": "too-big" };

const notFilled = (reason: FreeNotFilled["reason"]): FreeNotFilled => ({ ok: false, reason });

/** The length of a fetched clip: as Commons says, else as the file does. */
async function lengthOf(file: File, { seconds }: FreeFile): Promise<number> {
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

/**
 * Cuts a clip, a film within {@link CONVERT_MAX_MS}: one that takes longer is `broken` — nothing final, for a page that
 * stood still in the background is late too.
 */
async function cutInTime(request: PartRequest): Promise<PartResult> {
  if (request.type === "audio") return cutPart(request);
  const clock = new AbortController();
  const timer = setTimeout(() => { clock.abort(); }, CONVERT_MAX_MS);
  try {
    const part = await cutPart({ ...request, signal: AbortSignal.any([request.signal, clock.signal]) });
    if (part.ok || !clock.signal.aborted || request.signal.aborted) return part;
    console.error("Quizmage: a free film took too long to convert and was given up");
    return { ok: false, reason: "broken" };
  } finally {
    clearTimeout(timer);
  }
}

/** A clip as it came from Commons: the copy a quiz's clip is made of. */
interface FetchedClip {
  readonly title: string;
  readonly found: FreeFile;
  readonly file: File;
}

/** Finds the clip on Commons and fetches it. */
async function fetchedClip(type: ClipType, free: FreeClip, { signal, onBytes }: Fetching): Promise<FetchedClip | FreeNotFilled> {
  // Known without asking anybody: Wikimedia hears nothing of a film that a browser without encoders cannot use. A quiz
  // carries MP4 only, and Commons has none.
  if (type === "video" && !canCut(type)) return notFilled("cannot-convert");
  const title = await freeTitle(free, signal);
  if (title === undefined) return notFilled("not-found");
  const found = (await lookUpClips([title], signal, type)).get(title) ?? "missing";
  if (typeof found === "string") return notFilled(AFTER_LOOKUP[found]);
  // The encoders are there, but not every browser has one for what an MP4 holds: asked before the download, not after.
  if (type === "video" && !(await (await import("../media/cut/convert.ts")).canWriteMp4(true))) return notFilled("cannot-convert");
  const file = await download({ copy: found, type, name: title.replace(/^File:/, ""), signal, onBytes });
  return typeof file === "string" ? notFilled(file) : { title, found, file };
}

/** Why a file that was not cut is not taken as it is; `null` when it may be: a sound of which no part was asked for. */
async function whyNotWhole(file: File, type: ClipType, isPart: boolean): Promise<FreeState | null> {
  // Never the WebM itself: a film that was not converted is not for a quiz.
  if (type === "video") return "cannot-convert";
  // A part was asked for and it was not cut: the whole file is not what was asked, so it is not taken. A file this
  // browser cannot even read is no clip for it; one it reads and cannot cut is the person's to add from a computer.
  if (!isPart) return null;
  return (await isRead(file)) ? "cannot-cut" : "cannot-convert";
}

/** Finds, fetches and cuts the clip a wanted file names. */
async function readyClip({ type, from = 0, to }: WaitedFile, free: FreeClip, fetching: Fetching): Promise<ReadyClip | FreeNotFilled> {
  const fetched = await fetchedClip(type, free, fetching);
  if ("reason" in fetched) return fetched;
  const { title, found, file } = fetched;
  const seconds = await lengthOf(file, found);
  const isFirstMinute = from === 0 && to === undefined && seconds > LONG_SECONDS;
  const end = isFirstMinute ? FIRST_SECONDS : to;
  const part = await cutInTime({ file, type, signal: fetching.signal, from, ...(end === undefined ? {} : { to: end }) });
  if (!part.ok) return { ...notFilled(AFTER_CUT[part.reason]), ...(part.seconds === undefined ? {} : { seconds: hundredths(part.seconds) }) };
  const why = part.file === file ? await whyNotWhole(file, type, part.note === "whole" && !isFirstMinute) : null;
  if (why !== null) return notFilled(why);
  const whole: MediaSource = { seconds: hundredths(seconds), from: 0, to: hundredths(seconds) };
  const tookFirstMinute = isFirstMinute && part.source !== undefined;
  const isShorter = part.note === "shorter";
  // Kept with the file: nobody watched it come in, and the row and an assistant's reading say it later.
  const firstMinute: Pick<MediaSource, "note"> = tookFirstMinute ? { note: "first-minute" } : {};
  const kept: Pick<MediaSource, "note"> = isShorter ? { note: "shorter" } : firstMinute;
  const source: MediaSource = { ...(part.source ?? whole), name: title.replace(/^File:/, ""), commons: title, ...kept };
  return { ok: true, file: part.file, note: isShorter ? "shorter" : null, isFirstMinute: tookFirstMinute, known: { credit: found.credit, ...rightsOf(found), source } };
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
 * minute when none was and it is longer than 3 minutes —, a film turned into an MP4, and put in the place, which stops
 * waiting in the same change. One that cannot be had is noted on the wanted file, and the person is asked for a file of their own — also when a part
 * was asked for and this browser cannot cut, or cannot convert a film: the file as it is is never taken in its place. A place the person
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
