// What `set_media` answers (docs/agents/media/SPEC.md §5a): each outcome of the app as a sentence an assistant can act on
// (SPEC R4) — what is in place, whose turn it is, and why something is not done.
import { QUIZ_MEDIA_MAX_BYTES, clockText } from "@simeonts/quizzard-quiz-core";
import { isFreeState } from "@simeonts/quizzard-quiz-core/wanted";
import type { FreeMiss, MediaCutOutcome, MediaSetOutcome, TakenBack } from "./media-types.ts";

const KB = 1024;
const MB = 1024 * 1024;

/** Longest name of a file a sentence shows, in characters: a stranger wrote it. */
const NAME_MAX = 80;

/** A change of a clip can be taken back in the app: with Undo in the note that says it, and later in the assistant's list (agent/undos.ts). */
const CAN_UNDO = "The person can undo this in Quizmage for 7 days: with Restore in the assistant's list of what was done.";
/** …unless the file that was there cannot be read any more: then the app offers neither, and the answer promises nothing. */
const CANNOT_UNDO = "This cannot be undone: Quizmage could not read the file that was there before. Tell the person: they can add it again.";

/**
 * Whether the person can take a change back, as the end of an answer.
 * @param outcome - what the app said of the change
 */
export const undoText = ({ isFinal }: TakenBack): string => (isFinal === true ? CANNOT_UNDO : CAN_UNDO);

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
  return `${NOTHING}${roomLeft(roomBytes)}`;
}

/** The same without saying that nothing was changed: what the quiz has left, and what makes room. */
function roomLeft(roomBytes: number): string {
  return `there is no room for the clip. The quiz has ${sizeText(roomBytes)} left of its ${String(QUIZ_MEDIA_MAX_BYTES / MB)} MB of media. Take a clip off first, or cut one.`;
}

/**
 * The part to keep is not in the clip.
 * @param seconds - the clip's length; not known when left out
 */
export function notInside(seconds: number | undefined): string {
  const length = seconds === undefined ? "" : `the clip is ${secondsText(seconds)} long, and `;
  return `${NOTHING}${length}the part to keep must lie inside it and be at least 0.5 s long. For more of the original file the person must add it again: call with \`want\` and the \`from\` and \`to\` you need.`;
}

/** What is known beside the reason a free clip is not there. */
interface MissFacts {
  readonly type: string;
  /** The free clip's length, when the app read it. */
  readonly seconds: number | undefined;
  /** What is left of the quiz's media. */
  readonly roomBytes: number;
}

/** Why the free clip is not there, in words that begin a sentence. */
function missText(reason: FreeMiss, { type, seconds, roomBytes }: MissFacts): string {
  switch (reason) {
    case "not-found": return `Wikimedia Commons has no such free ${type} (find_free_media gives real file titles).`;
    case "cannot-convert": return type === "video" ? "A free video cannot be used on this device." : "This free clip cannot be used on this device.";
    case "too-big": return "The free clip is too big.";
    case "too-short": return `The free clip ${seconds === undefined ? "ends" : `is ${secondsText(seconds)} long: it ends`} before the part you asked for starts. Ask again with a \`from\` and \`to\` inside it.`;
    case "cannot-cut": return "The free clip was not taken: a part of it was asked for, and this browser cannot cut clips. The person can add the file on a computer, or add a file that is cut already.";
    case "busy": return "Wikimedia Commons asks to wait.";
    case "offline": return "The clip was not fetched: the device is offline.";
    case "space": return "The clip was not kept: there is no room left on the device.";
    case "quiz-full": return `The clip was not kept: ${roomLeft(roomBytes)}`;
    case "slow": return "The clip takes longer than a call may.";
    case "failed": return "The clip was not fetched: something went wrong on the device.";
    case "stopped": return "The clip was not fetched: the fetch was stopped.";
    case "changed": return "The clip was not put in: the person changed this place meanwhile. Read the round again.";
    case "tap": return "The clip was not fetched: Quizmage downloads nothing more for this quiz until the person says so (it came from a file, the device saves data, or this visit has fetched its share of clips).";
    default: return reason satisfies never;
  }
}

