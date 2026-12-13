// The prompt of "Add a round with AI" (DECISIONS 2026-12-13): ONE round of the kind the person chose, for the quiz as it
// is (no question twice), and the new tiebreak questions it brings every time, as the list's last item. Built from the
// sections of the whole quiz's prompt (guide.ts), so it promises nothing the reader refuses; the round's time and own
// numbers are put on it in code (round-choice.ts), so the prompt names them only as the frame the round is written for.
// No audio, no video: an assistant names pictures only, and only where a round shows them.
import type { Quiz } from "../model.ts";
import { playedRounds } from "../rounds/apart.ts";
import { PYRAMID_QUESTIONS } from "../rounds/pyramid.ts";
import { SAFE_QUESTIONS } from "../rounds/safe.ts";
import { tiebreakAsk } from "./tiebreak-top-up.ts";
import * as limits from "../limits.ts";
import { DRAFT_EXAMPLE } from "./example.ts";
import { type QuizWishes, SPECIAL_SECTIONS, aboutLines, answersWords, choiceLines, chosenSection, everyRoundSection, qualitySection, questionSections } from "./guide.ts";
import { pictureSection } from "./guide-pictures.ts";
import { roundTiebreakSection, tiebreakWishForRound } from "./guide-tiebreak.ts";
import { QUOTES_RULE, handOverSection, jsonBlock } from "./hand-over.ts";
import { quizLines } from "./quiz-lines.ts";
import type { RoundChoice, RoundSettings } from "./round-choice.ts";
import { type Variety, withVariety } from "./variety.ts";

/** What the person chose for the new round: what it is about and for whom, its kind with its settings, pictures, their own words. */
export interface RoundWishes extends Pick<QuizWishes, "topic" | "audience" | "difficulty" | "language" | "answers" | "pictures" | "extra" | "ui"> {
  readonly round: RoundSettings;
}

/** Questions of a special round the example shows: the format only — its section says how many it has. */
const EXAMPLE_QUESTIONS = 2;

/** The standard round's section: its questions only — their time and points are the person's (DECISIONS 2026-12-13). */
const STANDARD_SECTION: readonly string[] = [
  "### Round type `standard`",
  "Its questions, in any mix of the kinds of answer chosen. No `seconds` or `points`, on the round or on a question: Quizmage gives every question the time and points the person chose.",
];

/** A free game as the draft writes it (the whole quiz's example has none). */
const TASK_EXAMPLE = { type: "task", name: "Free game", text: "Draw the quizmaster with your eyes closed.", seconds: 180, points: 3 } as const;

/**
 * Whether a round of a kind shows pictures: a standard round's questions and a Safe's (a Golden pyramid shows its
 * four as text on one screen; the rounds without questions show none).
 * @param kind - the kind of round
 */
export function roundTakesPictures(kind: RoundChoice): boolean {
  return kind === "standard" || kind === "safe";
}

/** The example round of a kind: a standard round of one question per kind of answer, a special round with two questions. */
function exampleRound(kind: RoundChoice): object {
  const [standard, ...others] = DRAFT_EXAMPLE.rounds;
  if (kind === "standard") {
    // No time or points on it: Quizmage gives every question the ones the person chose.
    const [open, , choice, trueFalse] = standard.questions;
    return { type: standard.type, name: standard.name, questions: [open, choice, trueFalse] };
  }
  if (kind === "task") return TASK_EXAMPLE;
  const round = others.find((one) => one.type === kind) ?? TASK_EXAMPLE;
  return "questions" in round ? { ...round, questions: round.questions.slice(0, EXAMPLE_QUESTIONS) } : round;
}

/** Minutes as the prompt says them ("3 minutes", "1.5 minutes"). */
function minutes(seconds: number): string {
  const value = Math.round((seconds / 60) * 10) / 10;
  return `${String(value)} minute${value === 1 ? "" : "s"}`;
}

/** The line that says which round to write, with the frame its settings give it. */
function roundLine(settings: RoundSettings, answers: string): string {
  switch (settings.kind) {
    case "standard":
      return `- The round: ONE standard round of ${String(settings.questions)} questions; answers: ${answers}. Quizmage gives each question ${String(settings.seconds)} seconds and ${String(settings.points)} point${settings.points === 1 ? "" : "s"}.`;
    case "pyramid":
      return `- The round: ONE Golden pyramid (type \`pyramid\`): exactly ${String(PYRAMID_QUESTIONS)} questions, question n asks for n answers. Quizmage gives each question ${String(settings.seconds)} seconds.`;
    case "safe":
      return `- The round: ONE Safe (type \`safe\`): exactly ${String(SAFE_QUESTIONS)} questions, each answered by one digit. Quizmage gives each question ${String(settings.seconds)} seconds and a bonus of ${String(settings.bonus)}.`;
    case "laugh":
      return `- The round: ONE Make the quizmaster laugh round (type \`laugh\`): the teams get ${minutes(settings.seconds)} to think up a joke; its \`text\` may give the jokes a theme from the topic.`;
    case "task":
      return `- The round: ONE free game (type \`task\`): a task the teams do in ${minutes(settings.seconds)}, for up to ${String(settings.points)} points; write it in \`text\`.`;
    default:
      return settings satisfies never;
  }
}

