// Playing alone, the game's side (SOLO-SPEC S2–S6): the quiz as the solo moves read it, an answer cleaned to the
// shape the game keeps, which screen takes an answer, which rounds are scored from marks. Pure; core/src/solo.ts
// judges, solo-step.ts writes what a move makes final (locks, points). Read by the reducer (solo-step.ts), the saved
// game (save.ts) and the views.
import { ANSWER_TEXT_MAX, type Given, type Question, type Quiz, type Registry, type Round, type RoundKind, type SoloRules, cut, isAnswerable, isChoiceAnswer, isDigit, ownValue, roundMaxPoints, unmarked } from "@simeonts/quizzard-quiz-core/play";
import { type ScreenKind, screenKinds } from "./kinds.ts";
import { roundIds } from "./scores.ts";
import { type GameState, type Solo, isSolo } from "./state.ts";

/** A question with the round that holds it. */
export interface PlacedQuestion {
  readonly round: Round;
  readonly question: Question;
}

/** What the solo moves read of the quiz: its rounds and questions by id, the language a typed number is read in. */
export interface SoloQuiz {
  readonly rounds: ReadonlyMap<string, Round>;
  readonly questions: ReadonlyMap<string, PlacedQuestion>;
  readonly rules: SoloRules;
}

/**
 * The quiz as the solo moves read it; built once per player.
 * @param quiz - the quiz played
 * @param lang - the language a typed number is read in: the stage's, as the tiebreak's numbers (env.lang)
 * @param kinds - the round kinds; left out = the built-in ones
 */
export function soloQuiz(quiz: Pick<Quiz, "rounds">, lang: string, kinds?: Registry<RoundKind>): SoloQuiz {
  const questions = quiz.rounds.flatMap((round) => round.questions.map((question) => [question.id, { round, question }] as const));
  return { rounds: new Map(quiz.rounds.map((round) => [round.id, round])), questions: new Map(questions), rules: { lang, ...(kinds ? { rounds: kinds } : {}) } };
}

/**
 * The answer the person gave for a question, if any.
 * @param state - the game
 * @param questionId - the question
 */
export function answerOf(state: GameState, questionId: string): Given | undefined {
  return ownValue(state.solo?.answers, questionId);
}

/**
 * The person's own mark of a typed answer (`true` = right), if any.
 * @param state - the game
 * @param questionId - the question
 */
export function markOf(state: GameState, questionId: string): boolean | undefined {
  return ownValue(state.solo?.marks, questionId);
}

/** The picked options as the game keeps them: known option ids, once each, in the options' order. */
function pickedOf(question: Question, picked: unknown): Given | null | undefined {
  if (!isChoiceAnswer(question.answer) || !Array.isArray(picked) || !picked.every((id) => typeof id === "string")) return undefined;
  const chosen = new Set(picked);
  const ids = question.answer.options.flatMap((option) => (chosen.has(option.id) ? [option.id] : []));
  return ids.length === 0 ? null : { type: "choice", picked: ids };
}

/** A typed answer kept as typed, up to the answer's length; only spaces = nothing. */
function typedOf(type: "open" | "number", text: unknown): Given | null | undefined {
  if (typeof text !== "string") return undefined;
  const kept = cut(text, ANSWER_TEXT_MAX);
  return kept.trim() === "" ? null : { type, text: kept };
}

/**
 * An answer as the game keeps it, checked against the question (moves from the audience's window and saved games
 * may carry anything).
 * @param question - the question answered
 * @param value - the answer, of any shape
 * @returns the answer; `null` for an empty one (no option picked, no text); `undefined` when it does not fit the question
 */
export function cleanGiven(question: Question, value: unknown): Given | null | undefined {
  if (typeof value !== "object" || value === null || !("type" in value) || value.type !== question.answer.type) return undefined;
  const { picked, value: flag, digit, text }: Readonly<Record<string, unknown>> = { ...value };
  const type = question.answer.type;
  switch (type) {
    case "choice":
      return pickedOf(question, picked);
    case "trueFalse":
      return typeof flag === "boolean" ? { type, value: flag } : undefined;
    case "digit":
      return isDigit(digit) ? { type, digit } : undefined;
    case "open":
    case "number":
      return typedOf(type, text);
    default:
      return undefined;
  }
}

/**
 * Whether a question is answered on the slide in this game: a solo game and a round scored from its marks (S2). A
 * question of any other round takes no answer and waits for no mark (S9, a round kept by hand).
 * @param state - the game
 * @param questionId - the question
 * @param quiz - the quiz
 */
export function isSoloQuestion(state: GameState, questionId: string, quiz: SoloQuiz): boolean {
  const placed = quiz.questions.get(questionId);
  return placed !== undefined && isScoredFromMarks(state, placed.round.id, quiz);
}

/**
 * Whether a question's answer is final (S2): its screen was left for a later one, or its time ran out.
 * @param state - the game
 * @param questionId - the question
 */
export function isLocked(state: GameState, questionId: string): boolean {
  return state.solo?.locked?.includes(questionId) === true;
}

/**
 * Whether a round's marks are final (SOLO-SPEC §7): its score screen was left for a later one.
 * @param state - the game
 * @param roundId - the round
 */
