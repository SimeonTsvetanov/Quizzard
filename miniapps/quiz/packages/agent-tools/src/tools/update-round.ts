// `update_round` and `update_quiz` (SPEC §4c): a round's name, rules, time, points and its kind's own numbers; a
// quiz's name, language and teams. Each field goes through the core's own edit, which keeps a special round's fixed
// parts; what a kind does not have is refused with the reason, before anything changes.
import {
  MAX_POINTS, MAX_SECONDS, MAX_TEAMS, MIN_SECONDS, MIN_TEAMS, POINTS_NOTE_MAX, QUIZ_LANGUAGES, QUIZ_NAME_MAX, ROUND_NAME_MAX, ROUND_VALUE_MAX, ROUND_VALUE_MIN, RULES_MAX, type Quiz,
  type Round, applyRoundDefaults, quizLang, renameQuiz, renameRound, setQuizLanguage, setRoundDefaults, setRoundPlay, setRoundRules, setRoundValue, setTeams, shapeOf,
} from "@simeonts/quizzard-quiz-core";
import { CHANGES, QUIZ_ID, ROUND_ID, defineTool } from "../define.ts";
import { coreEnv, quizOf, roundOf, save } from "../find.ts";
import { type Input, flagField, has, numberField, refusal, requiredId, textField, wordField } from "../input.ts";
import { fitNumber, fitText, notesText } from "../issues.ts";
import { done, fail, isFailure, kindOut } from "../result.ts";
import type { Tool, ToolEnv, Workspace } from "../types.ts";

/** The whole numbers a special round may keep for itself, by the field that sets them. */
const VALUE_FIELDS = ["bonus", "first", "second"] as const;
const ROUND_FIELDS = ["name", "rules", "seconds", "points", "pointsNote", "answersTogether", "manualAdvance", "resetQuestions", ...VALUE_FIELDS];
const SECONDS = { min: MIN_SECONDS, max: MAX_SECONDS };
const ROUND_VALUE = { min: ROUND_VALUE_MIN, max: ROUND_VALUE_MAX };

/** The numbers a round's kind keeps in the round's own data (a Safe: bonus; a free game: points). */
function ownValues(round: Round, env: ToolEnv): readonly string[] {
  return Object.keys(shapeOf(round, env.registries)?.defaultData?.() ?? {});
}

/** Why the round's kind does not have what the call sets; `undefined` when it has. */
function kindRefusal(input: Input, round: Round, env: ToolEnv): string | undefined {
  const own = ownValues(round, env);
  const isSet = (name: string): boolean => has(input, name);
  const extra = VALUE_FIELDS.find((name) => isSet(name) && !own.includes(name));
  const what = own.length === 0 ? "none of these numbers" : `only: ${own.join(", ")}`;
  if (extra !== undefined) return `Nothing was changed: a "${kindOut(round.kind, env.registries.rounds)}" round has no "${extra}" (it has ${what}).`;
  const isFixed = shapeOf(round, env.registries) !== undefined;
  if (isFixed && isSet("points") && !own.includes("points")) return `Nothing was changed: a "${kindOut(round.kind, env.registries.rounds)}" round fixes its points, so "points" cannot be set (it has ${what}).`;
  if (isFixed && isSet("pointsNote")) return `Nothing was changed: a "${kindOut(round.kind, env.registries.rounds)}" round fixes its points, so it has no "pointsNote".`;
  if (isSet("name") && textField(input, "name") === "") return "Nothing was changed: \"name\" is empty, and a round needs a name.";
  return undefined;
}

/** The round's points after the call: a free round's default per question, or the number its kind keeps. */
function withPoints(quiz: Quiz, round: Round, input: Input, notes: string[], workspace: Workspace, env: ToolEnv): Quiz {
  const points = numberField(input, "points");
  const pointsNote = textField(input, "pointsNote");
  if (points === undefined && pointsNote === undefined) return quiz;
  if (points !== undefined && ownValues(round, env).includes("points")) return setRoundValue(quiz, round.id, "points", fitNumber(notes, "points", points, ROUND_VALUE), coreEnv(workspace, env));
  const before = round.defaults.points;
  const value = points === undefined ? before.value : fitNumber(notes, "points", points, { min: 0, max: MAX_POINTS });
  const note = pointsNote === undefined ? (before.note ?? "") : fitText(notes, "pointsNote", pointsNote, POINTS_NOTE_MAX);
  return setRoundDefaults(quiz, round.id, { points: { value, note } }, env.registries);
}

/** Applies a checked call with the core's edits. */
function applied(quiz: Quiz, round: Round, input: Input, notes: string[], workspace: Workspace, env: ToolEnv): Quiz {
  const { id } = round;
  let next = quiz;
  const name = textField(input, "name");
  if (name !== undefined) next = renameRound(next, id, fitText(notes, "name", name, ROUND_NAME_MAX));
  const rules = textField(input, "rules");
  if (rules !== undefined) next = setRoundRules(next, id, fitText(notes, "rules", rules, RULES_MAX));
  const seconds = numberField(input, "seconds");
  if (seconds !== undefined) next = setRoundDefaults(next, id, { seconds: fitNumber(notes, "seconds", seconds, SECONDS) }, env.registries);
  next = withPoints(next, round, input, notes, workspace, env);
  for (const key of VALUE_FIELDS) {
    const value = numberField(input, key);
    if (value !== undefined) next = setRoundValue(next, id, key, fitNumber(notes, key, value, ROUND_VALUE), coreEnv(workspace, env));
  }
  const answersTogether = flagField(input, "answersTogether");
  const manualAdvance = flagField(input, "manualAdvance");
  next = setRoundPlay(next, id, { ...(answersTogether === undefined ? {} : { answersTogether }), ...(manualAdvance === undefined ? {} : { manualAdvance }) });
  return flagField(input, "resetQuestions") === true ? applyRoundDefaults(next, id, env.registries) : next;
}

