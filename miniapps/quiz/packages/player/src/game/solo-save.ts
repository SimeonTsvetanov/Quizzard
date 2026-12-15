// A solo game's saved part read back (SOLO-SPEC S11, §8 P8) for save.ts `restore`: the answers, marks, final answers,
// rounds kept by hand and rounds closed, fitted to the quiz as it is now — it may have been edited since — and the rules
// the game keeps while it is played made true again for a save that missed them (an older build's, a quiz edited
// between sessions; second code review, 2026-12-08). The save names the screen it was on (`at`), so a restore finds it
// again and trusts the position only then (third review). Read with a hand check: the stored value may be anything.
import { type Given, type Question, isAnswerable, ownValue } from "@simeonts/quizzard-quiz-core/play";
import { screenKinds } from "./kinds.ts";
import { roundIds, roundScore } from "./scores.ts";
import { type SoloQuiz, answersOf, cleanGiven, isScoredFromMarks, withSolo } from "./solo.ts";
import { scoreIndex, withClosedRounds, withLocks, withSoloPoints } from "./solo-step.ts";
import { type GameScreen, type GameState, type Solo, isSolo } from "./state.ts";

/** A screen as a solo save names it: its kind and the round or question it shows. */
export type ScreenAt = Pick<GameScreen, "screen" | "roundId" | "questionId" | "shootout">;

/** A solo game's saved part: what the person did, and the screen the game was on. */
export interface SavedSolo extends Solo {
  readonly at?: ScreenAt;
}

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

/**
 * The saved part of a game's solo play: for a game of one team, its answers and marks with the screen on show (`at`) —
 * also with nothing answered yet, so a restore can trust the position; for a game of teams, `solo` as it is (none).
 * @param state - the game
 */
export function savedSolo(state: GameState): { readonly solo?: SavedSolo } {
  const screen = state.screens[state.index];
  if (!isSolo(state) || screen === undefined) return state.solo === undefined ? {} : { solo: state.solo };
  const { screen: kind, roundId, questionId, shootout } = screen;
  const at: ScreenAt = { screen: kind, ...(roundId === undefined ? {} : { roundId }), ...(questionId === undefined ? {} : { questionId }), ...(shootout ? { shootout } : {}) };
  return { solo: { answers: {}, marks: {}, ...state.solo, at } };
}

/** Whether a screen is the one a save names (`at`, anything). */
function isAt(screen: GameScreen | undefined, at: unknown): boolean {
  return screen !== undefined && isRecord(at) && at["screen"] === screen.screen && at["roundId"] === screen.roundId && at["questionId"] === screen.questionId && (at["shootout"] === true) === (screen.shootout === true);
}

/**
 * The screen a solo save was on, found again by what it shows (`solo.at`): a quiz edited since moves it to another
 * number. The nearest to the saved number when more than one shows the same.
 * @param solo - the saved `solo`; anything
 * @param screens - the restored game's screens
 * @param near - the saved number
 * @returns its index; `undefined` for a save without `at` or a screen the quiz no longer has
 */
export function savedScreen(solo: unknown, screens: readonly GameScreen[], near: number): number | undefined {
  const at = isRecord(solo) ? solo["at"] : undefined;
  let found: number | undefined;
  screens.forEach((screen, index) => {
    if (isAt(screen, at) && (found === undefined || Math.abs(index - near) < Math.abs(found - near))) found = index;
  });
  return found;
}

/** A list's saved marks (§8 P4): one per answer asked for, each `true`, `false` or `null`; extra ones dropped, none = nothing. */
function readItemMarks(value: unknown, asks: number): readonly (boolean | null)[] | null {
  const list: readonly unknown[] = Array.isArray(value) ? value : [];
  if (!list.every((mark): mark is boolean | null => mark === null || typeof mark === "boolean")) return null;
  const marks = Array.from({ length: asks }, (_, index) => list[index] ?? null);
  return marks.some((mark) => mark !== null) ? marks : null;
}

/** What a save says the person did, read before the game puts it to use. */
interface Read {
  readonly answers: Readonly<Record<string, Given>>;
  readonly marks: Readonly<Record<string, boolean>>;
  readonly itemMarks: Readonly<Record<string, readonly (boolean | null)[]>>;
  readonly locked: readonly string[];
}

/**
 * The rounds whose points can only have been typed: scored from marks as the quiz is now, with points, and with no
 * answer, mark or final answer to give them — a save that missed its `byHand` (an older build), or a round whose
 * question not answered on the slide was edited away since. Their points stay as they are.
 */
