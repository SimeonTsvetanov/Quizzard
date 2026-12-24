/**
 * The files a quiz still waits for (agents media SPEC §4): asking for one, giving one up, filling its place and listing
 * them — pure edits with the rules of ops.ts (a new quiz out, the same quiz object when nothing could be done). A door
 * of its own (`@simeonts/quizzard-quiz-core/wanted`), so the creator's first open never loads it.
 */
import * as limits from "./limits.ts";
import type { Question, Quiz, Round, WaitedFile, WantedFile } from "./model.ts";
import { type Env, defaultEnv, findQuestion, without } from "./ops.ts";
import { changeQuestion, setQuestionKind } from "./question-ops.ts";
import { type Registries, defaultRegistries, shapeOf } from "./registries.ts";
import { isApart } from "./rounds/apart.ts";

export type { FreeClip, MediaSource, WaitedFile, WantedFile } from "./model.ts";
export * from "./wanted-match.ts";

/**
 * Why a wanted file's free clip cannot be had: there is none, a quiz cannot carry it, it is too big, it ends before the
 * part that was asked for starts (`too-short`), or a part was asked for and this browser cannot cut (`cannot-cut`).
 */
export type FreeState = "not-found" | "cannot-convert" | "too-big" | "too-short" | "cannot-cut";

/** Every {@link FreeState} this version writes. */
const FREE_STATES: readonly string[] = ["not-found", "cannot-convert", "too-big", "too-short", "cannot-cut"] satisfies readonly FreeState[];

/**
 * Whether a reason is one that ends the search for a free clip: only these are written on the wanted file.
 * @param reason - any reason a clip is not in
 */
export function isFreeState(reason: string): reason is FreeState {
  return FREE_STATES.includes(reason);
}

/** Where a wanted file goes: the question's own file, or the one shown with its answer. */
export type WantedPlace = "question" | "answer";

/** One file the quiz waits for, and the question it is for. */
export interface WantedSlot {
  readonly roundId: string;
  /** The round's index in the quiz. */
  readonly roundIndex: number;
  readonly questionId: string;
  /** The question's index in its round. */
  readonly index: number;
  readonly place: WantedPlace;
  readonly wanted: WaitedFile;
}

/** The fields of a question each place uses. */
const FIELDS = {
  question: { wanted: "wanted", media: "media" },
  answer: { wanted: "answerWanted", media: "answerMedia" },
} as const;

const PLACES: readonly WantedPlace[] = ["question", "answer"];

/** Seconds typed as decimals do not subtract exactly (2.3 − 1.8 is a hair under 0.5). */
const ROUNDING = 1e-9;

/**
 * Whether a part to keep can be cut: it does not start before the file and is not shorter than the shortest cut.
 * @param from - where it starts, in seconds; the file's start when left out
 * @param to - where it ends, in seconds; the file's end when left out
 */
export function isCutRange(from = 0, to?: number): boolean {
  if (!Number.isFinite(from) || from < 0) return false;
  return to === undefined || (Number.isFinite(to) && to - from >= limits.CUT_MIN_SECONDS - ROUNDING);
}

/** Whether a wanted file is of a type this version knows. One of a newer Quizmage's types is kept in the quiz and waited for nowhere. */
function isKnown(wanted: WantedFile | undefined): wanted is WaitedFile {
  return wanted?.type === "audio" || wanted?.type === "video";
}

/** Whether two values of a quiz hold the same, whatever the order of their fields. */
function isSame(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const [one, other] = [a as Readonly<Record<string, unknown>>, b as Readonly<Record<string, unknown>>];
  const keys = Object.keys(one).filter((key) => one[key] !== undefined);
  return keys.length === Object.keys(other).filter((key) => other[key] !== undefined).length && keys.every((key) => isSame(one[key], other[key]));
}

/** Whether two wanted files ask for the same: what became of the free one ({@link setFreeState}) asks for nothing else. */
function asksSame(a: WantedFile, b: WantedFile): boolean {
  return isSame(without(a, "freeState"), without(b, "freeState"));
}

