// A solo game's saved part read back (SOLO-SPEC S11) for save.ts `restore`: the answers, marks, final answers, rounds
// kept by hand and rounds closed, fitted to the quiz as it is now — it may have been edited since — and the rules the
// game keeps while it is played made true again for a save that missed them (an older build's, a quiz edited between
// sessions; second code review, 2026-12-08). Read with a hand check: the stored value may be anything.
import { type Given, isAnswerable, ownValue } from "@simeonts/quizzard-quiz-core/play";
import { roundIds, roundScore } from "./scores.ts";
import { type SoloQuiz, cleanGiven, isScoredFromMarks, withSolo } from "./solo.ts";
import { scoreIndex, withLocks, withSoloPoints } from "./solo-step.ts";
import type { GameState } from "./state.ts";

/**
 * Whether a saved value is a record (not `null`, not a list).
 * @param value - anything
 */
export function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Entries of a saved record whose key and value pass `keep`; nothing when it is no record. */
function entriesOf<T>(value: unknown, keep: (key: string, entry: unknown) => T | null | undefined): Readonly<Record<string, T>> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).flatMap(([key, entry]) => {
    const kept = keep(key, entry);
    return kept === null || kept === undefined ? [] : [[key, kept] as const];
  }));
}

/** The strings of a saved list that `keep` takes, once each; none when it is no list. */
function idsOf(value: unknown, keep: (id: string) => boolean): readonly string[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string" && keep(id)))] : [];
}

/** What a save says the person did, read before the game puts it to use. */
interface Read {
  readonly answers: Readonly<Record<string, Given>>;
  readonly marks: Readonly<Record<string, boolean>>;
  readonly locked: readonly string[];
}

/**
 * The rounds whose points can only have been typed: scored from marks as the quiz is now, with points, and with no
 * answer, mark or final answer to give them — a save that missed its `byHand` (an older build), or a round whose
 * question not answered on the slide was edited away since. Their points stay as they are.
 */
function typedRounds(game: GameState, quiz: SoloQuiz, read: Read): readonly string[] {
  const team = game.teams[0]?.id ?? "";
  const isUntouched = (id: string): boolean => ownValue(read.answers, id) === undefined && ownValue(read.marks, id) === undefined && !read.locked.includes(id);
  return roundIds(game).filter((roundId) => {
    const round = quiz.rounds.get(roundId);
    return round !== undefined && isScoredFromMarks(game, roundId, quiz) && roundScore(game, roundId, team) > 0 && round.questions.every((question) => isUntouched(question.id));
  });
}

/**
 * The game without the points of the rounds scored from marks that it has not reached: their score screen comes later,
 * a question of theirs was not final yet and they have points — a save of a build that wrote the points at each tap. A
 * round reached and then gone back to has every question final and keeps its points; so does a 0 from before the game
 * was solo (more than 0 would be kept by hand).
 */
function withoutEarlyPoints(game: GameState, quiz: SoloQuiz, locked: readonly string[]): GameState {
  const early = roundIds(game).filter((roundId) => {
    const round = quiz.rounds.get(roundId);
    return round !== undefined && isScoredFromMarks(game, roundId, quiz) && scoreIndex(game, roundId) > game.index && roundScore(game, roundId, game.teams[0]?.id ?? "") > 0 && round.questions.some((question) => !locked.includes(question.id));
  });
  return early.length === 0 ? game : { ...game, scores: Object.fromEntries(Object.entries(game.scores).filter(([roundId]) => !early.includes(roundId))) };
}

/**
 * A solo game's saved part put into a restored game: only with one team, only of answerable questions and of the
 * rounds it plays, each answer of its question's shape (a quiz edited since may have changed it); a save without a list
 * has none. Then what the game keeps while it is played: points that can only have been typed are kept by hand; every
 * question before the saved screen is final, and one whose time had run out (also in a save with no `solo` at all);
 * points written before their round's score screen are dropped; the points of the rounds reached are written.
 * @param value - the saved `solo`; anything
 * @param game - the restored game, without `solo`
 * @param quiz - the quiz as the solo moves read it; left out = nothing is read
 */
export function readSolo(value: unknown, game: GameState, quiz: SoloQuiz | undefined): GameState {
  if (quiz === undefined || game.teams.length !== 1) return game;
  const saved = isRecord(value) ? value : {};
  const played = new Set(roundIds(game));
  const questionOf = (id: string) => {
    const placed = quiz.questions.get(id);
    return placed && played.has(placed.round.id) && isAnswerable(placed.question) ? placed.question : undefined;
  };
  const read: Read = {
    answers: entriesOf(saved["answers"], (id, given) => {
      const question = questionOf(id);
      return question && cleanGiven(question, given);
    }),
    marks: entriesOf(saved["marks"], (id, mark) => (typeof mark === "boolean" && questionOf(id) ? mark : null)),
    locked: idsOf(saved["locked"], (id) => questionOf(id) !== undefined),
  };
  const byHand = idsOf(saved["byHand"], (id) => played.has(id));
  const typed = typedRounds(withSolo(game, { ...read, byHand }), quiz, read);
  const solo = withSolo(game, { ...read, byHand: [...byHand, ...typed], closed: idsOf(saved["closed"], (id) => played.has(id)) });
  return withSoloPoints(withLocks(withoutEarlyPoints(solo, quiz, read.locked), 0, quiz), quiz);
}