export function isClosed(state: GameState, roundId: string): boolean {
  return state.solo?.closed?.includes(roundId) === true;
}

/**
 * Whether the screen on show takes the answer to a question (S2): a solo game, that question's own question screen
 * (never the shootout's) in a round scored from marks, the answer not final, and its time not run out — a timer
 * `done` or `cue`; one never started, or no timer, takes it.
 * @param state - the game
 * @param questionId - the question
 * @param quiz - the quiz
 * @param kinds - the screen kinds
 */
export function takesAnswer(state: GameState, questionId: string, quiz: SoloQuiz, kinds: Registry<ScreenKind> = screenKinds): boolean {
  const screen = state.screens[state.index];
  if (screen?.questionId !== questionId || screen.shootout === true || !isSoloQuestion(state, questionId, quiz) || isLocked(state, questionId)) return false;
  return kinds.get(screen.screen)?.isQuestion === true && state.timer.status !== "done" && state.timer.status !== "cue";
}

/**
 * The round whose answers are marked on the screen on show: a solo game on the score entry (not the shootout's) of a
 * round scored from marks.
 * @param state - the game
 * @param quiz - the quiz
 * @param kinds - the screen kinds
 */
export function markingRound(state: GameState, quiz: SoloQuiz, kinds: Registry<ScreenKind> = screenKinds): Round | undefined {
  const screen = state.screens[state.index];
  if (screen?.roundId === undefined || screen.shootout === true || kinds.get(screen.screen)?.isScoreEntry !== true) return undefined;
  return isScoredFromMarks(state, screen.roundId, quiz) ? quiz.rounds.get(screen.roundId) : undefined;
}

/**
 * The typed answers of the score screen on show that still need the person's mark (S6), in the round's order; none
 * elsewhere, and none in a closed round, whose marks can no longer change (§7). While there is one, "next" does not
 * leave the screen.
 * @param state - the game
 * @param quiz - the quiz
 * @param kinds - the screen kinds
 */
export function unmarkedHere(state: GameState, quiz: SoloQuiz, kinds: Registry<ScreenKind> = screenKinds): readonly string[] {
  const round = markingRound(state, quiz, kinds);
  return round && !isClosed(state, round.id) ? unmarked(round, state.solo?.answers ?? {}, state.solo?.marks ?? {}, quiz.rules) : [];
}

/**
 * Whether a round of a solo game is scored from marks (S5): all its questions are answered on the slide (not S9's
 * pyramid, Laugh or Task, nor a round holding a list, a "none" or an unknown answer type) and it is not kept by hand
 * (`solo.byHand`). Nothing given is "No answer", a wrong one: such a round never falls back
 * to the stepper. Its points are written by the solo moves and never typed (`setScore` refused).
 * @param state - the game
 * @param roundId - the round
 * @param quiz - the quiz; left out = no round is
 */
export function isScoredFromMarks(state: GameState, roundId: string, quiz: SoloQuiz | undefined): boolean {
  const round = quiz?.rounds.get(roundId);
  return round !== undefined && isSolo(state) && round.questions.every(isAnswerable) && state.solo?.byHand?.includes(roundId) !== true;
}

/**
 * The most points the game's rounds can give (S10's "X of Y points"): every round's maximum as its kind defines it —
 * a Safe's digits and bonus, a laugh round's first prize, a free round's questions added up (core `roundMaxPoints`).
 * The tiebreak gives none.
 * @param state - the game
 * @param quiz - the quiz
 * @param upTo - the last round to count (the leaderboard after it); left out, or not a scoring round = every round
 */
export function gameMaxPoints(state: GameState, quiz: SoloQuiz, upTo?: string): number {
  const ids = roundIds(state);
  // A round that gives no points (a shootout's) is not among them: every round counts then, never "0 of 0".
  const at = upTo === undefined ? -1 : ids.indexOf(upTo);
  const end = at === -1 ? ids.length : at + 1;
  return ids.slice(0, end).reduce((sum, roundId) => {
    const round = quiz.rounds.get(roundId);
    return sum + (round ? roundMaxPoints(round, quiz.rules.rounds) : 0);
  }, 0);
}

/**
 * The game with other answers, marks, final answers, rounds kept by hand and rounds closed; with none of them, `solo` is left out
 * (as in a new game), and so is an empty list.
 * @param state - the game; never changed
 * @param solo - what the person gave; `undefined` clears it
 */
export function withSolo(state: GameState, solo: Solo | undefined): GameState {
  const { answers = {}, marks = {}, locked = [], byHand = [], closed = [] } = solo ?? {};
  if (Object.keys(answers).length > 0 || Object.keys(marks).length > 0 || locked.length > 0 || byHand.length > 0 || closed.length > 0) {
    return { ...state, solo: { answers, marks, ...(locked.length > 0 ? { locked } : {}), ...(byHand.length > 0 ? { byHand } : {}), ...(closed.length > 0 ? { closed } : {}) } };
  }
  if (state.solo === undefined) return state;
  // A fresh copy, so taking the key out of it leaves the given state as it was.
  const cleared: { -readonly [K in keyof GameState]: GameState[K] } = { ...state };
  delete cleared.solo;
  return cleared;
}
