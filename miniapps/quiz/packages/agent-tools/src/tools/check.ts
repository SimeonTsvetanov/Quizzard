// `check_quiz` (SPEC §4c): what is missing before the quiz can be played — the same checks the creator shows as
// "Not finished" (core complete.ts, ready.ts `missingParts`), with the place and the id of every such question.
import { type Quiz, type Registries, canPlay, isSupported, missingParts, playedRounds, shootoutQuestions, tiebreakOf, unfinishedQuestions } from "@simeonts/quizzard-quiz-core";
import { wantedFiles } from "@simeonts/quizzard-quiz-core/wanted";
import { QUIZ_ID, READS_USER_TEXT, defineTool } from "../define.ts";
import { quizOf } from "../find.ts";
import { refusal, requiredId } from "../input.ts";
import { RESULT_MAX, done, fitting, isFailure, sizeOf } from "../result.ts";
import type { JsonObject, StoredQuiz, Tool } from "../types.ts";
import { isFetching, stateOf, waitAt } from "../view-media.ts";

/** The most characters the files a quiz waits for take in an answer: the rest is for the unfinished questions. */
const WANTED_ROOM = 7000;

/** What each missing part means and which field fixes it. */
const PART_WORDS: Readonly<Record<string, string>> = {
  text: "\"text\": the question has no text (update_question `q`).",
  file: "\"file\": the question shows a file and has none (a picture: update_question `picture`; audio or video: set_media (a free clip, or `want` to ask the person)).",
  answer: "\"answer\": no answer (update_question `a`).",
  options: "\"options\": a multiple-choice question needs 2 to 8 options, each with text (update_question `options` with `correct`).",
  correct: "\"correct\": no option is marked as right (update_question `correct`).",
  accepted: "\"accepted\": too few accepted answers — question n of a Golden pyramid needs at least n (update_question `accepted`).",
  digit: "\"digit\": a Safe question needs its digit, 0 to 9 (update_question `digit`).",
  number: "\"number\": a number question has no number (update_question `number`).",
};

/** An unfinished question as the answer lists it: its place (from 1), its ids and what it lacks. */
interface UnfinishedOut extends JsonObject {
  readonly roundId: string;
  readonly round: number;
  readonly questionId: string;
  readonly question: number;
  readonly missing: readonly string[];
}

/** Every unfinished question with its place, its ids and what it lacks. */
function unfinishedOut(quiz: Quiz, registries: Registries): readonly UnfinishedOut[] {
  return unfinishedQuestions(quiz, registries).map((one) => {
    const parts = missingParts(one.question);
    // Finished by its answer type, not by its round's rule for its place: a pyramid's question n with fewer than n answers.
    const missing = parts.length > 0 || !isSupported(one.question, registries) ? parts : ["accepted"];
    return { roundId: one.round.id, round: one.roundIndex + 1, questionId: one.question.id, question: one.index + 1, missing };
  });
}

/** The rounds that have no question at all, by id and position. */
function emptyRounds(quiz: Quiz): readonly JsonObject[] {
  return quiz.rounds.flatMap((round, index) => (round.questions.length === 0 ? [{ roundId: round.id, round: index + 1 }] : []));
}

/** Every file the quiz waits for, with its question's place and ids and how it stands. */
function wantedOut({ quiz, clipWaits }: Pick<StoredQuiz, "quiz" | "clipWaits">, registries: Registries): readonly JsonObject[] {
  return wantedFiles(quiz, registries).map(({ roundId, roundIndex, questionId, index, place, wanted }) => ({
    roundId, round: roundIndex + 1, questionId, question: index + 1, ...(place === "answer" ? { place } : {}), type: wanted.type, what: wanted.what, state: stateOf(wanted, waitAt(clipWaits, questionId, place)),
  }));
}

