// Shared by the session's tests: a small quiz (a standard round of two questions, a "Make the quizmaster laugh" round
// whose question no phone answers), the words of its results, and a way to move its game to a screen.
import type { QuizFile, Round } from "@simeonts/quizzard-quiz-core/play";
import type { GameState } from "@simeonts/quizzard-quiz-player";
import type { ResultLabels } from "../src/host/index.ts";
import { quizFile } from "./quiz.ts";
import type { Table } from "./walk.ts";

const DEFAULTS = { seconds: 10, points: { value: 1 }, questionKind: "text", answerType: "open" };

/** r1: q1 open "Paris" (1 point), q2 true/false true (2 points); r2 (laugh): q3, answered by no phone. */
export const ROUNDS: readonly Round[] = [
  { id: "r1", kind: "standard", name: "r1", defaults: DEFAULTS, questions: [{ id: "q1", kind: "text", prompt: "?", answer: { type: "open", text: "Paris" } }, { id: "q2", kind: "text", prompt: "?", answer: { type: "trueFalse", correct: true }, points: { value: 2 } }] },
  { id: "r2", kind: "laugh", name: "r2", defaults: DEFAULTS, questions: [{ id: "q3", kind: "text", prompt: "?", answer: { type: "none" } }] },
];

/** The quiz file of {@link ROUNDS}. */
export const FILE: QuizFile = quizFile(ROUNDS);

/** The result words in English. */
export const LABELS: ResultLabels = { trueText: "True", falseText: "False", formatNumber: (value) => value.toLocaleString("en") };

/** The index of a screen by its kind and question or round (`""` = the first of its kind). */
export function indexOf(state: GameState, screen: string, id = ""): number {
  const index = state.screens.findIndex((each) => each.screen === screen && (id === "" || (each.questionId ?? each.roundId) === id));
  if (index < 0) throw new Error(`no screen ${screen} ${id}`);
  return index;
}

/** The game moved to a screen by its kind and question or round. */
export function goTo(table: Table, state: GameState, screen: string, id = ""): GameState {
  return table.move(state, { type: "jump", index: indexOf(state, screen, id) });
}
