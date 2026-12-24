// What an answer says of a quiz's files and of the ones it waits for (docs/agents/media/SPEC.md §5c): what each is, how
// long and how large, and how a wanted one stands. Never a file's bytes or its `data:` still.
import { type MediaEntry, QUIZ_MEDIA_MAX_BYTES, type Quiz, type Registries, usedMediaBytes } from "@simeonts/quizzard-quiz-core";
import { type FreeClip, type WaitedFile, type WantedPlace, wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import type { Json, JsonObject, StoredQuiz } from "./types.ts";

/** A file as an answer names it: what it is and what it is called — never its bytes or its still. */
function fileOut(id: string | undefined, media: readonly MediaEntry[]): Json | undefined {
  if (id === undefined) return undefined;
  const entry = media.find((candidate) => candidate.id === id);
  if (!entry) return { missing: true };
  return {
    type: entry.type,
    name: entry.name,
    bytes: entry.bytes,
    ...(entry.seconds === undefined ? {} : { seconds: entry.seconds }),
    ...(entry.credit === undefined ? {} : { credit: entry.credit }),
    ...(entry.source === undefined ? {} : { source: { ...entry.source } }),
  };
}

/** How a wanted file stands, by why its free clip cannot be had. */
const FREE_STATES: Readonly<Record<string, string>> = {
  "not-found": "not found for free", "cannot-convert": "cannot convert on this device", "too-big": "too big",
  "too-short": "the free clip ends before the part that was asked for", "cannot-cut": "this browser cannot cut the free clip",
};

/** How a free clip stands that is not being fetched right now, by why (`StoredQuiz.clipWaits`). */
const WAITS: Readonly<Record<string, string>> = {
  busy: "waiting to try again: Wikimedia asks to wait",
  offline: "waiting to try again: the device is offline",
  space: "waiting to try again: no room on the device",
  "quiz-full": "waiting to try again: no room in the quiz",
  failed: "waiting to try again: something went wrong on the device",
  tap: "waiting for the person to allow the download in Quizmage",
  idle: "not fetched yet: Quizmage tries when the quiz is opened",
};

/**
 * How a wanted file stands: its free clip is on its way or waits, or it is the person's to add.
 * @param wanted - the wanted file
 * @param wait - why its free clip is not being fetched right now, when the app said so
 */
export function stateOf({ free, freeState }: Pick<WaitedFile, "free" | "freeState">, wait?: string): string {
  if (freeState !== undefined) return FREE_STATES[freeState] ?? "waiting for the person";
  if (free === undefined) return "waiting for the person";
  return wait === undefined ? "fetching" : (WAITS[wait] ?? WAITS["idle"] ?? "fetching");
}

/**
 * Why the free clip of a place is not being fetched right now; `undefined` when it is, or the app did not say.
 * @param clipWaits - what the app said of the quiz's free clips
 * @param questionId - the question
 * @param place - its own file, or the one shown with its answer
 */
export const waitAt = (clipWaits: StoredQuiz["clipWaits"] | undefined, questionId: string, place: WantedPlace): string | undefined => clipWaits?.[`${questionId}:${place}`];

/** Whether a wanted file's free clip is still to be tried: the app fetches it, and the person is not asked yet. */
export const isFetching = ({ free, freeState }: Pick<WaitedFile, "free" | "freeState">): boolean => free !== undefined && freeState === undefined;

/** What names a free clip, as `free` takes it. */
const freeOut = (free: FreeClip): Json => ("file" in free ? free.file : { wiki: free.wiki, of: free.of, play: free.play });

/** What a question waits for at a place. */
function wantedOut(wanted: WaitedFile, wait: string | undefined): Json {
  const { type, what, name, from, to, free } = wanted;
  return {
    type,
    what,
    ...(name === undefined ? {} : { name }),
    ...(from === undefined ? {} : { from }),
    ...(to === undefined ? {} : { to }),
    ...(free === undefined ? {} : { free: freeOut(free) }),
    state: stateOf(wanted, wait),
  };
}

/** What stands at one place of a question: its file and what it waits for, each only when there is one. */
export interface PlaceOut extends JsonObject {
  readonly file?: Json;
  readonly wanted?: Json;
}

/**
 * A question's file and what it waits for, at one of its places.
 * @param stored - the quiz and its files
 * @param questionId - the question
 * @param place - its own file, or the one shown with its answer
 * @param registries - the kinds this version knows
 */
export function placeOut({ quiz, media, clipWaits }: Pick<StoredQuiz, "quiz" | "media" | "clipWaits">, questionId: string, place: WantedPlace, registries: Registries): PlaceOut {
  const question = quiz.rounds.flatMap((round) => round.questions).find((one) => one.id === questionId);
  const file = fileOut((place === "answer" ? question?.answerMedia : question?.media)?.id, media);
  const slot = wantedFiles(quiz, registries).find((one) => one.questionId === questionId && one.place === place);
  return { ...(file === undefined ? {} : { file }), ...(slot === undefined ? {} : { wanted: wantedOut(slot.wanted, waitAt(clipWaits, questionId, place)) }) };
}

/**
 * The quiz's files, counted: how many and how large — an outline never lists them. While it waits for files, also for how
 * many, and the room that is left for them.
 * @param stored - the quiz and its files
 * @param registries - the kinds this version knows
 */
export function mediaOut({ quiz, media }: Pick<StoredQuiz, "quiz" | "media">, registries: Registries): JsonObject {
  const wanted = wantedFiles(quiz, registries).length;
  return { files: media.length, bytes: media.reduce((sum, entry) => sum + entry.bytes, 0), ...(wanted === 0 ? {} : { wanted, roomBytes: roomBytes(quiz, media) }) };
}

/**
 * The bytes a quiz's files may still take.
 * @param quiz - the quiz
 * @param media - its files: only the ones it uses count
 */
export function roomBytes(quiz: Quiz, media: readonly MediaEntry[]): number {
  return Math.max(0, QUIZ_MEDIA_MAX_BYTES - usedMediaBytes(quiz, media));
}
