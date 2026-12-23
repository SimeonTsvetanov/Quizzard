// A question's new answer, as `update_question` takes it: the same fields the draft format writes an answer in, read
// by the draft's own readers (core `./draft`) — so "correct" may be a number, a letter or a list, a pyramid's
// "accepted" must be long enough for its place, and every problem comes back in the draft's words. The readers work
// on whole rounds and lists, so the one answer is read inside a throwaway round and taken out again.
import {
  type Answer, NUMBER_DECIMALS, NUMBER_MAX_ABS, NUMBER_UNIT_MAX, type Round, type RoundShape, createQuiz, freeAnswerTypes, isApart, isChoiceAnswer, isNumberAnswer, normalizeNumber,
  sequentialIds, shapeOf,
} from "@simeonts/quizzard-quiz-core";
import { type DraftIssue, isRoundChoice, questionsFromDraft, roundFromDraft } from "@simeonts/quizzard-quiz-core/draft";
import { type QuestionSpot, coreEnv } from "./find.ts";
import type { Raw } from "./input.ts";
import { fitText, fixedNote } from "./issues.ts";
import { kindOut } from "./result.ts";
import type { ToolEnv, Workspace } from "./types.ts";

/** The fields of `update_question` that say the answer. */
export const ANSWER_FIELDS = ["a", "options", "correct", "accepted", "digit", "number", "unit"] as const;

/** What reading an answer gave: the answer, or why there is none — a sentence of the tool's, or the draft's issues. */
export interface AnswerRead {
  readonly answer?: Answer;
  readonly refusal?: string;
  readonly issues: readonly DraftIssue[];
  /** What was put right while reading, as lines. */
  readonly notes: readonly string[];
}

const ONE_ANSWER = "Give one answer: \"a\" (a text, or true / false), or \"options\" with \"correct\", or \"number\" (with \"unit\").";

/** A refusal in the tool's own words. */
const refused = (refusal: string): AnswerRead => ({ refusal, issues: [], notes: [] });

/** The answer fields that were given (`null` is not). */
function givenOf(values: Raw): Raw {
  return Object.fromEntries(ANSWER_FIELDS.flatMap((name) => (values[name] === undefined || values[name] === null ? [] : [[name, values[name]]])));
}

/** An issue of the throwaway reading, moved to where the question really is: its field as the path, its round and number. */
function placed(issue: DraftIssue, spot: QuestionSpot): DraftIssue {
  const field = issue.path.replace(/^.*?questions\[\d+\]\.?/, "");
  return { ...issue, path: field === "" ? "question" : field, values: { ...issue.values, round: spot.roundIndex + 1, question: spot.index + 1 } };
}

/** The result of a throwaway reading: the answer when nothing stopped it, the issues of this question, the rest as notes. */
function readOf(answer: Answer | undefined, issues: readonly DraftIssue[], spot: QuestionSpot): AnswerRead {
  const mine = issues.map((issue) => placed(issue, spot));
  const errors = mine.filter((issue) => issue.level === "error");
  const notes = mine.filter((issue) => issue.level === "fixed").map((issue) => fixedNote(issue.path, issue.code, issue.values));
  if (errors.length > 0 || !answer) return { issues: errors, notes, ...(errors.length === 0 ? { refusal: "The answer could not be read." } : {}) };
  return { answer, issues: [], notes };
}

/** A special round's answer (a pyramid's list, a Safe's digit): read as that round's question at its place. */
function shapedAnswer(given: Raw, spot: QuestionSpot, shape: RoundShape, env: ToolEnv): AnswerRead {
  const { round, index } = spot;
  if (shape.answerType !== "list" && shape.answerType !== "digit") return refused("This question's answer cannot be changed here.");
  const field = shape.answerType === "list" ? "accepted" : "digit";
  const others = Object.keys(given).filter((name) => name !== field);
  if (others.length > 0 || given[field] === undefined) return refused(`A question of a "${kindOut(round.kind, env.registries.rounds)}" round is answered with "${field}" only${others.length > 0 ? `, not with "${others.join("\", \"")}"` : ""}.`);
  if (!isRoundChoice(round.kind) || index >= shape.count) return refused("This question's answer cannot be changed here.");
  const filler = field === "accepted" ? { q: "x", accepted: Array.from({ length: shape.count }, (_unused, place) => `x${String(place)}`) } : { q: "x", digit: 0 };
  const questions = Array.from({ length: shape.count }, (_unused, place) => (place === index ? { q: "x", [field]: given[field] } : filler));
  const scratch = { ids: sequentialIds("scratch"), registries: env.registries };
  const blank = createQuiz({ name: "", language: "en", now: "" }, scratch);
  const read = roundFromDraft({ rounds: [{ type: round.kind, name: "x", questions }] }, blank, { kind: round.kind, tiebreak: 0 }, { now: "", language: "en", quizName: "", roundName: () => "x" }, scratch);
  const mine = read.issues.filter((issue) => issue.path.startsWith(`rounds[0].questions[${String(index)}]`));
  return readOf(read.round?.questions[index]?.answer, mine, spot);
}