/** What nobody sees and a line of words must not carry: format characters (a turn of the writing direction, a zero-width space)… */
const UNSEEN = /\p{Cf}+/gu;
/** …and what breaks the line: control characters, and the line and paragraph separators. */
const BREAKS = /[\p{Cc}\u2028\u2029]+/gu;

/**
 * The words a file is asked for with, as one plain line: without control and format characters — a line break, a turn of
 * the writing direction and an invisible character can make a stranger's words pass for the app's own — and cut to the
 * limit. An assistant or anybody's quiz file wrote them: every place that shows them shows this.
 * @param text - the words as they were written
 * @param max - the most characters that are kept
 */
export function wantedWords(text: string, max: number = limits.WANTED_TEXT_MAX): string {
  return limits.cutAtWord(text.replace(UNSEEN, "").replace(BREAKS, " ").replace(/\s+/gu, " ").trim(), max);
}

/** The wanted file with its texts as plain lines cut to their limits; `undefined` when it asks for nothing, its part cannot be cut or its type is not known. */
function cleanWanted(wanted: WantedFile): WaitedFile | undefined {
  const what = wantedWords(wanted.what);
  if (what === "" || !isKnown(wanted) || !isCutRange(wanted.from, wanted.to)) return undefined;
  const name = limits.cut(wantedWords(wanted.name ?? "", Infinity), limits.WANTED_NAME_MAX).trim();
  const rest = without(wanted, "name");
  return name === "" ? { ...rest, what } : { ...rest, what, name };
}

/** Whether the creator shows a question's file in this round: a standard round or the Safe, the rule pictures have. */
function showsFiles(round: Round, registries: Registries): boolean {
  const shape = shapeOf(round, registries);
  return !isApart(round, registries.rounds) && (shape === undefined || shape.answerType === "digit");
}

/**
 * The file a question waits for at a place. One for the question's own file counts only while the question's kind plays
 * that type: an older Quizmage changes the kind and keeps the field, and then nothing waits any more.
 */
function wantedAt(question: Question, place: WantedPlace, registries: Registries): WaitedFile | undefined {
  const wanted = question[FIELDS[place].wanted];
  if (!isKnown(wanted)) return undefined;
  return place === "answer" || wanted.type === registries.kinds.get(question.kind)?.mediaType ? wanted : undefined;
}

/** The quiz with the question's kind changed to one that plays the type; `undefined` when this version knows no such kind, or not the question's own. */
function withKindFor(quiz: Quiz, question: Question, type: WaitedFile["type"], env: Env): Quiz | undefined {
  const own = env.registries.kinds.get(question.kind);
  if (!own) return undefined;
  if (own.mediaType === type) return quiz;
  const kind = env.registries.kinds.list().find((entry) => entry.mediaType === type);
  return kind && setQuestionKind(quiz, question.id, kind.id, env);
}

/**
 * Asks for a file: the question waits for it until it is filled or cleared. For the question's own file its kind becomes
 * Audio or Video as when the kind is picked (`setQuestionKind`); a clip it already has stays until the new one is there.
 * The same quiz when the description is empty, the part to keep is shorter than `CUT_MIN_SECONDS`, the round shows no
 * files, the question's kind is unknown or the quiz already waits for `WANTED_PER_QUIZ_MAX` files.
 * @param quiz - the quiz
 * @param questionId - the question
 * @param place - its own file, or the one shown with its answer
 * @param wanted - the file; replaces the one asked for before
 * @param env - gives the registries
 */
export function setWanted(quiz: Quiz, questionId: string, place: WantedPlace, wanted: WantedFile, env: Env = defaultEnv): Quiz {
  const found = findQuestion(quiz, questionId);
  const clean = cleanWanted(wanted);
  if (!found || !clean || !showsFiles(found.round, env.registries)) return quiz;
  const isNew = wantedAt(found.question, place, env.registries) === undefined;
  if (isNew && wantedFiles(quiz, env.registries).length >= limits.WANTED_PER_QUIZ_MAX) return quiz;
  const base = place === "question" ? withKindFor(quiz, found.question, clean.type, env) : quiz;
  return base ? changeQuestion(base, questionId, (question) => ({ ...question, [FIELDS[place].wanted]: clean })) : quiz;
}

