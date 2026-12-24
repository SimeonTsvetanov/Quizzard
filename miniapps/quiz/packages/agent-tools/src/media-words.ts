// What `set_media` answers (docs/agents/media/SPEC.md §5a): each outcome of the app as a sentence an assistant can act on
// (SPEC R4) — what is in place, whose turn it is, and why something is not done.
import { QUIZ_MEDIA_MAX_BYTES, clockText } from "@simeonts/quizzard-quiz-core";
import type { FreeMiss, MediaCutOutcome, MediaSetOutcome } from "./media-types.ts";

const KB = 1024;
const MB = 1024 * 1024;

/** Longest name of a file a sentence shows, in characters: a stranger wrote it. */
const NAME_MAX = 80;

/** Every change of a clip can be taken back in the app. */
export const CAN_UNDO = "The person can undo this in Quizmage.";

/** Every refusal starts so. */
const NOTHING = "Nothing was changed: ";

/** A size in words: "412 kB", "3.1 MB". */
function sizeText(bytes: number): string {
  return bytes < MB ? `${String(Math.floor(bytes / KB))} kB` : `${String(bytes >= 10 * MB ? Math.floor(bytes / MB) : Math.floor((bytes * 10) / MB) / 10)} MB`;
}

/** Seconds as a call writes them: "185 s". */
export const secondsText = (seconds: number): string => `${String(Math.round(seconds * 100) / 100)} s`;

/**
 * There is no room for a clip.
 * @param roomBytes - what is left of the quiz's media
 */
export function noRoom(roomBytes: number): string {
  return `${NOTHING}there is no room for the clip. The quiz has ${sizeText(roomBytes)} left of its ${String(QUIZ_MEDIA_MAX_BYTES / MB)} MB of media. Take a clip off first, or cut one.`;
}

/**
 * The part to keep is not in the clip.
 * @param seconds - the clip's length; not known when left out
 */
export function notInside(seconds: number | undefined): string {
  const length = seconds === undefined ? "" : `the clip is ${secondsText(seconds)} long, and `;
  return `${NOTHING}${length}the part to keep must lie inside it and be at least 0.5 s long. For more of the original file the person must add it again: call with \`want\` and the \`from\` and \`to\` you need.`;
}

/** Why the free clip is not there, in words that begin a sentence. */
function missText(reason: FreeMiss, type: string): string {
  switch (reason) {
    case "not-found": return `Wikimedia Commons has no such free ${type} (find_free_media gives real file titles).`;
    case "cannot-convert": return type === "video" ? "A free video cannot be used on this device." : "This free clip cannot be used on this device.";
    case "too-big": return "The free clip is too big.";
    case "busy": return "Wikimedia Commons asks to wait.";
    case "offline": return "The clip was not fetched: the device is offline.";
    case "space": return "The clip was not kept: there is no room left on the device.";
    case "slow": return "The clip takes longer than a call may.";
    default: return reason satisfies never;
  }
}

/** Whether the app gave a free clip up: the person is asked. */
const isFinal = (reason: FreeMiss): boolean => reason === "not-found" || reason === "cannot-convert" || reason === "too-big";

/** What is said of a clip that is in place: its length, its name, its size, whose it is, and what is not as asked. */
function filledText({ entry, note, isFirstMinute }: Extract<MediaSetOutcome, { readonly state: "filled" }>): string {
  const name = (entry.source?.name ?? entry.name).slice(0, NAME_MAX);
  const notes = [
    ...(entry.credit === undefined ? [] : [`Credit: ${entry.credit}.`]),
    ...(isFirstMinute ? ["Only its first minute was kept: no part was asked for."] : []),
    ...(note === "shorter" ? ["The file is shorter than the part you asked for."] : []),
    ...(note === "whole" ? ["This browser could not cut it, so it plays whole."] : []),
  ];
  return [`Fetched from Wikimedia Commons: ${clockText(entry.seconds ?? 0)} of “${name}”, ${sizeText(entry.bytes)}.`, ...notes, CAN_UNDO].join(" ");
}

/**
 * The answer after a file was asked for.
 * @param outcome - what became of it
 * @param type - what kind of file
 * @param hadClip - the place has a clip, which stays until the new one is there
 */
export function askedText(outcome: Extract<MediaSetOutcome, { readonly ok: true }>, type: string, hadClip: boolean): string {
  if (outcome.state === "filled") return filledText(outcome);
  const stays = hadClip ? " The clip it has stays until then." : "";
  if (outcome.state === "asked") return `The person is now asked for this file. They see it in Quizmage as a file to add.${stays}`;
  const next = isFinal(outcome.reason) ? "The person is now asked for a file of their own." : "The question waits for it, and Quizmage tries again by itself while it is open: read the round again to see whether it is there.";
  return `${missText(outcome.reason, type)} ${next}${stays}`;
}

/**
 * Why nothing was done.
 * @param reason - what the app said
 * @param now - the clip's length and the room that is left
 */
export function refusedText(reason: Extract<MediaCutOutcome, { readonly ok: false }>["reason"], now: { readonly seconds: number | undefined; readonly roomBytes: number }): string {
  switch (reason) {
    case "gone": return `${NOTHING}the quiz or the question is no longer in the app (it was deleted meanwhile). Call list_quizzes.`;
    case "busy": return `${NOTHING}the app cannot take a change right now (a game is being played, or another change is still running). Try again in a moment, or ask the person.`;
    case "space": return noRoom(now.roomBytes);
    case "cannot-cut": return `${NOTHING}this browser cannot cut clips, so the clip stays whole. The person can cut it on a computer, in the question's editor.`;
    case "too-short": return notInside(now.seconds);
    case "too-big": return `${NOTHING}the clip is over the limit even when cut. Keep a shorter part.`;
    case "changed": return `${NOTHING}the question has another clip by now. Read the round again.`;
    case "failed": return `${NOTHING}the clip could not be cut on this device. The person can cut it in the question's editor.`;
    default: return reason satisfies never;
  }
}

/**
 * The answer after a cut.
 * @param outcome - what became of it
 * @param before - the clip's length before, when it is known
 */
export function cutText(outcome: Extract<MediaCutOutcome, { readonly ok: true }>, before: number | undefined): string {
  if (outcome.state === "late") return "Still cutting: it takes longer than a call may. It will be in place when it is done; read the round again.";
  return `The clip is now ${clockText(outcome.entry.seconds ?? 0)} long${before === undefined ? "" : ` (it was ${clockText(before)})`}. ${CAN_UNDO}`;
}