/** A number answer: the number brought into range and to 3 decimals (said), and its unit. */
function numberAnswer(given: Raw, spot: QuestionSpot): AnswerRead {
  if (given["a"] !== undefined || given["options"] !== undefined || given["correct"] !== undefined) return refused(ONE_ANSWER);
  const current = spot.question.answer;
  const before = isNumberAnswer(current) ? current : undefined;
  const sent = given["number"] ?? before?.value;
  if (sent === undefined) return refused("\"unit\" goes with \"number\": this question's answer is not a number. Send \"number\" too.");
  if (typeof sent !== "number" || !Number.isFinite(sent)) return refused("\"number\" must be one JSON number, with a dot for decimals and without quotes (1989, 8848.86).");
  const notes: string[] = [];
  const value = normalizeNumber(sent);
  if (value !== sent) notes.push(fixedNote("number", "number-out-of-range", { value: sent, min: -NUMBER_MAX_ABS, max: NUMBER_MAX_ABS, decimals: NUMBER_DECIMALS, used: value }));
  if (given["unit"] !== undefined && typeof given["unit"] !== "string") return refused("\"unit\" must be a text (\"m\", \"km\", \"years\").");
  const unit = typeof given["unit"] === "string" ? fitText(notes, "unit", given["unit"].trim(), NUMBER_UNIT_MAX) : (before?.unit ?? "");
  return { answer: { type: "number", value, ...(unit === "" ? {} : { unit }) }, issues: [], notes };
}

/** A free round's answer (open, true / false, multiple choice): read as a question to add to a standard round. */
function freeAnswer(given: Raw, spot: QuestionSpot, workspace: Workspace, env: ToolEnv): AnswerRead {
  const current = spot.question.answer;
  const kept = given["correct"] !== undefined && isChoiceAnswer(current) ? current.options.map((option) => option.text) : undefined;
  const options = given["options"] ?? kept;
  if (given["correct"] !== undefined && options === undefined) return refused("\"correct\" marks the right option of a multiple-choice question, and this question is not one. Send \"options\" together with \"correct\".");
  if (given["a"] !== undefined && options !== undefined) return refused(ONE_ANSWER);
  const draft = options === undefined ? { q: "x", a: given["a"] } : { q: "x", options, correct: given["correct"] };
  // Read as for a free round with room, whatever this round is (the tiebreak, a kind from a newer version).
  const free = env.registries.rounds.list().find((kind) => kind.shape === undefined && kind.apart !== true);
  const target: Round = { ...spot.round, kind: free?.id ?? spot.round.kind, questions: [] };
  const read = questionsFromDraft({ questions: [draft] }, target, coreEnv(workspace, env));
  return readOf(read.questions?.[0]?.answer, read.issues, spot);
}

/** The reading of a round whose questions are free: a number, or an answer of a standard round. */
function openRoundAnswer(given: Raw, spot: QuestionSpot, workspace: Workspace, env: ToolEnv): AnswerRead {
  if (given["accepted"] !== undefined || given["digit"] !== undefined) return refused("\"accepted\" belongs to a Golden pyramid round and \"digit\" to a Safe round. This round's questions take \"a\", \"options\" with \"correct\", or \"number\".");
  // In the tiebreak a bare number is the number to come closest to, as in the draft format.
  const isBareNumber = isApart(spot.round, env.registries.rounds) && typeof given["a"] === "number" && given["number"] === undefined;
  const fields = isBareNumber ? { ...Object.fromEntries(Object.entries(given).filter(([name]) => name !== "a")), number: given["a"] } : given;
  return fields["number"] !== undefined || fields["unit"] !== undefined ? numberAnswer(fields, spot) : freeAnswer(fields, spot, workspace, env);
}

/**
 * Reads the answer fields of an `update_question` call for the question they are for.
 * @param values - the call's input
 * @param spot - the question and its round
 * @param workspace - gives the ids of new options
 * @param env - the registries
 * @returns `undefined` when the call names no answer field
 */
export function readAnswer(values: Raw, spot: QuestionSpot, workspace: Workspace, env: ToolEnv): AnswerRead | undefined {
  const given = givenOf(values);
  if (Object.keys(given).length === 0) return undefined;
  const shape = shapeOf(spot.round, env.registries);
  if (shape?.answerType === "none") return refused(`A "${kindOut(spot.round.kind, env.registries.rounds)}" round has no answers: its one question is the task the teams do. Change its text with "q".`);
  const read = shape ? shapedAnswer(given, spot, shape, env) : openRoundAnswer(given, spot, workspace, env);
  const { answer } = read;
  if (!answer) return read;
  const allowed = shape ? [shape.answerType] : freeAnswerTypes(env.registries);
  const isValid = allowed.includes(answer.type) && env.registries.answers.get(answer.type)?.schema.safeParse(answer).success === true;
  return isValid ? read : refused("This answer cannot be kept in this round.");
}
