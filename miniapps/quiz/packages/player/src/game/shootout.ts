// The shootout's rules (TIEBREAK-PLAN §4): who is still in, who won a tiebreak question, who is out and
// who wins — all derived from the host's marks and the scores, never stored, so a score fixed in the
// middle, Back, a reload and Undo all agree. Pure and free of the reducer: the skip rules (kinds.ts)
// and the views ask here. scores.ts takes the order as a parameter and never imports this file.
import { NUMBER_DECIMALS, SHOOTOUT_SCREENS } from "@simeonts/quizzard-quiz-core/play";
import { type Standing, finalStandings, isFirstShared, leaders } from "./scores.ts";
import type { GameScreen, GameState, ShootMark } from "./state.ts";

/** One tiebreak question as the shootout counts it. */
export interface ShootRow {
  readonly questionId: string;
  /** The teams still in when the question was played, in entry order. */
  readonly inBefore: readonly string[];
  /** The teams that won the question (closest, or right); none while it does not count. */
  readonly scored: readonly string[];
  /** The teams it knocked out. */
  readonly out: readonly string[];
  /** Every team still in has a mark of the question's mode: only then does it decide anything. */
  readonly counted: boolean;
}

/** The shootout as things stand. */
export interface ShootOutcome {
  /** The teams level on first place after the rounds, in entry order; none when first place is not shared. */
  readonly contenders: readonly string[];
  /** The questions gone through, in play order, up to the one that decided it. */
  readonly rows: readonly ShootRow[];
  /** The teams still in (the winner alone once there is one). */
  readonly alive: readonly string[];
  /** The team that won a question alone; `null` while nobody has (and always while the shootout is skipped). */
  readonly winner: string | null;
  /** Every tiebreak question was gone through, the last one fully marked, and none decided it: the tie screen settles it. */
  readonly ranOut: boolean;
}

const SCALE = 10 ** NUMBER_DECIMALS;

/** Rounded to the decimals a number answer keeps, so 0.1 and 0.5 are both 0.2 from 0.3. */
function rounded(value: number): number {
  return Math.round(value * SCALE) / SCALE;
}

/**
 * The teams whose number is closest to the right one; teams equally close all win. `false` (no answer)
 * and anything that is not a number never wins.
 * @param target - the right number
 * @param guesses - each team's mark
 */
export function closest(target: number, guesses: Readonly<Record<string, ShootMark>>): ReadonlySet<string> {
  const offs = Object.entries(guesses).flatMap(([teamId, guess]) => (typeof guess === "number" && Number.isFinite(guess) ? [{ teamId, off: rounded(Math.abs(guess - target)) }] : []));
  const best = Math.min(...offs.map((entry) => entry.off));
  return new Set(offs.filter((entry) => entry.off === best).map((entry) => entry.teamId));
}

/**
 * Whether a mark fits the question's mode: a number or `false` (no answer) on a closest-number question,
 * `true` / `false` on any other.
 * @param screen - the question's answer screen
 * @param mark - the mark, if any
 */
export function fitsMode(screen: Pick<GameScreen, "target">, mark: unknown): mark is ShootMark {
  if (screen.target === undefined) return typeof mark === "boolean";
  return mark === false || (typeof mark === "number" && Number.isFinite(mark));
}

/**
 * The shootout's answer screens in play order: one per tiebreak question played.
 * @param state - the game
 */
export function shootoutAnswers(state: GameState): readonly GameScreen[] {
  return state.screens.filter((screen) => screen.shootout === true && screen.screen === SHOOTOUT_SCREENS.answer);
}

/** One question with the teams still in: counted only when each of them has a mark of its mode. */
function rowOf(screen: GameScreen, state: GameState, inBefore: readonly string[]): ShootRow {
  const questionId = screen.questionId ?? "";
  const given = state.shootout?.marks[questionId] ?? {};
  const marked = Object.fromEntries(inBefore.flatMap((teamId) => (fitsMode(screen, given[teamId]) ? [[teamId, given[teamId]] as const] : [])));
  if (Object.keys(marked).length !== inBefore.length) return { questionId, inBefore, scored: [], out: [], counted: false };
  const won = screen.target === undefined ? new Set(inBefore.filter((teamId) => marked[teamId] === true)) : closest(screen.target, marked);
  const scored = inBefore.filter((teamId) => won.has(teamId));
  // Nobody or everybody scoring changes nothing; one scorer wins; otherwise the teams that missed are out.
  const out = scored.length > 1 && scored.length < inBefore.length ? inBefore.filter((teamId) => !won.has(teamId)) : [];
  return { questionId, inBefore, scored, out, counted: true };
}