function typedRounds(game: GameState, quiz: SoloQuiz, read: Read): readonly string[] {
  const team = game.teams[0]?.id ?? "";
  const isUntouched = (id: string): boolean => ownValue(read.answers, id) === undefined && ownValue(read.marks, id) === undefined && ownValue(read.itemMarks, id) === undefined && !read.locked.includes(id);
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
 * The rounds a solo save played on paper (§8 P8): the screen that asks all their questions at once (a Golden
 * pyramid's) is behind the game, or on show with its time run out, yet none of them is final and the round is not
 * closed. Leaving that screen makes them final (solo-step.ts `withLocks`), so only a save of 0.65.0 or older, which
 * kept such a round by hand, looks like this: it stays by hand, and its points with it.
 */
function playedOnPaper(game: GameState, quiz: SoloQuiz, locked: readonly string[], closed: readonly string[]): readonly string[] {
  const isUp = game.timer.status === "done" || game.timer.status === "cue";
  return game.screens.flatMap((screen, index) => {
    const round = screen.roundId === undefined ? undefined : quiz.rounds.get(screen.roundId);
    if (!round || screen.shootout === true || screenKinds.get(screen.screen)?.asksRound !== true || !isScoredFromMarks(game, round.id, quiz)) return [];
    const isPast = index < game.index || (index === game.index && isUp);
    const isOpen = !closed.includes(round.id) && round.questions.every((question) => !locked.includes(question.id));
    return isPast && isOpen ? [round.id] : [];
  });
}

/**
 * A solo game's saved part put into a restored game: only with one team, only of answerable questions and of the
 * rounds it plays, each answer of its question's shape (a quiz edited since may have changed it); a save without a list
 * has none. Then what the game keeps while it is played: points that can only have been typed are kept by hand, and so
 * is a Golden pyramid an older build played on paper (§8 P8); a closed round keeps its points, its questions final; one
 * whose time had run out is final (also in a save with no `solo` at all). When the screen on show is the one the save
 * names, the position is trusted too: every question before it is final, points written before their round's score screen are dropped, the points of the rounds reached
 * are written. Without that (an older save, its screen edited away) nothing is made final, closed or scored from the
 * number alone: a person who edits the quiz sees every answer, so nothing is left to hide — only to keep.
 * @param value - the saved `solo`; anything
 * @param game - the restored game, without `solo`
 * @param quiz - the quiz as the solo moves read it; left out = nothing is read
 */
export function readSolo(value: unknown, game: GameState, quiz: SoloQuiz | undefined): GameState {
  if (quiz === undefined || game.teams.length !== 1) return game;
  const saved = isRecord(value) ? value : {};
  const played = new Set(roundIds(game));
  // A question answered on the slide, with how many answers it takes there (one, or a list's).
  const placedOf = (id: string) => {
    const placed = quiz.questions.get(id);
    const asks = placed && played.has(placed.round.id) ? answersOf(placed, quiz) : 0;
    return placed && asks > 0 ? { question: placed.question, asks } : undefined;
  };
  const alone = (id: string): Question | undefined => {
    const question = placedOf(id)?.question;
    return question && isAnswerable(question) ? question : undefined;
  };
  const read: Read = {
    answers: entriesOf(saved["answers"], (id, given) => {
      const placed = placedOf(id);
      return placed && cleanGiven(placed.question, given, placed.asks);
    }),
    marks: entriesOf(saved["marks"], (id, mark) => (typeof mark === "boolean" && alone(id) ? mark : null)),
    itemMarks: entriesOf(saved["itemMarks"], (id, marks) => {
      const placed = placedOf(id);
      return placed && !isAnswerable(placed.question) ? readItemMarks(marks, placed.asks) : null;
    }),
    locked: idsOf(saved["locked"], (id) => placedOf(id) !== undefined),
  };
  const closed = idsOf(saved["closed"], (id) => played.has(id));
  const kept = idsOf(saved["byHand"], (id) => played.has(id));
  const typed = typedRounds(withSolo(game, { ...read, byHand: kept }), quiz, read);
  const byHand = [...kept, ...typed];
  const paper = playedOnPaper(withSolo(game, { ...read, byHand }), quiz, read.locked, closed);
  const solo = withSolo(game, { ...read, byHand: [...byHand, ...paper], closed });
  if (!isAt(game.screens[game.index], saved["at"])) return withClosedRounds(withLocks(solo, game.index, quiz), quiz);
  return withSoloPoints(withLocks(withoutEarlyPoints(solo, quiz, read.locked), 0, quiz), quiz);
}
