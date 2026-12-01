// The reducer's shootout moves (TIEBREAK-PLAN §5.4): a team's mark on a tiebreak question, and skipping
// to the tie screen. Pure, like the rest of game/step.ts, whose HANDLERS map them. The audience's window
// sends actions too and the channel checks only their type, so every field is checked here.
import { type Registry, normalizeNumber } from "@simeonts/quizzard-quiz-core/play";
import type { ScreenKind } from "./kinds.ts";
import { enter, seek } from "./move.ts";
import { fitsMode, shootersAt, shootoutAnswers } from "./shootout.ts";
import type { GameAction, GameState, ShootMark, Shootout } from "./state.ts";

type Marks = Shootout["marks"];

/**
 * The game with other shootout marks: questions without a mark are dropped, and a shootout with no mark
 * that is not skipped is left out of the state altogether (as in a new game).
 * @param state - the game; never changed
 * @param shootout - the new marks; `undefined` clears them
 */
export function withShootout(state: GameState, shootout: Shootout | undefined): GameState {
  const marks = Object.fromEntries(Object.entries(shootout?.marks ?? {}).filter(([, teams]) => Object.keys(teams).length > 0));
  const isSkipped = shootout?.skipped === true;
  if (Object.keys(marks).length > 0 || isSkipped) return { ...state, shootout: { marks, ...(isSkipped ? { skipped: true } : {}) } };
  if (state.shootout === undefined) return state;
  // A fresh copy, so taking the key out of it leaves the given state as it was.
  const cleared: { -readonly [K in keyof GameState]: GameState[K] } = { ...state };
  delete cleared.shootout;
  return cleared;
}

/**
 * The game without one team's marks (the team was removed).
 * @param state - the game; never changed
 * @param teamId - the team
 */
export function withoutTeamMarks(state: GameState, teamId: string): GameState {
  const { shootout } = state;
  if (shootout === undefined) return state;
  const marks: Marks = Object.fromEntries(Object.entries(shootout.marks).map(([questionId, teams]) => [questionId, Object.fromEntries(Object.entries(teams).filter(([id]) => id !== teamId))]));
  return withShootout(state, { ...shootout, marks });
}

/** The mark as the game keeps it: a number rounded and kept in range, anything else as it came. */
function cleanMark(value: ShootMark): ShootMark {
  return typeof value === "number" ? normalizeNumber(value) : value;
}

/** Whether an action's value is one a mark can take: a finite number, a boolean or `null`. */
function isMarkValue(value: unknown): value is ShootMark | null {
  return value === null || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value));
}

/**
 * Sets or clears a team's mark on a tiebreak question. Unknown question, a team that is not in the shootout
 * at that question (never level on first place, or already out), a value of the wrong mode (a number on a
 * right/wrong question, `true` on a closest-number one) or the same value → the same state.
 * @param state - the game; never changed
 * @param action - the question, the team and the mark; `null` clears it
 */
export function shootMark(state: GameState, action: Extract<GameAction, { type: "shootMark" }>): GameState {
  const { questionId, teamId } = action;
  const value: unknown = action.value;
  if (typeof questionId !== "string" || typeof teamId !== "string" || !isMarkValue(value)) return state;
  const screen = shootoutAnswers(state).find((candidate) => candidate.questionId === questionId);
  if (screen === undefined || !shootersAt(state, questionId).includes(teamId)) return state;
  if (value !== null && !fitsMode(screen, value)) return state;
  const marks = state.shootout?.marks ?? {};
  const teams = marks[questionId] ?? {};
  const mark = value === null ? undefined : cleanMark(value);
  if (teams[teamId] === mark) return state;
  const others = Object.fromEntries(Object.entries(teams).filter(([id]) => id !== teamId));
  const changed = mark === undefined ? others : { ...others, [teamId]: mark };
  return withShootout(state, { ...state.shootout, marks: { ...marks, [questionId]: changed } });
}

/** The game with the shootout open again: on a shootout screen it stays; elsewhere (the tie screen) it goes to "Tiebreak!". */
function reopen(state: GameState, marks: Marks, kinds: Registry<ScreenKind>): GameState {
  const opened = withShootout(state, { marks });
  if (state.screens[state.index]?.shootout === true) return opened;
  const first = opened.screens.findIndex((screen) => screen.shootout === true);
  const index = first < 0 ? null : seek(opened, first, 1, kinds);
  return index === null ? opened : enter(opened, index, 0, true);
}

/**
 * Skips the tiebreak questions (`true`: only from a shootout screen, then on to the next shown screen — the
 * tie screen) or opens them again (`false`: from the tie screen, back to "Tiebreak!" with the marks kept).
 * Anything but a boolean, or the value the game has → the same state.
 * @param state - the game; never changed
 * @param action - `value`: skip or not
 * @param kinds - the screen kinds
 */
export function shootSkip(state: GameState, action: Extract<GameAction, { type: "shootSkip" }>, kinds: Registry<ScreenKind>): GameState {
  const value: unknown = action.value;
  if (typeof value !== "boolean" || (state.shootout?.skipped === true) === value) return state;
  const marks = state.shootout?.marks ?? {};
  if (!value) return reopen(state, marks, kinds);
  if (state.screens[state.index]?.shootout !== true) return state;
  const skipped = withShootout(state, { marks, skipped: true });
  const index = seek(skipped, state.index + 1, 1, kinds);
  return index === null ? skipped : enter(skipped, index, 0, true);
}
