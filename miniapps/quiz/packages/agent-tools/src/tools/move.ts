// `move_item` and `open_in_app` (SPEC §4c): a round or a question to another place, and showing something on the
// person's screen. The core's moves do nothing when a kind forbids it (the tiebreak stays last, a special round keeps
// its questions); each such case is told apart here, so the answer says which rule it was.
import {
  MAX_QUESTIONS_PER_ROUND, type Quiz, type Round, canAddQuestion, canRemoveQuestion, canReorder, isApart, moveQuestion, moveRound, shapeOf,
} from "@simeonts/quizzard-quiz-core";
import { CHANGES, QUESTION_ID, QUIZ_ID, ROUND_ID, defineTool } from "../define.ts";
import { type QuestionSpot, questionOf, quizOf, roundOf, save } from "../find.ts";
import { numberField, optionalId, refusal, requiredId } from "../input.ts";
import { done, fail, isFailure, kindOut, shown } from "../result.ts";
import type { Tool, ToolEnv, ToolResult, Workspace } from "../types.ts";

/** What a move was asked for. */
interface Move {
  readonly id: string;
  /** The wanted place, from 1; the end when left out. */
  readonly position: number | undefined;
  readonly toRoundId: string | undefined;
}

/** Moves a round; the tiebreak stays last and no round goes after it. */
async function moveRoundTo(quiz: Quiz, round: Round, move: Move, workspace: Workspace, env: ToolEnv): Promise<ToolResult> {
  if (move.toRoundId !== undefined) return fail("Nothing was changed: \"toRoundId\" is for moving a question into another round, and this id is a round's.");
  if (isApart(round, env.registries.rounds)) return fail("Nothing was changed: the tiebreak always stays last, after the played rounds.");
  const next = moveRound(quiz, round.id, (move.position ?? quiz.rounds.length) - 1, env.registries);
  const position = next.rounds.findIndex((one) => one.id === round.id) + 1;
  const data = { roundId: round.id, position };
  if (next.rounds.every((one, index) => one === quiz.rounds[index])) return done(`Nothing to change: the round is already at position ${String(position)}.`, data);
  const saved = await save(workspace, next);
  if (saved) return saved;
  const clamped = move.position !== undefined && move.position !== position ? ` (not ${String(move.position)}: the quiz has ${String(next.rounds.length)} rounds, and no round goes after the tiebreak)` : "";
  return done(`The round is now at position ${String(position)}${clamped}.`, data);
}

/** Why a question cannot leave its round for another; `undefined` when it can. */
function crossRefusal(spot: QuestionSpot, target: Round, env: ToolEnv): string | undefined {
  const { registries } = env;
  const fixed = (round: Round): string => `a "${kindOut(round.kind, registries.rounds)}" round has a fixed shape — exactly ${String(shapeOf(round, registries)?.count ?? 0)} questions`;
  if (shapeOf(target, registries)) return `Nothing was changed: ${fixed(target)}, so no question can be moved into it.`;
  if (!canAddQuestion(target, registries)) return `Nothing was changed: the target round already has ${String(MAX_QUESTIONS_PER_ROUND)} questions, the most a round holds.`;
  if (shapeOf(spot.round, registries)) return `Nothing was changed: ${fixed(spot.round)}, so no question can be moved out of it.`;
  if (!canRemoveQuestion(spot.round, registries)) return `Nothing was changed: the round keeps at least ${String(registries.rounds.get(spot.round.kind)?.minQuestions ?? 0)} question, so its last one cannot be moved out.`;
  return undefined;
}

/** Moves a question within its round or into another. */
async function moveQuestionTo(quiz: Quiz, spot: QuestionSpot, move: Move, workspace: Workspace, env: ToolEnv): Promise<ToolResult> {
  const target = move.toRoundId === undefined ? spot : roundOf(quiz, move.toRoundId);
  if (isFailure(target)) return target;
  const isSame = target.round.id === spot.round.id;
  if (isSame && !canReorder(spot.round, env.registries)) return fail(`Nothing was changed: the questions of a "${kindOut(spot.round.kind, env.registries.rounds)}" round keep their places (each place has its own rule).`);
  const closed = isSame ? undefined : crossRefusal(spot, target.round, env);
  if (closed !== undefined) return fail(closed);
  const toIndex = move.position === undefined ? undefined : move.position - 1;
  const next = moveQuestion(quiz, spot.question.id, target.round.id, toIndex, env.registries);
  const after = questionOf(next, spot.question.id);
  if (isFailure(after)) return after;
  const data = { questionId: spot.question.id, roundId: after.round.id, position: after.index + 1 };
  if (isSame && after.index === spot.index) return done(`Nothing to change: the question is already at position ${String(after.index + 1)}.`, data);
  const saved = await save(workspace, next);
  return saved ?? done(`The question is now number ${String(after.index + 1)} of ${String(after.round.questions.length)} in ${isSame ? "its round" : "the target round"}.`, data);
}