/** The sentences about those files: what the person must do, and what comes by itself. */
function wantedText({ quiz, clipWaits }: Pick<StoredQuiz, "quiz" | "clipWaits">, registries: Registries): readonly string[] {
  const all = wantedFiles(quiz, registries);
  const free = all.filter(({ wanted }) => isFetching(wanted));
  // Only what is really on its way is "being fetched": the rest waits, and each file's `state` says for what.
  const waiting = free.filter(({ questionId, place }) => waitAt(clipWaits, questionId, place) !== undefined).length;
  const fetching = free.length - waiting;
  const own = all.length - free.length;
  return [
    ...(own === 0 ? [] : [`Files the person still has to add: ${String(own)} — tell them to open the quiz in Quizmage and press “Add files”.`]),
    ...(fetching === 0 ? [] : [`Free clips being fetched: ${String(fetching)}.`]),
    ...(waiting === 0 ? [] : [`Free clips that are not being fetched right now: ${String(waiting)} — \`state\` says what each waits for.`]),
  ];
}

/** The answer's sentence: whether the quiz can be played, and what the words in `missing` mean. */
function checkText(stored: Pick<StoredQuiz, "quiz" | "clipWaits">, registries: Registries, unfinished: readonly UnfinishedOut[], shown: number, empty: number): string {
  const { quiz } = stored;
  const played = playedRounds(quiz, registries.rounds).length;
  const lines: string[] = [];
  if (played === 0) lines.push("The quiz has no rounds yet: add one with add_round.");
  else if (!canPlay(quiz, registries)) lines.push("The quiz cannot be played yet: it has no finished question.");
  else if (unfinished.length === 0 && empty === 0) lines.push("Every question is finished: the quiz is ready to be played.");
  else lines.push("The quiz can be played, but not all of it is finished.");
  if (unfinished.length > 0) lines.push(`Questions not finished: ${String(unfinished.length)}${shown < unfinished.length ? ` (the first ${String(shown)} are listed: the answer was full)` : ""}.`);
  if (empty > 0) lines.push(`Rounds without questions: ${String(empty)} (add_questions, or remove_item).`);
  const parts = new Set(unfinished.flatMap((one) => one.missing));
  for (const [part, words] of Object.entries(PART_WORDS)) if (parts.has(part)) lines.push(`- ${words}`);
  lines.push(...wantedText(stored, registries));
  return lines.join("\n");
}

/** `check_quiz`: what is missing before the quiz can be played. */
export const checkQuiz: Tool = defineTool({
  name: "check_quiz",
  title: "Check what is missing",
  description: "Says whether a quiz can be played and lists every question that is not finished, with its round, its ids and what it lacks (text, file, answer, options, the right option, accepted answers, digit, number), the files the person still has to add, and the rounds without questions. Call it after you made or changed a quiz, before you tell the person it is ready.",
  // Its ids and kinds come from the stored quiz, which may be a file somebody else wrote (SPEC R6).
  hints: READS_USER_TEXT,
  properties: { quizId: QUIZ_ID },
  required: ["quizId"],
  run: async (input, workspace, env) => {
    const quizId = requiredId(input, "quizId");
    const refused = refusal(input);
    if (refused) return refused;
    const stored = await quizOf(workspace, quizId);
    if (isFailure(stored)) return stored;
    const { quiz } = stored;
    const all = unfinishedOut(quiz, env.registries);
    const wanted = fitting(wantedOut(stored, env.registries), WANTED_ROOM);
    const unfinished = fitting(all, RESULT_MAX - 4000 - (wanted.length === 0 ? 0 : sizeOf(wanted)));
    const empty = emptyRounds(quiz);
    const tiebreak = tiebreakOf(quiz, env.registries.rounds);
    const data = { canPlay: canPlay(quiz, env.registries), unfinished, emptyRounds: empty, ...(wanted.length === 0 ? {} : { wanted }), ...(tiebreak ? { tiebreak: { roundId: tiebreak.id, playable: shootoutQuestions(tiebreak).length } } : {}) };
    return done(checkText(stored, env.registries, all, unfinished.length, empty.length), data);
  },
});
