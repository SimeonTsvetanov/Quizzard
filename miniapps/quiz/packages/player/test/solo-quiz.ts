// Shared by the solo game's tests (SOLO-PLAN SO-02): a quiz played alone — a standard round with every answer type
// answered on the slide, a Safe and a Golden pyramid (answered on the screen, SOLO-SPEC §8) — its game, and moving to
// a named screen.
import type { Answer, Given, Question, QuizFile, Round } from "@simeonts/quizzard-quiz-core/play";
import { createGame } from "../src/game/create.ts";
import { type SoloQuiz, soloQuiz } from "../src/game/solo.ts";
import type { GameAction, GameState } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import { deepFreeze, screenNames, tiebreakQuestion } from "./helpers.ts";

/** A question with an answer; `points` = its own points. */
function question(id: string, answer: Answer, points?: number): Question {
  return { id, kind: "text", prompt: `${id}?`, answer, ...(points === undefined ? {} : { points: { value: points } }) };
}

function round(id: string, kind: string, questions: readonly Question[], data?: Readonly<Record<string, unknown>>): Round {
  return { id, kind, name: id, defaults: { seconds: 10, points: { value: 1 }, questionKind: "text", answerType: "open" }, questions, ...(data ? { data } : {}) };
}

const options = [{ id: "a", text: "Mars" }, { id: "b", text: "Europa" }, { id: "c", text: "Venus" }];

/** r1: q1 choice (b), q2 choice (a + c), q3 true/false (true), q4 open "Paris", q5 number 42 worth 2. */
export const STANDARD = round("r1", "standard", [
  question("q1", { type: "choice", options, correct: ["b"] }),
  question("q2", { type: "choice", options, correct: ["a", "c"] }),
  question("q3", { type: "trueFalse", correct: true }),
  question("q4", { type: "open", text: "Paris" }),
  question("q5", { type: "number", value: 42 }, 2),
]);
/** r2: a Safe with the code 1 2 3 4 5 and a bonus of 3. */
export const SAFE = round("r2", "safe", [1, 2, 3, 4, 5].map((digit) => question(`d${String(digit)}`, { type: "digit", digit })), { bonus: 3 });
/** r3: a Golden pyramid, answered on the screen (SOLO-SPEC §8). */
export const PYRAMID = round("r3", "pyramid", [1, 2, 3, 4].map((n) => question(`p${String(n)}`, { type: "list", items: Array.from({ length: n }, (_, index) => `Item ${String(index)}`) })));

/**
 * The quiz file, with a tiebreak of one Number question.
 * @param teams - `settings.teams`
 */
export function soloFile(teams = 1): QuizFile {
  const tiebreak = round("tb", "tiebreak", [tiebreakQuestion(1, 10)]);
  return {
    format: "quizzard-quiz",
    version: 1,
    media: [],
    quiz: { id: "solo", name: "Alone", createdAt: "2026-12-08T10:00:00.000Z", updatedAt: "2026-12-08T10:00:00.000Z", language: "en", settings: { teams }, rounds: [STANDARD, SAFE, PYRAMID, tiebreak] },
  };
}

/** The quiz as the solo moves read it. */
export const QUIZ: SoloQuiz = soloQuiz(soloFile().quiz, "en");

/** A frozen new game of {@link soloFile}. */
export function soloGame(teams = 1): GameState {
  return deepFreeze(createGame(soloFile(teams), { teamName: (n) => `Team ${String(n)}` }));
}

/** One move with the quiz, frozen. */
export function move(state: GameState, action: GameAction): GameState {
  return deepFreeze(step(state, action, undefined, QUIZ));
}

/** Several moves with the quiz. */
export function moves(state: GameState, ...actions: GameAction[]): GameState {
  return actions.reduce((game, action) => move(game, action), state);
}

/**
 * The game jumped to a screen by its name ("question q1", "score r1").
 * @param state - the game
 * @param name - the screen, as test/helpers.ts `screenNames` writes it
 */
export function goTo(state: GameState, name: string): GameState {
  const index = screenNames(state).indexOf(name);
  if (index < 0) throw new Error(`No screen "${name}"`);
  return move(state, { type: "jump", index });
}

/** Answers a question on its own screen (the game jumps there first). */
export function answer(state: GameState, questionId: string, given: Given | null): GameState {
  return move(goTo(state, `question ${questionId}`), { type: "soloAnswer", questionId, given });
}

export const pick = (...picked: string[]): Given => ({ type: "choice", picked });
export const typed = (text: string): Given => ({ type: "open", text });
export const number = (text: string): Given => ({ type: "number", text });
export const digit = (value: number): Given => ({ type: "digit", digit: value });
