// `update_question` (SPEC §4c): one question's text, answer, explanation, note, own time and points, and its
// pictures by name. Everything is read and checked first; only then the core's edits run, so a refused call changes
// nothing. Texts and numbers are brought into their limits as the editor's fields do, and the answer says when.
import {
  EXPLANATION_MAX, HOST_NOTE_MAX, MAX_POINTS, MAX_SECONDS, MIN_SECONDS, POINTS_NOTE_MAX, PROMPT_MAX, type QuestionEdit, type Quiz, editQuestion, isSupported, setQuestionPoints,
  setQuestionSeconds, shapeOf,
} from "@simeonts/quizzard-quiz-core";
import type { PendingPicture } from "@simeonts/quizzard-quiz-core/draft";
import { type AnswerRead, readAnswer } from "../answer.ts";
import { CHANGES, QUESTION_ID, QUIZ_ID, defineTool } from "../define.ts";
import { type QuestionSpot, coreEnv, questionOf, quizOf, save } from "../find.ts";
import { type Input, has, numberField, refusal, requiredId, textField, wordsField } from "../input.ts";
import { draftRefusal, fitNumber, fitText, notesText } from "../issues.ts";
import { type PictureChange, readPictures } from "../pictures.ts";
import { done, fail, isFailure, kindOut } from "../result.ts";
import type { Failure, Tool, ToolEnv, ToolResult, Workspace } from "../types.ts";

/** What `clear` may name: each goes back to "none" (a time or points: back to the round's). */
const CLEARABLE = ["seconds", "points", "explanation", "note", "picture", "answerPicture"] as const;

/** The fields that change something: a call needs at least one. */
const CHANGE_FIELDS = ["q", "a", "options", "correct", "accepted", "digit", "number", "unit", "explanation", "note", "seconds", "points", "pointsNote", "picture", "answerPicture", "clear"];

/** The plain fields of a call, read and typed. */
interface Fields {
  readonly q: string | undefined;
  readonly explanation: string | undefined;
  readonly note: string | undefined;
  readonly seconds: number | undefined;
  readonly points: number | undefined;
  readonly pointsNote: string | undefined;
  readonly clear: readonly (typeof CLEARABLE)[number][];
}

/** Reads the plain fields; a wrong type is a problem on the input. */
function fieldsOf(input: Input): Fields {
  const fields = {
    q: textField(input, "q"), explanation: textField(input, "explanation"), note: textField(input, "note"), seconds: numberField(input, "seconds"),
    points: numberField(input, "points"), pointsNote: textField(input, "pointsNote"), clear: wordsField(input, "clear", CLEARABLE),
  };
  if (!CHANGE_FIELDS.some((name) => has(input, name))) input.problems.push("Give at least one field to change (q, the answer, explanation, note, seconds, points, picture…).");
  for (const name of fields.clear) if (has(input, name)) input.problems.push(`"${name}" is both set and listed in "clear": choose one.`);
  return fields;
}

/** Why the round's kind does not allow what the call asks; `undefined` when it does. */
function shapeRefusal(fields: Fields, spot: QuestionSpot, env: ToolEnv): string | undefined {
  const { round, question } = spot;
  if (!isSupported(question, env.registries)) return `Nothing was changed: the question is of a kind this version of Quizmage does not know.`;
  const shape = shapeOf(round, env.registries);
  const hasPoints = fields.points !== undefined || fields.pointsNote !== undefined || fields.clear.includes("points");
  if (shape && hasPoints) return `Nothing was changed: a "${kindOut(round.kind, env.registries.rounds)}" round fixes the points of its questions, so a question has none of its own there.`;
  const hasSeconds = fields.seconds !== undefined || fields.clear.includes("seconds");
  if (shape?.answerType === "none" && hasSeconds) return `Nothing was changed: a "${kindOut(round.kind, env.registries.rounds)}" round has one time for the whole round. Set it with update_round "seconds".`;
  const needsText = env.registries.kinds.get(question.kind)?.mediaType === null && env.registries.rounds.get(round.kind)?.statesTask !== true;
  if (fields.q === "" && needsText) return "Nothing was changed: \"q\" is empty, and a text question needs its text.";
  return undefined;
}

/** The texts of a call as the core's edit takes them, each cut to its limit (said). */
function textEdit(fields: Fields, notes: string[]): QuestionEdit {
  const text = (name: "explanation" | "note", max: number): string | undefined => {
    if (fields.clear.includes(name)) return "";
    return fields[name] === undefined ? undefined : fitText(notes, name, fields[name], max);
  };
  const explanation = text("explanation", EXPLANATION_MAX);
  const note = text("note", HOST_NOTE_MAX);
  return {
    ...(fields.q === undefined ? {} : { prompt: fitText(notes, "q", fields.q, PROMPT_MAX) }),
    ...(explanation === undefined ? {} : { explanation }),
    ...(note === undefined ? {} : { note }),
  };
}

/** The question's own time and points after the call: set, cleared or left alone. */
function withTiming(quiz: Quiz, fields: Fields, spot: QuestionSpot, notes: string[], env: ToolEnv): Quiz {
  const id = spot.question.id;
  let next = quiz;
  if (fields.clear.includes("seconds")) next = setQuestionSeconds(next, id, undefined);
  else if (fields.seconds !== undefined) next = setQuestionSeconds(next, id, fitNumber(notes, "seconds", fields.seconds, { min: MIN_SECONDS, max: MAX_SECONDS }));
  if (fields.clear.includes("points")) return setQuestionPoints(next, id, undefined, env.registries);
  if (fields.points === undefined && fields.pointsNote === undefined) return next;
  const before = spot.question.points ?? spot.round.defaults.points;
  const value = fields.points === undefined ? before.value : fitNumber(notes, "points", fields.points, { min: 0, max: MAX_POINTS });
  const note = fields.pointsNote === undefined ? (before.note ?? "") : fitText(notes, "pointsNote", fields.pointsNote, POINTS_NOTE_MAX);
  return setQuestionPoints(next, id, { value, note }, env.registries);
}

