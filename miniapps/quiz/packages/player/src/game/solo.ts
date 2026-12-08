// Playing alone, the game's side (SOLO-SPEC S2–S6): the quiz as the solo moves read it, an answer cleaned to the
// shape the game keeps, which screen takes an answer, the rounds scored from marks and their points written into
// `scores` — so the board, the Scores dialog and the final read them as any score. Pure; core/src/solo.ts judges.
// Read by the reducer (solo-step.ts), the saved game (save.ts) and the views.
import { ANSWER_TEXT_MAX, type Given, type Question, type Quiz, type Registry, type Round, type RoundKind, type SoloRules, cut, isAnswerable, isChoiceAnswer, isDigit, ownValue, roundMaxPoints, soloRoundPoints, unmarked } from "@simeonts/quizzard-quiz-core/play";
import { type ScreenKind, screenKinds } from "./kinds.ts";
import { cleanScore, roundIds, roundScore } from "./scores.ts";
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
 * Whether the screen on show takes the answer to a question (S2): a solo game, that question's own question screen
 * (never the shootout's), and its time not run out — a timer `done` or `cue`; one never started, or no timer, takes it.
 * @param state - the game
 * @param questionId - the question
 * @param kinds - the screen kinds
 */
export function takesAnswer(state: GameState, questionId: string, kinds: Registry<ScreenKind> = screenKinds): boolean {
  const screen = state.screens[state.index];
  if (!isSolo(state) || screen?.questionId !== questionId || screen.shootout === true) return false;
  return kinds.get(screen.screen)?.isQuestion === true && state.timer.status !== "done" && state.timer.status !== "cue";
}

/**
 * The round whose answers are marked on the screen on show: a solo game on a round's score entry (not the shootout's).
 * @param state - the game
 * @param quiz - the quiz
 * @param kinds - the screen kinds
 */
export function markingRound(state: GameState, quiz: SoloQuiz, kinds: Registry<ScreenKind> = screenKinds): Round | undefined {
  const screen = state.screens[state.index];
  if (!isSolo(state) || screen?.roundId === undefined || screen.shootout === true || kinds.get(screen.screen)?.isScoreEntry !== true) return undefined;
  return quiz.rounds.get(screen.roundId);
}

/**
 * The typed answers of the score screen on show that still need the person's mark (S6), in the round's order; none
 * elsewhere. While there is one, "next" does not leave the screen.
 * @param state - the game
 * @param quiz - the quiz
 * @param kinds - the screen kinds
 */
export function unmarkedHere(state: GameState, quiz: SoloQuiz, kinds: Registry<ScreenKind> = screenKinds): readonly string[] {
  const round = markingRound(state, quiz, kinds);
  return round ? unmarked(round, state.solo?.answers ?? {}, state.solo?.marks ?? {}, quiz.rules) : [];
}

/**
 * Whether a round of a solo game is scored from marks: all its questions are answered on the slide and an answer or a
 * mark of one of them is recorded. Its points are then written by the solo moves and never typed (`setScore` refused);
 * a round with nothing recorded keeps the points entered so far (a game that became solo in the middle).
 * @param state - the game
 * @param roundId - the round
 * @param quiz - the quiz; left out = no round is
 */
export function isScoredFromMarks(state: GameState, roundId: string, quiz: SoloQuiz | undefined): boolean {
  const round = quiz?.rounds.get(roundId);
  if (!round || !isSolo(state) || !round.questions.every(isAnswerable)) return false;
  return round.questions.some((question) => answerOf(state, question.id) !== undefined || markOf(state, question.id) !== undefined);
}

/**
 * The game with a round's points from its marks written as the one team's score (S5), cleaned as `setScore` cleans
 * them; the same game for a round scored by hand, or when not solo.
 * @param state - the game
 * @param quiz - the quiz
 * @param roundId - the round
 */
export function withRoundPoints(state: GameState, quiz: SoloQuiz, roundId: string): GameState {
  const round = quiz.rounds.get(roundId);
  const team = state.teams[0];
  if (!round || !team || !isSolo(state) || !roundIds(state).includes(roundId)) return state;
  const points = soloRoundPoints(round, state.solo?.answers ?? {}, state.solo?.marks ?? {}, quiz.rules);
  if (points === undefined || roundScore(state, roundId, team.id) === cleanScore(points)) return state;
  return { ...state, scores: { ...state.scores, [roundId]: { ...state.scores[roundId], [team.id]: cleanScore(points) } } };
}

/**
 * The game with the points of every round scored from marks written again (a restored game, a quiz edited since, a
 * player started in another language); rounds with nothing recorded keep their points.
 * @param state - the game
 * @param quiz - the quiz
 */
export function withSoloPoints(state: GameState, quiz: SoloQuiz): GameState {
  return roundIds(state).filter((roundId) => isScoredFromMarks(state, roundId, quiz)).reduce((game, roundId) => withRoundPoints(game, quiz, roundId), state);
}

/**
 * The most points the game's rounds can give (S10's "X of Y points"): every round's maximum as its kind defines it —
 * a Safe's digits and bonus, a laugh round's first prize, a free round's questions added up (core `roundMaxPoints`).
 * The tiebreak gives none.
 * @param state - the game
 * @param quiz - the quiz
 */
export function gameMaxPoints(state: GameState, quiz: SoloQuiz): number {
  return roundIds(state).reduce((sum, roundId) => {
    const round = quiz.rounds.get(roundId);
    return sum + (round ? roundMaxPoints(round, quiz.rules.rounds) : 0);
  }, 0);
}

/**
 * The game with other answers and marks; with none, `solo` is left out (as in a new game).
 * @param state - the game; never changed
 * @param solo - the answers and marks; `undefined` clears them
 */
export function withSolo(state: GameState, solo: Solo | undefined): GameState {
  if (solo !== undefined && (Object.keys(solo.answers).length > 0 || Object.keys(solo.marks).length > 0)) return { ...state, solo };
  if (state.solo === undefined) return state;
  // A fresh copy, so taking the key out of it leaves the given state as it was.
  const cleared: { -readonly [K in keyof GameState]: GameState[K] } = { ...state };
  delete cleared.solo;
  return cleared;
}
