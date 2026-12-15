// Shared by the tests of marking in the game (ON-07b): a quiz with a written question, a tapped one and a number, a Golden
// pyramid and a Safe; three teams on phones; and a game played to the reveal of a question with the room's frozen
// answers, by the online game's own moves.
import type { Given, QuizFile, Round } from "@simeonts/quizzard-quiz-core/play";
import type { GameState } from "@simeonts/quizzard-quiz-player";
import { onlineOf } from "../src/host/index.ts";
import { quizFile } from "./quiz.ts";
import { type Table, started } from "./walk.ts";

const DEFAULTS = { seconds: 10, points: { value: 1 }, questionKind: "text", answerType: "open" };
const ITEMS = ["Danube", "Rhine", "Elbe", "Oder", "Vistula"];

/**
 * r1: q1 open "Paris" (1 point), q2 choice (2 points, "a"), q3 number 42; r2: a Golden pyramid p1–p4 (1–4 answers);
 * r3: a Safe of two digits, 7 and 3, bonus 2.
 */
export const MARK_ROUNDS: readonly Round[] = [
  { id: "r1", kind: "standard", name: "History", defaults: DEFAULTS, questions: [
    { id: "q1", kind: "text", prompt: "Capital of France?", answer: { type: "open", text: "Paris" } },
    { id: "q2", kind: "text", prompt: "Red planet?", answer: { type: "choice", options: [{ id: "a", text: "Mars" }, { id: "b", text: "Venus" }], correct: ["a"] }, points: { value: 2 } },
    { id: "q3", kind: "text", prompt: "Six times seven?", answer: { type: "number", value: 42 } },
  ] },
  { id: "r2", kind: "pyramid", name: "Pyramid", defaults: DEFAULTS, questions: ["p1", "p2", "p3", "p4"].map((id) => ({ id, kind: "text", prompt: `${id}?`, answer: { type: "list", items: ITEMS } })) },
  { id: "r3", kind: "safe", name: "Safe", defaults: DEFAULTS, data: { bonus: 2 }, questions: [
    { id: "s1", kind: "text", prompt: "First digit?", answer: { type: "digit", digit: 7 } },
    { id: "s2", kind: "text", prompt: "Second digit?", answer: { type: "digit", digit: 3 } },
  ] },
];

/** The quiz file of {@link MARK_ROUNDS}. */
export const MARK_FILE: QuizFile = quizFile(MARK_ROUNDS);

/** What each seat gave, by question. */
export type Answers = Readonly<Record<string, Readonly<Record<number, Given>>>>;

/** Shorthands for answers. */
export const open = (text: string): Given => ({ type: "open", text });
export const list = (...items: string[]): Given => ({ type: "list", items });

/** The index of a screen by its kind and question or round. */
export function screenAt(state: GameState, screen: string, id: string): number {
  const index = state.screens.findIndex((each) => each.screen === screen && (each.questionId ?? each.roundId) === id);
  if (index < 0) throw new Error(`no screen ${screen} ${id}`);
  return index;
}

/** The game jumped to a screen (never held: the question it leaves is frozen already). */
export function jumpTo(table: Table, state: GameState, screen: string, id: string): GameState {
  return table.move(state, { type: "jump", index: screenAt(state, screen, id) });
}

/** The room freezes the answers of each question the screen on show asks, the open one last. */
function freezeAll(table: Table, state: GameState, qs: readonly string[], answers: Answers): GameState {
  const open = onlineOf(state)?.open?.q;
  const order = [...qs.filter((q) => q !== open), ...qs.filter((q) => q === open)];
  return order.reduce((game, q) => table.apply(game, { type: "frozen", q, by: answers[q] ?? {} }), state);
}

/**
 * A game of `names` (seats 1…) played through the round of `q`: each question asked and frozen with `answers`, then the
 * reveal of `q` on show.
 * @param table - the online game's moves
 * @param names - the teams, in seat order
 * @param answers - each seat's answer, by question
 * @param q - the question whose reveal is shown
 */
export function atReveal(table: Table, names: readonly string[], answers: Answers, q: string): GameState {
  let game = started(table, MARK_FILE, names);
  const round = MARK_ROUNDS.find((each) => each.questions.some((question) => question.id === q));
  if (round === undefined) throw new Error(`no question ${q}`);
  const ids = round.questions.map((question) => question.id);
  if (round.kind === "pyramid") game = freezeAll(table, jumpTo(table, game, "pyramid", round.id), ids, answers);
  else for (const id of ids) game = freezeAll(table, jumpTo(table, game, "question", id), [id], answers);
  return jumpTo(table, game, "answer", q);
}

/** The team ids of a game, in order. */
export function teamIds(state: GameState): readonly string[] {
  return state.teams.map((team) => team.id);
}