/**
 * The shootout as things stand. While it is skipped no question decides a winner (the host picks on the
 * tie screen); knock-outs stand.
 * @param state - the game
 * @param before - count only the questions before this one (the skip rules of its screens); all when left out
 */
export function shootoutOutcome(state: GameState, before?: string): ShootOutcome {
  const contenders = isFirstShared(state) ? leaders(state).map((team) => team.id) : [];
  const isSkipped = state.shootout?.skipped === true;
  const answers = shootoutAnswers(state);
  const rows: ShootRow[] = [];
  let alive: readonly string[] = contenders;
  let winner: string | null = null;
  for (const screen of answers) {
    if (screen.questionId === before || winner !== null || alive.length < 2) break;
    const row = rowOf(screen, state, alive);
    rows.push(row);
    if (row.scored.length === 1 && !isSkipped) winner = row.scored[0] ?? null;
    if (row.out.length > 0) alive = row.scored;
  }
  // Used up: every question gone through and the last one decided something (fully marked), not left open.
  const isDone = before === undefined && rows.length === answers.length && rows.at(-1)?.counted === true;
  return { contenders, rows, alive: winner === null ? alive : [winner], winner, ranOut: isDone && winner === null && !isSkipped };
}

/**
 * Whether the shootout is on: first place is shared and the host has not skipped it.
 * @param state - the game
 */
export function isShootoutLive(state: GameState): boolean {
  return isFirstShared(state) && state.shootout?.skipped !== true;
}

/**
 * Whether the shootout has a winner, so the tie screen is passed over.
 * @param state - the game
 */
export function isShootoutDecided(state: GameState): boolean {
  return isShootoutLive(state) && shootoutOutcome(state).winner !== null;
}

/**
 * Whether a tiebreak question's screens are played: the shootout is on and no question before it decided it.
 * @param state - the game
 * @param screen - the question's screen or its answer's
 */
export function isShootoutQuestionShown(state: GameState, screen: Pick<GameScreen, "questionId">): boolean {
  return isShootoutLive(state) && shootoutOutcome(state, screen.questionId).winner === null;
}

/**
 * The teams that may be marked on a tiebreak question: those still in when it is played; none when the
 * shootout was decided before it, or for a question the shootout does not have.
 * @param state - the game
 * @param questionId - the tiebreak question
 */
export function shootersAt(state: GameState, questionId: string): readonly string[] {
  if (!shootoutAnswers(state).some((screen) => screen.questionId === questionId)) return [];
  const before = shootoutOutcome(state, questionId);
  return before.winner === null ? before.alive : [];
}

/**
 * The shootout's order, best first, in groups that share a place: the winner, the teams in on the deciding
 * question (or still in when it ran out), then the teams out later before those out earlier. Teams that
 * were not level on first place are not listed. Empty without a shootout.
 * @param state - the game
 */
export function shootoutOrder(state: GameState): readonly (readonly string[])[] {
  const { rows, alive, winner } = shootoutOutcome(state);
  const exits = rows.flatMap((row) => (row.out.length > 0 ? [row.out] : [])).reverse();
  const deciding = rows.at(-1)?.inBefore ?? [];
  const top: readonly (readonly string[])[] = winner === null ? [alive] : [[winner], deciding.filter((teamId) => teamId !== winner)];
  return [...top, ...exits].filter((group) => group.length > 0);
}

/**
 * The podium's order: by final points, then by the shootout's order among teams level on points.
 * @param state - the game
 */
export function finalStandingsOf(state: GameState): readonly Standing[] {
  return finalStandings(state, shootoutOrder(state));
}
