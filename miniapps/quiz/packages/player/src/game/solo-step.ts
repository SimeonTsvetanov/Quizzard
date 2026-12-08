// The reducer's solo moves (SOLO-PLAN SO-02): an answer given on the slide, the person's mark of a typed answer, and
// the rules every other move follows in a solo game — "next" held on a score screen with an unmarked answer (S6),
// points by hand refused where the marks give them, the answers dropped when a team joins. Pure, like game/step.ts,
// whose HANDLERS map the moves and whose `step` passes every result through {@link settleSolo}. The audience's window
// sends actions too and the channel checks only their type, so every field is checked here.
import { type Registry, isAnswerable, judge } from "@simeonts/quizzard-quiz-core/play";
import type { ScreenKind } from "./kinds.ts";
import { type SoloQuiz, answerOf, cleanGiven, isScoredFromMarks, markOf, markingRound, takesAnswer, unmarkedHere, withRoundPoints, withSolo, withSoloPoints } from "./solo.ts";
import { PLAYER_SCREENS, type GameAction, type GameState, type Solo, isSolo } from "./state.ts";

type Kinds = Registry<ScreenKind>;

const NOTHING: Solo = { answers: {}, marks: {} };

function without<T>(record: Readonly<Record<string, T>>, key: string): Readonly<Record<string, T>> {
  return Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));
}

/**
 * Whether "Play alone" can be pressed: the Teams screen is on show and there is more than one team.
 * @param state - the game
 */
export function canPlayAlone(state: GameState): boolean {
  return state.screens[state.index]?.screen === PLAYER_SCREENS.teams && state.teams.length > 1;
}

/**
 * Keeps the answer given on a question's own screen (S2); the round's points follow. Refused (the same state) outside
 * a solo game, on another screen, after the time ran out, for a question not answered on the slide and for an answer
 * that does not fit it. An empty answer (or `null`) clears the record; a changed one drops the person's mark of it.
 * @param state - the game; never changed
 * @param action - the question and the answer
 * @param kinds - the screen kinds
 * @param quiz - the quiz; left out = refused
 */
export function soloAnswer(state: GameState, action: Extract<GameAction, { type: "soloAnswer" }>, kinds: Kinds, quiz: SoloQuiz | undefined): GameState {
  const { questionId } = action;
  const placed = quiz?.questions.get(questionId);
  if (!quiz || !placed || !isAnswerable(placed.question) || !takesAnswer(state, questionId, kinds)) return state;
  const given: unknown = action.given;
  const cleaned = given === null ? null : cleanGiven(placed.question, given);
  if (cleaned === undefined || JSON.stringify(cleaned) === JSON.stringify(answerOf(state, questionId) ?? null)) return state;
  const { answers, marks } = state.solo ?? NOTHING;
  const kept = cleaned === null ? without(answers, questionId) : { ...answers, [questionId]: cleaned };
  return withRoundPoints(withSolo(state, { answers: kept, marks: without(marks, questionId) }), quiz, placed.round.id);
}

/**
 * The person marks a typed answer right or wrong (S4) on its round's score screen; the round's points follow. Refused
 * outside a solo game, on another screen, for a mark the app fixes (S3, an empty typed answer) and for the same mark.
 * @param state - the game; never changed
 * @param action - the question and the mark
 * @param kinds - the screen kinds
 * @param quiz - the quiz; left out = refused
 */
export function soloMark(state: GameState, action: Extract<GameAction, { type: "soloMark" }>, kinds: Kinds, quiz: SoloQuiz | undefined): GameState {
  const { questionId } = action;
  const right: unknown = action.right;
  const placed = quiz?.questions.get(questionId);
  if (!quiz || !placed || typeof right !== "boolean" || markingRound(state, quiz, kinds) !== placed.round || !isAnswerable(placed.question)) return state;
  if (judge(placed.question, answerOf(state, questionId), quiz.rules).fixed || markOf(state, questionId) === right) return state;
  const { answers, marks } = state.solo ?? NOTHING;
  return withRoundPoints(withSolo(state, { answers, marks: { ...marks, [questionId]: right } }), quiz, placed.round.id);
}

/** The press of "next" refused (S6): the game stays and counts it, for the view's bubble. */
function nudge(state: GameState): GameState {
  return { ...state, soloNudge: (state.soloNudge ?? 0) + 1 };
}

/** The game without its count of refused presses. */
function withoutNudge(state: GameState): GameState {
  // A fresh copy, so taking the key out of it leaves the given state as it was.
  const rest: { -readonly [K in keyof GameState]: GameState[K] } = { ...state };
  delete rest.soloNudge;
  return rest;
}

/**
 * Whether a move that leaves the screen is held: "next" and the timer's own move on (auto-advance) never leave a
 * solo score screen with an unmarked answer; Back and a jump from the menu do (the person can come back).
 */
function isHeld(before: GameState, after: GameState, action: GameAction, kinds: Kinds, quiz: SoloQuiz | undefined): boolean {
  const isOn = action.type === "next" || action.type === "tick";
  return isOn && quiz !== undefined && after.index !== before.index && unmarkedHere(before, quiz, kinds).length > 0;
}

/**
 * A move's result with the solo rules applied: "next" or auto-advance held (S6); `setScore` refused for a round
 * scored from marks (solo.ts `isScoredFromMarks`); the answers dropped by "Start the game again" and when a team is
 * added (a normal game: the points so far stay); the points written again when the game becomes solo; the count of
 * refused presses dropped on another screen.
 * @param before - the game the move was made on
 * @param after - the game after the move
 * @param action - the move
 * @param kinds - the screen kinds
 * @param quiz - the quiz; left out = only the answers are dropped as above
 */
export function settleSolo(before: GameState, after: GameState, action: GameAction, kinds: Kinds, quiz: SoloQuiz | undefined): GameState {
  if (after === before) return after;
  if (isHeld(before, after, action, kinds, quiz)) return action.type === "next" ? nudge(before) : { ...before, timer: { ...before.timer, status: "done", leftMs: 0, cueMs: 0 } };
  if (action.type === "setScore" && isScoredFromMarks(before, action.roundId, quiz)) return before;
  let settled = after.index === before.index || after.soloNudge === undefined ? after : withoutNudge(after);
  if (action.type === "restart" || !isSolo(settled)) settled = withSolo(settled, undefined);
  return quiz !== undefined && isSolo(settled) && !isSolo(before) ? withSoloPoints(settled, quiz) : settled;
}