/** Reads every field once, so a wrong type is a problem before anything is looked up. */
function checkTypes(input: Input): void {
  for (const name of ["name", "rules", "pointsNote"]) textField(input, name);
  for (const name of ["seconds", "points", ...VALUE_FIELDS]) numberField(input, name);
  for (const name of ["answersTogether", "manualAdvance", "resetQuestions"]) flagField(input, name);
  if (!ROUND_FIELDS.some((name) => has(input, name))) input.problems.push("Give at least one field to change (name, rules, seconds, points…).");
}

/** `update_round`: a round's own fields. */
export const updateRoundTool: Tool = defineTool({
  name: "update_round",
  title: "Change a round",
  description: "Changes one round: only the fields you send. Its name, the rules shown before it, the time and the points its questions get unless they have their own, how its answers are shown, and a special round's own numbers (a Safe's bonus; the two prizes of a laugh round; a free game's points). A special round's fixed parts are refused with the reason. To move a round use move_item; its questions: update_question.",
  hints: CHANGES,
  properties: {
    quizId: QUIZ_ID,
    roundId: ROUND_ID,
    name: { type: "string", description: "The round's name, up to 60 characters." },
    rules: { type: "string", description: "Text shown before the round, up to 600 characters. An empty text removes it." },
    seconds: { type: "integer", description: "Time per question (a laugh or task round: for the whole round), 5 to 600 seconds." },
    points: { type: "integer", description: "Points per question of a standard round, 0 to 100. In a task round: the most a team can get, 0 to 20." },
    pointsNote: { type: "string", description: "How the round's questions are scored, shown to the teams, up to 80 characters. Standard rounds only." },
    bonus: { type: "integer", description: "Safe round only: the bonus for all five digits right, 0 to 20." },
    first: { type: "integer", description: "Laugh round only: the prize of the funniest team, 0 to 20." },
    second: { type: "integer", description: "Laugh round only: the prize of the second funniest team, 0 to 20." },
    answersTogether: { type: "boolean", description: "true: the round's answers are shown all at once; false: one slide each." },
    manualAdvance: { type: "boolean", description: "true: the host moves on by hand; false: the next question comes when the time runs out." },
    resetQuestions: { type: "boolean", description: "true: every question of the round loses its own time and points and follows the round's." },
  },
  required: ["quizId", "roundId"],
  run: async (input, workspace, env) => {
    const quizId = requiredId(input, "quizId");
    const roundId = requiredId(input, "roundId");
    checkTypes(input);
    const refused = refusal(input);
    if (refused) return refused;
    const stored = await quizOf(workspace, quizId);
    if (isFailure(stored)) return stored;
    const place = roundOf(stored.quiz, roundId);
    if (isFailure(place)) return place;
    const closed = kindRefusal(input, place.round, env);
    if (closed !== undefined) return fail(closed);
    const notes: string[] = [];
    const next = applied(stored.quiz, place.round, input, notes, workspace, env);
    if (next === stored.quiz) return done("Nothing to change: the round already has these values.", { roundId });
    const saved = await save(workspace, next);
    return saved ?? done(`The round was changed.${notesText(notes)}`, { roundId });
  },
});

/** `update_quiz`: a quiz's own fields. */
export const updateQuizTool: Tool = defineTool({
  name: "update_quiz",
  title: "Change a quiz's settings",
  description: "Changes a quiz's own settings: only the fields you send. Its name, the language it is played in (the player's words and number format; it does not translate the questions) and the number of teams a game starts with. Rounds and questions are changed with update_round and update_question.",
  hints: CHANGES,
  properties: {
    quizId: QUIZ_ID,
    name: { type: "string", description: "The quiz's name, up to 80 characters." },
    language: { type: "string", enum: [...QUIZ_LANGUAGES], description: "The language the quiz is played in: one of the codes listed." },
    teams: { type: "integer", description: "The number of teams a game starts with, 1 to 13 (1 = one team plays alone)." },
  },
  required: ["quizId"],
  run: async (input, workspace) => {
    const quizId = requiredId(input, "quizId");
    const name = textField(input, "name");
    const language = wordField(input, "language", QUIZ_LANGUAGES);
    const teams = numberField(input, "teams");
    if (name === undefined && language === undefined && teams === undefined && input.problems.length === 0) input.problems.push("Give at least one field to change: name, language or teams.");
    if (name === "") input.problems.push("\"name\" is empty, and a quiz needs a name.");
    const refused = refusal(input);
    if (refused) return refused;
    const stored = await quizOf(workspace, quizId);
    if (isFailure(stored)) return stored;
    const notes: string[] = [];
    let next = stored.quiz;
    if (name !== undefined && name !== next.name) next = renameQuiz(next, fitText(notes, "name", name, QUIZ_NAME_MAX));
    if (language !== undefined) next = setQuizLanguage(next, language);
    if (teams !== undefined && fitNumber(notes, "teams", teams, { min: MIN_TEAMS, max: MAX_TEAMS }) !== next.settings.teams) next = setTeams(next, teams);
    if (next === stored.quiz) return done(`Nothing to change: the quiz already has these values.${notesText(notes)}`, { quizId });
    const saved = await save(workspace, next);
    return saved ?? done(`The quiz was changed.${notesText(notes)}`, { quizId, language: quizLang(next.language), teams: next.settings.teams });
  },
});
