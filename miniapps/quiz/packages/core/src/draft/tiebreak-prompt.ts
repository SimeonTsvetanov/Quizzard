// The prompt of "Write tiebreak questions with AI" (DECISIONS 2026-12-02): only tiebreak questions, in the
// quiz's language and without pictures, as many as the person chose (the ones the quiz lacks to have 5, or
// 1–5 more) — with the quiz's tiebreak questions and rounds so far, so none is asked twice. The answer is
// `{ "questions": [...] }`, the shape "Write questions with AI" asks for, read by `tiebreakFromDraft`.
import type { Quiz } from "../model.ts";
import { playedRounds } from "../rounds/apart.ts";
import { DRAFT_EXAMPLE } from "./example.ts";
import { type QuizWishes, aboutLines, qualitySection } from "./guide.ts";
import { QUIZ_LANGUAGE_NAMES } from "./language-names.ts";
import { TIEBREAK_OWN, TIEBREAK_RULES, tiebreakSoFar } from "./guide-tiebreak.ts";
import { QUOTES_RULE, handOverSection, jsonBlock } from "./hand-over.ts";
import { quizLines } from "./quiz-lines.ts";
import { type Variety, withVariety } from "./variety.ts";

/** Questions the example shows: the format only. */
const EXAMPLE_COUNT = 2;

/** "What the person chose": the form's answers and the number of questions. */
function wishes(chosen: QuizWishes): readonly string[] {
  const count = chosen.perRound;
  const lines = [
    ...aboutLines(chosen),
    `- Language of the questions: ${QUIZ_LANGUAGE_NAMES[chosen.language]} ("${chosen.language}")`,
    `- Exactly ${String(count)} new tiebreak question${count === 1 ? "" : "s"}`,
    "- Pictures: no",
    ...(chosen.extra.trim() === "" ? [] : [`- More wishes, in the person's words: ${chosen.extra.trim()}`]),
  ];
  return [
    "## What the person chose",
    `The person already chose these in Quizmage. Do not ask about them: write the new tiebreak questions now. Talk to the person in ${QUIZ_LANGUAGE_NAMES[chosen.ui ?? chosen.language]}.`,
    lines.join("\n"),
  ];
}

/** "The format": one object with a "questions" list, its example and the tiebreak rules. */
function format(): readonly string[] {
  const example = { questions: DRAFT_EXAMPLE.tiebreak.slice(0, EXAMPLE_COUNT) };
  return [
    "## The format",
    `One JSON object with a "questions" list. Text in any language and script. ${QUOTES_RULE} Leave out anything you do not need.`,
    jsonBlock(example),
    "### Tiebreak questions",
    `Tiebreak questions are ${TIEBREAK_RULES} ${TIEBREAK_OWN} or of the tiebreak questions above, and never reuse the example's questions (the example shows the format only).`,
  ];
}

/**
 * The prompt for tiebreak questions to add to a quiz.
 * @param quiz - the quiz they are for
 * @param chosen - what the person chose in the form; `perRound` is the number of questions
 * @param variety - what Quizmage drew for this press (one angle per question, of those whose answers are numbers)
 */
export function addTiebreakPrompt(quiz: Quiz, chosen: QuizWishes, variety?: Variety): string {
  const rounds = playedRounds(quiz);
  const roundLines = rounds.length === 0 ? "It has no rounds yet." : `Its rounds — do not repeat a question of them either:\n\n${quizLines({ ...quiz, rounds }, false)}`;
  return withVariety(variety, "tiebreak", chosen.topic, (more) => `${[
    "# Add tiebreak questions to a Quizmage quiz",
    `You are writing tiebreak questions for the quiz "${quiz.name}" made in Quizmage, a free quiz app. You write only the new questions, as JSON in the format below; the person pastes them into Quizmage, which adds them to the quiz's tiebreak questions.`,
    ...wishes(chosen),
    "## The quiz so far",
    tiebreakSoFar(quiz),
    roundLines,
    ...format(),
    ...qualitySection(more),
    ...handOverSection("questions"),
  ].join("\n\n")}\n`);
}