/** "What the person chose": the topic, the one round, the tiebreak questions, pictures and their words. */
function roundWishLines(wishes: RoundWishes, tiebreak: number, hasPictures: boolean): readonly string[] {
  const middle = [roundLine(wishes.round, answersWords(wishes.answers)), "- Write no other round.", ...(tiebreak > 0 ? [tiebreakWishForRound(tiebreak)] : [])];
  const hasQuestions = wishes.round.kind !== "laugh" && wishes.round.kind !== "task";
  return [...aboutLines(wishes, hasQuestions), ...choiceLines({ ...wishes, pictures: hasPictures }, middle)];
}

/** "The format" of the answer: one list, the round then its tiebreak item, with the sections of the round's kind. */
function roundFormat(quiz: Quiz, kind: RoundChoice, tiebreak: number): readonly string[] {
  const item = { type: "tiebreak", questions: DRAFT_EXAMPLE.tiebreak.slice(0, 1) };
  const list = tiebreak > 0 ? "One JSON list: the new round, then the tiebreak questions as its last item" : "One JSON list holding the new round";
  return [
    "## The format",
    `${list}. Text in any language and script. ${QUOTES_RULE} All numbers are whole numbers${tiebreak > 0 ? ", except a tiebreak `number`" : ""}. Leave out what you do not need: fields not marked required have defaults.`,
    jsonBlock(tiebreak > 0 ? [exampleRound(kind), item] : [exampleRound(kind)]),
    ...everyRoundSection(),
    ...(kind === "laugh" || kind === "task" ? [] : questionSections(false)),
    ...(kind === "standard" ? STANDARD_SECTION : SPECIAL_SECTIONS[kind]),
    ...(tiebreak > 0 ? roundTiebreakSection(quiz, tiebreak) : []),
  ];
}

/** "The quiz so far": its played rounds and their questions, none of which is asked again. */
function soFar(quiz: Quiz): readonly string[] {
  const played = playedRounds(quiz);
  const lines = played.length === 0 ? "It has no rounds yet." : `It has ${String(played.length)} of at most ${String(limits.MAX_ROUNDS)} rounds. Do not repeat a question it already has.\n\n${quizLines({ ...quiz, rounds: played }, false)}`;
  return ["## The quiz so far", lines];
}

/**
 * The prompt for one round to add to a quiz, with the new tiebreak questions it brings (3, fewer when the tiebreak is
 * nearly full, none when it is full).
 * @param quiz - the quiz the round is for
 * @param wishes - what the person chose in the form
 * @param variety - what Quizmage drew for this press (an angle into the round's subject)
 */
export function addRoundPrompt(quiz: Quiz, wishes: RoundWishes, variety?: Variety): string {
  const { kind } = wishes.round;
  const tiebreak = tiebreakAsk(quiz);
  const hasPictures = wishes.pictures && roundTakesPictures(kind);
  const questions = wishes.round.kind === "standard" ? wishes.round.questions : SAFE_QUESTIONS;
  const what = tiebreak > 0 ? "the new round and the new tiebreak questions" : "the new round";
  return withVariety(variety, "questions", wishes.topic, (more) => `${[
    "# Add a round to a Quizmage quiz",
    `You are adding ONE round to the quiz "${quiz.name}" made in Quizmage, a free quiz app. You write only ${what}, as JSON in the format below; the person pastes them into Quizmage, which adds the round after the rounds it has${tiebreak > 0 ? " and the tiebreak questions after its own" : ""}.`,
    ...chosenSection(wishes, what, roundWishLines(wishes, tiebreak, hasPictures)),
    ...soFar(quiz),
    ...roundFormat(quiz, kind, tiebreak),
    ...(hasPictures ? pictureSection({ target: "rounds", rounds: kind === "standard" ? 1 : 0, perRound: questions }) : []),
    ...qualitySection(more),
    ...handOverSection("round"),
  ].join("\n\n")}\n`);
}
