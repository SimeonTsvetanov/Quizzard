// `check_quiz` (SPEC §4c): what is missing before the quiz can be played — the same checks the creator shows as
// "Not finished" (core complete.ts, ready.ts `missingParts`), with the place and the id of every such question.
import { type Quiz, type Registries, canPlay, isSupported, missingParts, playedRounds, shootoutQuestions, tiebreakOf, unfinishedQuestions } from "@simeonts/quizzard-quiz-core";
import { QUIZ_ID, READS_USER_TEXT, defineTool } from "../define.ts";
import { quizOf } from "../find.ts";
import { refusal, requiredId } from "../input.ts";
import { RESULT_MAX, done, fitting, isFailure } from "../result.ts";
import type { JsonObject, Tool } from "../types.ts";

/** What each missing part means and which field fixes it. */
const PART_WORDS: Readonly<Record<string, string>> = {
  text: "\"text\": the question has no text (update_question `q`).",
  file: "\"file\": the question shows a file and has none (a picture: update_question `picture`; audio or video: the person adds it in the app).",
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

/** The answer's sentence: whether the quiz can be played, and what the words in `missing` mean. */
function checkText(quiz: Quiz, registries: Registries, unfinished: readonly UnfinishedOut[], shown: number, empty: number): string {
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
  return lines.join("\n");
}

/** `check_quiz`: what is missing before the quiz can be played. */
export const checkQuiz: Tool = defineTool({
  name: "check_quiz",
  title: "Check what is missing",
  description: "Says whether a quiz can be played and lists every question that is not finished, with its round, its ids and what it lacks (text, file, answer, options, the right option, accepted answers, digit, number), and the rounds without questions. Call it after you made or changed a quiz, before you tell the person it is ready.",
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
    const unfinished = fitting(all, RESULT_MAX - 4000);
    const empty = emptyRounds(quiz);
    const tiebreak = tiebreakOf(quiz, env.registries.rounds);
    const data = { canPlay: canPlay(quiz, env.registries), unfinished, emptyRounds: empty, ...(tiebreak ? { tiebreak: { roundId: tiebreak.id, playable: shootoutQuestions(tiebreak).length } } : {}) };
    return done(checkText(quiz, env.registries, all, unfinished.length, empty.length), data);
  },
});