/** What was read of a call, ready to be applied. */
interface Plan {
  readonly fields: Fields;
  readonly answer: AnswerRead | undefined;
  readonly pictures: PictureChange;
}

/** Applies a checked call with the core's edits. */
function applied(quiz: Quiz, plan: Plan, spot: QuestionSpot, notes: string[], workspace: Workspace, env: ToolEnv): Quiz {
  const id = spot.question.id;
  const kinded = plan.pictures.apply(quiz, coreEnv(workspace, env));
  const edit: QuestionEdit = { ...textEdit(plan.fields, notes), ...(plan.answer?.answer ? { answer: plan.answer.answer } : {}), ...plan.pictures.edit };
  const edited = Object.keys(edit).length === 0 ? kinded : editQuestion(kinded, id, edit);
  return withTiming(edited, plan.fields, spot, notes, env);
}

/** The refusal of an answer that could not be read; `undefined` when it could (or none was sent). */
function answerRefusal(answer: AnswerRead | undefined): Failure | undefined {
  if (!answer || answer.answer) return undefined;
  return answer.refusal === undefined ? draftRefusal(answer.issues, "Fix these problems and call update_question again") : fail(`Nothing was changed: ${answer.refusal}`);
}

/** Runs the call on a quiz that was found. */
async function update(input: Input, fields: Fields, quiz: Quiz, spot: QuestionSpot, workspace: Workspace, env: ToolEnv): Promise<ToolResult> {
  const closed = shapeRefusal(fields, spot, env);
  if (closed !== undefined) return fail(closed);
  const answer = readAnswer(input.values, spot, workspace, env);
  const wrong = answerRefusal(answer);
  if (wrong) return wrong;
  const pictures = readPictures(input, fields.clear, spot, workspace, env);
  if (isFailure(pictures)) return pictures;
  const notes: string[] = [...(answer?.notes ?? [])];
  const next = applied(quiz, { fields, answer, pictures }, spot, notes, workspace, env);
  const saved = await save(workspace, next, pictures.pending);
  if (saved) return saved;
  const fetched: readonly PendingPicture[] = pictures.pending;
  return done(`The question was changed.${fetched.length === 0 ? "" : ` Pictures fetched: ${String(fetched.length)}.`}${notesText(notes)}`, { questionId: spot.question.id, roundId: spot.round.id });
}

/** `update_question`: one question's fields. */
export const updateQuestionTool: Tool = defineTool({
  name: "update_question",
  title: "Change a question",
  description: "Changes one question: only the fields you send. Its text (q), its answer in the fields of the format (a; or options with correct; accepted in a Golden pyramid; digit in a Safe; number with unit), explanation, note, its own seconds and points, and pictures named as in get_guide. `clear` takes a field back to none. Texts longer than their limit are cut and numbers brought into range; the answer says so. Audio and video files are added by the person.",
  hints: CHANGES,
  properties: {
    quizId: QUIZ_ID,
    questionId: QUESTION_ID,
    q: { type: "string", description: "The question's text, up to 500 characters." },
    a: { type: ["string", "boolean", "number"], description: "An open answer (text, up to 300 characters), or true / false for a true-or-false question." },
    options: { type: "array", items: { type: "string" }, description: "Multiple choice: 2 to 8 option texts of up to 120 characters. Send with `correct`." },
    correct: { anyOf: [{ type: "integer" }, { type: "array", items: { type: "integer" } }], description: "The number of the right option, from 1, or a list of numbers when several are right." },
    accepted: { type: "array", items: { type: "string" }, description: "Golden pyramid only: every answer that counts; question n needs at least n. Up to 60." },
    digit: { type: "integer", minimum: 0, maximum: 9, description: "Safe round only: the one digit that answers the question, 0 to 9." },
    number: { type: "number", description: "A number answer (a tiebreak question's): the right number, decimals with a dot." },
    unit: { type: "string", description: "The unit shown with a number answer (\"m\", \"years\"), up to 20 characters." },
    explanation: { type: "string", description: "Shown with the answer at the reveal, up to 700 characters." },
    note: { type: "string", description: "Only the host sees it (other answers to accept), up to 500 characters." },
    seconds: { type: "integer", description: "The question's own time, 5 to 600 seconds. To go back to the round's time, list \"seconds\" in `clear`." },
    points: { type: "integer", description: "The question's own points, 0 to 100. Not in special rounds, where points are fixed." },
    pointsNote: { type: "string", description: "How the question is scored, shown to the teams (\"1 for the band, 1 for the song\"), up to 80 characters." },
    picture: { type: ["string", "object"], description: "A picture shown with the question, named as get_guide says (a Wikipedia article title, a flag, an artwork, a Commons file)." },
    answerPicture: { type: ["string", "object"], description: "A picture shown with the answer at the reveal, named the same way." },
    clear: { type: "array", items: { type: "string", enum: [...CLEARABLE] }, description: "Fields to take back to none: seconds and points go back to the round's; a text or a picture is removed." },
  },
  required: ["quizId", "questionId"],
  run: async (input, workspace, env) => {
    const quizId = requiredId(input, "quizId");
    const questionId = requiredId(input, "questionId");
    const fields = fieldsOf(input);
    const refused = refusal(input);
    if (refused) return refused;
    const stored = await quizOf(workspace, quizId);
    if (isFailure(stored)) return stored;
    const spot = questionOf(stored.quiz, questionId);
    return isFailure(spot) ? spot : update(input, fields, stored.quiz, spot, workspace, env);
  },
});