/** What happens next, after a clip that is not there. */
function nextText(reason: FreeMiss): string {
  if (isFreeState(reason)) return "The person is now asked for a file of their own.";
  if (reason === "changed") return "";
  if (reason === "tap") return "The question waits for it: the person sees a button for it on the quiz's screen in Quizmage. Ask them to press it.";
  // Nothing is fetched by itself after these: the quiz's next opening tries again, and the person sees the file as one to add.
  if (reason === "failed" || reason === "stopped") return "The question waits for it: the person sees it in Quizmage as a file to add, and Quizmage tries the free clip again when the quiz is opened next.";
  return "The question waits for it, and Quizmage tries again by itself while it is open: read the round again to see whether it is there.";
}

/** What is said of a clip that is in place: its length, its name, its size, whose it is, and what is not as asked. */
function filledText({ entry, note, isFirstMinute, ...taken }: Extract<MediaSetOutcome, { readonly state: "filled" }>): string {
  const name = (entry.source?.name ?? entry.name).slice(0, NAME_MAX);
  const notes = [
    ...(entry.credit === undefined ? [] : [`Credit: ${entry.credit}.`]),
    ...(isFirstMinute ? ["Only its first minute was kept: no part was asked for."] : []),
    ...(note === "shorter" ? ["The file is shorter than the part you asked for."] : []),
  ];
  return [`Fetched from Wikimedia Commons: ${clockText(entry.seconds ?? 0)} of “${name}”, ${sizeText(entry.bytes)}.`, ...notes, undoText(taken)].join(" ");
}

/** What a question showed, in a sentence. */
const LOST = { image: "picture", video: "video", audio: "sound" } as const;

/**
 * The answer after a file was asked for.
 * @param outcome - what became of it
 * @param now - what kind of file, whether the place has a clip (it stays until the new one is there) and the room left in the quiz
 */
export function askedText(outcome: Extract<MediaSetOutcome, { readonly ok: true }>, { type, hadClip, roomBytes }: { readonly type: string; readonly hadClip: boolean; readonly roomBytes: number }): string {
  if (outcome.state === "filled") return filledText(outcome);
  const stays = hadClip ? " The clip it has stays until then." : "";
  // Asking took what the question showed off it: said, for nobody asked for that.
  const lost = outcome.lost === undefined ? "" : ` The ${LOST[outcome.lost]} the question had was taken off it. ${undoText(outcome)}`;
  if (outcome.state === "asked") return `The person is now asked for this file. They see it in Quizmage as a file to add.${stays}${lost}`;
  const { reason, seconds } = outcome;
  return [missText(reason, { type, seconds, roomBytes }), nextText(reason)].filter((part) => part !== "").join(" ") + (reason === "changed" ? "" : stays) + lost;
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
    case "cutting": return `${NOTHING}Quizmage is still cutting a clip for an assistant, one at a time. Read the round again in a moment, then ask once more.`;
    case "nothing-to-cut": return `${NOTHING}there is nothing to cut: the part to keep is the whole clip.`;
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
  return `The clip is now ${clockText(outcome.entry.seconds ?? 0)} long${before === undefined ? "" : ` (it was ${clockText(before)})`}. ${undoText(outcome)}`;
}

/**
 * What a cut that went on after its call was answered came to, for the next call about that quiz.
 * @param reason - why it is not in place
 */
export function lateCutText(reason: Extract<MediaCutOutcome, { readonly ok: false }>["reason"]): string {
  const whys: Partial<Record<typeof reason, string>> = { changed: "the question had another clip by the time it was done", busy: "it was stopped", gone: "the question is no longer there" };
  const why = whys[reason] ?? "the clip could not be cut on this device";
  return `Note: the cut that was still running when an earlier call was answered did not end in place: ${why}. The clip is as it was. Read the round again.`;
}