/**
 * Stops waiting for a file. The question's kind stays, so the person can still add one.
 * @param quiz - the quiz
 * @param questionId - the question
 * @param place - its own file, or the one shown with its answer
 */
export function clearWanted(quiz: Quiz, questionId: string, place: WantedPlace): Quiz {
  const field = FIELDS[place].wanted;
  return changeQuestion(quiz, questionId, (question) => (question[field] ? without(question, field) : question));
}

/**
 * Points a question at the file it waited for and stops waiting, in one change. The same quiz when it waits for none
 * there — the person may have filled, cleared or changed the question while the clip was on its way — or, with `only`,
 * when it waits for another file by now: a clip cut for one request never answers the next.
 * @param quiz - the quiz
 * @param questionId - the question
 * @param place - its own file, or the one shown with its answer
 * @param mediaId - the stored file's id
 * @param registries - which question kinds play which type
 * @param only - the wanted file the clip was made for, as it was read then; left out = whatever is waited for there
 */
export function fillWanted(quiz: Quiz, questionId: string, place: WantedPlace, mediaId: string, registries: Registries = defaultRegistries, only?: WantedFile): Quiz {
  const { wanted, media } = FIELDS[place];
  return changeQuestion(quiz, questionId, (question) => {
    const now = wantedAt(question, place, registries);
    return now && (only === undefined || asksSame(now, only)) ? { ...without(question, wanted), [media]: { id: mediaId } } : question;
  });
}

/**
 * Notes why the free clip of a wanted file cannot be had: from now on it waits for the person's own file. The same quiz
 * when the place no longer waits for exactly that file, or names no free clip.
 * @param quiz - the quiz
 * @param slot - the question, the place and the wanted file whose free clip was tried, as it was read then
 * @param freeState - why it is the person's turn
 * @param registries - which question kinds play which type
 */
export function setFreeState(quiz: Quiz, slot: Pick<WantedSlot, "questionId" | "place" | "wanted">, freeState: FreeState, registries: Registries = defaultRegistries): Quiz {
  const { questionId, place, wanted } = slot;
  return changeQuestion(quiz, questionId, (question) => {
    const now = wantedAt(question, place, registries);
    return now?.free && isSame(now, wanted) ? { ...question, [FIELDS[place].wanted]: { ...now, freeState } } : question;
  });
}

/**
 * The files the quiz waits for, in play order — a question's own before the one shown with its answer.
 * @param quiz - the quiz
 * @param registries - which question kinds play which type
 */
export function wantedFiles(quiz: Quiz, registries: Registries = defaultRegistries): readonly WantedSlot[] {
  return quiz.rounds.flatMap((round, roundIndex) =>
    round.questions.flatMap((question, index) =>
      PLACES.flatMap((place) => {
        const wanted = wantedAt(question, place, registries);
        return wanted ? [{ roundId: round.id, roundIndex, questionId: question.id, index, place, wanted }] : [];
      }),
    ),
  );
}

/** The question without what it waits for; the same object when it waits for nothing. */
function bareQuestion(question: Question): Question {
  if (!question.wanted && !question.answerWanted) return question;
  return without(without(question, "wanted"), "answerWanted");
}

/**
 * The quiz without any wanted file: for the exported page and for whatever a game hands on. The saved quiz file keeps
 * them. The same quiz when it waits for nothing.
 * @param quiz - the quiz
 */
export function withoutWanted(quiz: Quiz): Quiz {
  if (!quiz.rounds.some((round) => round.questions.some((question) => bareQuestion(question) !== question))) return quiz;
  return { ...quiz, rounds: quiz.rounds.map((round) => ({ ...round, questions: round.questions.map(bareQuestion) })) };
}