/** `move_item`: a round or a question to another place. */
export const moveItemTool: Tool = defineTool({
  name: "move_item",
  title: "Move a round or a question",
  description: "Moves a round to another position in its quiz, or a question to another position in its round or into another round (`toRoundId`). Positions count from 1; a position past the end means the end. The tiebreak always stays last. Special rounds (pyramid, safe, laugh, task) keep their questions: none moves in, out or around. A round holds at most 50 questions.",
  hints: CHANGES,
  properties: {
    quizId: QUIZ_ID,
    id: { type: "string", description: "The id of the round or the question to move, as get_quiz or get_round gave it." },
    position: { type: "integer", minimum: 1, description: "Where it should be afterwards, from 1. Left out: the end." },
    toRoundId: { type: "string", description: "Questions only: the id of the round to move the question into. Left out: it stays in its round." },
  },
  required: ["quizId", "id"],
  run: async (input, workspace, env) => {
    const quizId = requiredId(input, "quizId");
    const move: Move = { id: requiredId(input, "id"), position: numberField(input, "position"), toRoundId: optionalId(input, "toRoundId") };
    if (move.position !== undefined && (!Number.isInteger(move.position) || move.position < 1)) input.problems.push("\"position\" must be a whole number from 1.");
    if (move.position === undefined && move.toRoundId === undefined && input.problems.length === 0) input.problems.push("Give \"position\" (where it should be, from 1), or \"toRoundId\" to move a question into another round.");
    const refused = refusal(input);
    if (refused) return refused;
    const stored = await quizOf(workspace, quizId);
    if (isFailure(stored)) return stored;
    const round = stored.quiz.rounds.find((one) => one.id === move.id);
    if (round) return moveRoundTo(stored.quiz, round, move, workspace, env);
    const spot = questionOf(stored.quiz, move.id);
    if (isFailure(spot)) return fail(`The quiz has no round and no question with id ${shown(move.id)}. Call get_quiz for round ids and get_round for question ids.`);
    return moveQuestionTo(stored.quiz, spot, move, workspace, env);
  },
});

/** `open_in_app`: shows a quiz, a round or a question on the person's screen. */
export const openInAppTool: Tool = defineTool({
  name: "open_in_app",
  title: "Show it in the app",
  description: "Shows a quiz on the person's screen: the quiz itself, or one of its rounds, or one question in its editor. It changes nothing in the quiz. Use it after you made a quiz, or when you want the person to look at something. It is refused while a game is being played.",
  hints: CHANGES,
  properties: {
    quizId: QUIZ_ID,
    roundId: { ...ROUND_ID, description: "Show this round of the quiz. Left out: the quiz's list of rounds." },
    questionId: { ...QUESTION_ID, description: "Show this question in its editor. Left out: the round or the quiz." },
  },
  required: ["quizId"],
  run: async (input, workspace) => {
    const quizId = requiredId(input, "quizId");
    const roundId = optionalId(input, "roundId");
    const questionId = optionalId(input, "questionId");
    const refused = refusal(input);
    if (refused) return refused;
    const stored = await quizOf(workspace, quizId);
    if (isFailure(stored)) return stored;
    const spot = questionId === undefined ? undefined : questionOf(stored.quiz, questionId);
    if (isFailure(spot)) return spot;
    const place = roundId === undefined ? undefined : roundOf(stored.quiz, roundId);
    if (isFailure(place)) return place;
    if (spot && place && spot.round.id !== place.round.id) return fail("Nothing was shown: the question is not in that round. Send \"questionId\" alone, or the round it is in.");
    const inRound = spot?.round.id ?? place?.round.id;
    const isShown = await workspace.open({ quizId, ...(inRound === undefined ? {} : { roundId: inRound }), ...(questionId === undefined ? {} : { questionId }) });
    if (!isShown) return fail("Nothing was shown: the app cannot change its screen right now (a game is being played, or a window is open). The person can open it themselves.");
    return done("It is on the person's screen now.", { quizId, ...(inRound === undefined ? {} : { roundId: inRound }), ...(questionId === undefined ? {} : { questionId }) });
  },
});
