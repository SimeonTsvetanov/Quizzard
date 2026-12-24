// The tools that take the draft format (SPEC §4c): a whole quiz, one round, questions for a round. They read it with
// the same code "Make a quiz with AI" reads a pasted draft with (core `./draft`), so the limits, the special rounds'
// shapes and the problem sentences are the same ones — and add what was read with the core's own edits.
import { type Quiz, type Round, changeRound, fillTiebreak, insertRound, isApart, renameRound, shapeOf, tiebreakOf } from "@simeonts/quizzard-quiz-core";
import { type DraftOptions, type PendingClip, type PendingPicture, fromDraft, isRoundChoice, namesClips, questionsFromDraft, roundFromDraft, tiebreakFromDraft } from "@simeonts/quizzard-quiz-core/draft";
import { wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import { CHANGES, QUIZ_ID, ROUND_ID, defaultToolEnv, defineTool } from "../define.ts";
import { coreEnv, outcomeFailure, quizOf, roundOf, save } from "../find.ts";
import { type Input, type Raw, isRaw, openInput, refusal, requiredId } from "../input.ts";
import { draftRefusal, fixedNote, issueLines, notesText } from "../issues.ts";
import { done, fail, idOut, isFailure, kindOut, oversized, shown } from "../result.ts";
import type { Failure, JsonObject, Tool, ToolEnv, ToolResult, Workspace } from "../types.ts";
import { isFetching } from "../view-media.ts";

/** What reading a draft needs of the app's side: the time, new ids, the app's language and the names for what was left out. */
export type DraftSide = Pick<Workspace, "now" | "ids" | "language" | "names">;

/**
 * The words a draft reading uses for what the assistant left out.
 * @param side - gives the time, the app's language and the names
 */
export function draftOptions(side: Pick<Workspace, "now" | "language" | "names">): DraftOptions {
  return { now: side.now(), language: side.language, quizName: side.names.quiz, roundName: (number) => side.names.round(number) };
}

/** A round as an answer names it after a change: its id, type and questions' ids. */
function roundMade(round: Round, position: number): JsonObject {
  return { roundId: round.id, position, type: round.kind, questionIds: round.questions.map((question) => question.id) };
}

/** How many pictures are fetched, as the end of a sentence. */
function picturesText(pictures: readonly PendingPicture[]): string {
  return pictures.length === 0 ? "" : ` Pictures fetched: ${String(pictures.length)}.`;
}

/** Whose turn it is for the audio and video files just asked for, as the end of a sentence: nothing is waited for here. */
function clipsText(clips: readonly PendingClip[]): string {
  const free = clips.filter(({ wanted }) => isFetching(wanted)).length;
  const own = clips.length - free;
  return `${own === 0 ? "" : ` Files the person must add: ${String(own)}.`}${free === 0 ? "" : ` Free clips being fetched: ${String(free)}; check_quiz says which arrived.`}`;
}

/** The quiz with its tiebreak named in its own language (the reading names it in English). */
async function withTiebreakName(quiz: Quiz, workspace: Pick<Workspace, "names">, env: ToolEnv): Promise<Quiz> {
  const tiebreak = tiebreakOf(quiz, env.registries.rounds);
  return tiebreak ? renameRound(quiz, tiebreak.id, await workspace.names.tiebreak(quiz.language)) : quiz;
}

/** A new quiz as `create_quiz` read it: ready to keep, with the pictures to fetch first. */
export interface NewQuiz {
  readonly quiz: Quiz;
  readonly pictures: readonly PendingPicture[];
  /** The audio and video files its questions wait for; one with `wanted.free` is fetched after the quiz is kept. */
  readonly clips: readonly PendingClip[];
  /** How many questions it has, the tiebreak's included. */
  readonly questions: number;
  /** What the reading set right by itself, as the end of an answer ("" when nothing). */
  readonly notes: string;
}

const CREATE_PROPERTIES = { quiz: { type: "object", additionalProperties: true, description: "The whole quiz in the format of get_guide: an object with name, language, teams, rounds and tiebreak." } } as const;
const CREATE_REQUIRED = ["quiz"] as const;

/** Reads an opened `create_quiz` input into a quiz, or the refusal an assistant can act on. Keeps nothing. */
async function newQuizOf(input: Input, side: DraftSide, env: ToolEnv): Promise<NewQuiz | Failure> {
  const refused = refusal(input);
  if (refused) return refused;
  const read = fromDraft(input.values["quiz"], draftOptions(side), coreEnv(side, env));
  const wrong = draftRefusal(read.issues, "Fix these problems and call create_quiz again with the whole quiz");
  if (wrong || !read.quiz) return wrong ?? fail("Nothing was made: the quiz could not be read.");
  const quiz = await withTiebreakName(read.quiz, side, env);
  const questions = quiz.rounds.reduce((sum, round) => sum + round.questions.length, 0);
  return { quiz, pictures: read.pictures, clips: read.clips, questions, notes: notesText(issueLines(read.issues, "fixed")) };
}

/**
 * Reads what an assistant sent to `create_quiz` — the whole check the tool itself does, and nothing kept: the size,
 * the fields, the draft format with its limits and its problem sentences. The relay asks this for a quiz made while
 * the app is closed (SPEC §4d), and the app asks it again for that quiz before it keeps it.
 * @param input - what the assistant sent (anything)
 * @param side - the time, new ids, the language and the names
 * @param env - the registries; the app's shared ones when left out
 */
export async function readNewQuiz(input: unknown, side: DraftSide, env: ToolEnv = defaultToolEnv): Promise<NewQuiz | Failure> {
  return oversized(input) ?? (await newQuizOf(openInput(input, { type: "object", properties: CREATE_PROPERTIES, required: CREATE_REQUIRED, additionalProperties: false }), side, env));
}

/**
 * Whether what an assistant sent to `create_quiz` names audio or video, readable or not: asked before the reading by
 * the relay (an app that would drop them) and after it by the inbox (a quiz nobody can send again).
 * @param input - what the assistant sent
 */
export function asksForClips(input: unknown): input is { readonly quiz: unknown } {
  return isRaw(input) && namesClips(input["quiz"]);
}

/** `create_quiz`: a whole quiz from the draft format. */
export const createQuizTool: Tool = defineTool({
  name: "create_quiz",
  title: "Make a quiz",
  description: "Makes a new quiz from one object in the format of get_guide: name, language, teams, rounds with their questions, and tiebreak questions. Nothing is made when the format has a problem: the answer lists every problem with its place, so fix them and send the whole quiz again. Returns the new quiz's id and its rounds' ids. Call get_guide first.",
  hints: CHANGES,
  properties: CREATE_PROPERTIES,
  required: CREATE_REQUIRED,
  run: async (input, workspace, env) => {
    const read = await newQuizOf(input, workspace, env);
    if (isFailure(read)) return read;
    const { quiz } = read;
    const kept = outcomeFailure(await workspace.create(quiz, read.pictures));
    if (kept) return kept;
    const text = `The quiz was made: ${String(quiz.rounds.length)} rounds, ${String(read.questions)} questions.${picturesText(read.pictures)}${clipsText(read.clips)} It is in the person's list; open_in_app shows it on their screen.`;
    return done(`${text}${read.notes}`, { quizId: quiz.id, rounds: quiz.rounds.map((round, index) => roundMade(round, index + 1)) });
  },
});

/** The type a draft round says it is: a missing or empty one is a standard round. */
function typeOf(round: Raw): string {
  const type = round["type"];
  return typeof type === "string" && type.trim() !== "" ? type.trim() : "standard";
}

/** Adds the quiz's tiebreak from a draft round of type "tiebreak" (its questions hold `q` and `number`). */
async function addTiebreakRound(quiz: Quiz, draft: Raw, workspace: Workspace, env: ToolEnv): Promise<ToolResult> {
  const has = tiebreakOf(quiz, env.registries.rounds);
  if (has) return fail(`Nothing was changed: the quiz already has its tiebreak (round id ${shown(idOut(has.id))}), and a quiz has only one. Add questions to it with add_questions.`);
  const core = coreEnv(workspace, env);
  const read = tiebreakFromDraft({ questions: draft["questions"] }, quiz, core);
  const wrong = draftRefusal(read.issues, "Fix these problems and call add_round again", true);
  if (wrong || !read.questions) return wrong ?? fail("Nothing was changed: the tiebreak questions could not be read.");
  const given = typeof draft["name"] === "string" ? draft["name"].trim() : "";
  const next = fillTiebreak(quiz, read.questions, given === "" ? await workspace.names.tiebreak(quiz.language) : given, core);
  const made = tiebreakOf(next, env.registries.rounds);
  if (!made) return fail("Nothing was changed: this version of Quizmage has no tiebreak.");
  const saved = await save(workspace, next);
  if (saved) return saved;
  return done(`The tiebreak was added with ${String(made.questions.length)} questions; it is played only when teams share first place.${notesText(issueLines(read.issues, "fixed"))}`, roundMade(made, next.rounds.indexOf(made) + 1));
}

/** `add_round`: one round of any kind from the draft format. */
export const addRoundTool: Tool = defineTool({
  name: "add_round",
  title: "Add a round",
  description: "Adds one round to a quiz, after its last played round, from one round object in the format of get_guide: type standard, pyramid, safe, laugh or task (or tiebreak, when the quiz has none), its name and its questions. A special round must have exactly the shape its type asks for. Nothing is added when there is a problem or the quiz is full: the answer says which. Returns the round's id and its questions' ids.",
  hints: CHANGES,
  properties: { quizId: QUIZ_ID, round: { type: "object", additionalProperties: true, description: "One round in the format of get_guide: an object with type, name and questions (or text, for a round without questions)." } },
  required: ["quizId", "round"],
  run: async (input, workspace, env) => {
    const quizId = requiredId(input, "quizId");
    const draft = input.values["round"];
    if (draft !== undefined && !isRaw(draft)) input.problems.push("\"round\" must be one round object in the format of get_guide, with \"type\", \"name\" and \"questions\".");
    const refused = refusal(input);
    if (refused || !isRaw(draft)) return refused ?? fail("Nothing was done: \"round\" is required.");
    const stored = await quizOf(workspace, quizId);
    if (isFailure(stored)) return stored;
    const type = typeOf(draft);
    if (env.registries.rounds.get(type)?.apart === true) return addTiebreakRound(stored.quiz, draft, workspace, env);
    if (!isRoundChoice(type)) return fail(`Nothing was changed. Fix this and call add_round again:\n${fixedNote("round.type", "unknown-round-type", { type, allowed: "standard, pyramid, safe, laugh, task" })}`);
    const read = roundFromDraft({ rounds: [draft] }, stored.quiz, { kind: type, tiebreak: 0 }, draftOptions(workspace), coreEnv(workspace, env));
    const wrong = draftRefusal(read.issues, "Fix these problems and call add_round again");
    if (wrong || !read.round) return wrong ?? fail("Nothing was changed: the round could not be read.");
    const next = insertRound(stored.quiz, read.round, env.registries);
    const saved = await save(workspace, next, read.pictures);
    if (saved) return saved;
    const position = next.rounds.indexOf(read.round) + 1;
    return done(`The round was added at position ${String(position)} with ${String(read.round.questions.length)} questions.${picturesText(read.pictures)}${clipsText(read.clips)}${notesText(issueLines(read.issues, "fixed"))}`, roundMade(read.round, position));
  },
});

/** Why no question can be added to a round by its kind; `undefined` for a round that takes them. */
function closedRound(round: Round, env: ToolEnv): string | undefined {
  if (!env.registries.rounds.has(round.kind)) return `Nothing was changed: the round is of a type this version of Quizmage does not know, so its questions cannot be changed here.`;
  const shape = shapeOf(round, env.registries);
  if (!shape) return undefined;
  return `Nothing was changed: a "${kindOut(round.kind, env.registries.rounds)}" round has a fixed shape — exactly ${String(shape.count)} ${shape.count === 1 ? "question" : "questions"} — so none can be added. Change the ones it has with update_question.`;
}

/** The questions an assistant wrote, read for a round: a tiebreak's with a number each, any other round's with a standard answer. */
function readQuestions(quiz: Quiz, round: Round, list: unknown, workspace: Workspace, env: ToolEnv): { readonly next?: Quiz; readonly issues: ReturnType<typeof questionsFromDraft>["issues"]; readonly pictures: readonly PendingPicture[]; readonly clips: readonly PendingClip[]; readonly ids: readonly string[] } {
  const core = coreEnv(workspace, env);
  if (isApart(round, env.registries.rounds)) {
    const read = tiebreakFromDraft({ questions: list }, quiz, core);
    const made = read.questions ?? [];
    return { ...(read.questions ? { next: fillTiebreak(quiz, made, round.name, core) } : {}), issues: read.issues, pictures: [], clips: [], ids: made.map((question) => question.id) };
  }
  const read = questionsFromDraft({ questions: list }, round, core, wantedFiles(quiz, env.registries).length);
  const made = read.questions ?? [];
  const next = changeRound(quiz, round.id, (one) => ({ ...one, questions: [...one.questions, ...made] }));
  return { ...(read.questions ? { next } : {}), issues: read.issues, pictures: read.pictures, clips: read.clips, ids: made.map((question) => question.id) };
}

/** `add_questions`: questions into a round. */
export const addQuestionsTool: Tool = defineTool({
  name: "add_questions",
  title: "Add questions to a round",
  description: "Adds questions at the end of a standard round, or to the tiebreak, from a list in the format of get_guide: each with q and its answer (a, or options with correct; a tiebreak question: q and number). A round holds at most 50. Special rounds (pyramid, safe, laugh, task) have a fixed number of questions and take none. Nothing is added when one question has a problem: the answer lists them. Returns the new questions' ids.",
  hints: CHANGES,
  properties: { quizId: QUIZ_ID, roundId: ROUND_ID, questions: { type: "array", items: { type: "object", additionalProperties: true }, minItems: 1, description: "The new questions in the format of get_guide: a list of objects with q and the answer." } },
  required: ["quizId", "roundId", "questions"],
  run: async (input, workspace, env) => {
    const quizId = requiredId(input, "quizId");
    const roundId = requiredId(input, "roundId");
    const list = input.values["questions"];
    if (list !== undefined && !Array.isArray(list)) input.problems.push("\"questions\" must be a list of question objects in the format of get_guide.");
    const refused = refusal(input);
    if (refused) return refused;
    const stored = await quizOf(workspace, quizId);
    if (isFailure(stored)) return stored;
    const place = roundOf(stored.quiz, roundId);
    if (isFailure(place)) return place;
    const closed = closedRound(place.round, env);
    if (closed !== undefined) return fail(closed);
    const read = readQuestions(stored.quiz, place.round, list, workspace, env);
    const wrong = draftRefusal(read.issues, "Fix these problems and call add_questions again with ALL the new questions", true);
    if (wrong || !read.next) return wrong ?? fail("Nothing was changed: the questions could not be read.");
    const saved = await save(workspace, read.next, read.pictures);
    if (saved) return saved;
    const count = read.next.rounds[place.index]?.questions.length ?? 0;
    return done(`Questions added: ${String(read.ids.length)}; the round now has ${String(count)}.${picturesText(read.pictures)}${clipsText(read.clips)}${notesText(issueLines(read.issues, "fixed"))}`, { roundId, questionIds: read.ids });
  },
});
