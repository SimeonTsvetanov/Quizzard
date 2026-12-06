// What an AI assistant reads before it writes for Quizzard: the draft format with every limit, how to
// write good questions, how to name pictures, and how to hand the result over. Built from the same
// limits and round kinds the reader checks (convert.ts), so the text never promises what the code
// refuses. `draftGuide` is the whole guide (the site serves it as `ai.md`, scripts/generate.ts); the
// creator copies a prompt made for one job — a new quiz, more rounds, more questions, a check of the
// answers — with what the person chose in its form.
import type { Quiz, Round } from "../model.ts";
import { DRAFT_EXAMPLE } from "./example.ts";
import { pictureSection } from "./guide-pictures.ts";
import { QUOTES_RULE, handOverSection, jsonBlock } from "./hand-over.ts";
import { TIEBREAK_FIELD, TIEBREAK_WISH, roundsTiebreakSection, tiebreakSection, tiebreakWishForRounds } from "./guide-tiebreak.ts";
import { quizLines } from "./quiz-lines.ts";

export { DRAFT_EXAMPLE } from "./example.ts";
export { BUTTONS, handOverSection } from "./hand-over.ts";
import * as limits from "../limits.ts";
import { playedRounds } from "../rounds/apart.ts";
import { PYRAMID_QUESTIONS } from "../rounds/pyramid.ts";
import { SAFE_QUESTIONS } from "../rounds/safe.ts";
import { LAUGH_FIRST_DEFAULT, LAUGH_SECOND_DEFAULT, TASK_POINTS_DEFAULT } from "../rounds/tasks.ts";
import { missingTiebreak } from "../tiebreak-ops.ts";

/** The kinds of answer a person may ask for in a standard round. */
export type AnswerChoice = "open" | "choice" | "trueFalse";
/** The special rounds a person may ask for. */
export type SpecialChoice = "pyramid" | "safe" | "laugh" | "task";
/** Who plays. */
export type AudienceChoice = "friends" | "colleagues" | "family" | "children" | "teens" | "experts";
/** How hard the questions are. */
export type DifficultyChoice = "easy" | "medium" | "hard" | "mixed";

/** What the person chose in the creator's form before the prompt is copied. */
export interface QuizWishes {
  /** What the quiz is about; `""` = the assistant chooses varied general knowledge. */
  readonly topic: string;
  readonly audience: AudienceChoice;
  readonly difficulty: DifficultyChoice;
  /** The quiz's name; `""` = the assistant thinks of one. */
  readonly name: string;
  readonly language: "en" | "bg";
  /** Standard rounds, and questions in each (for more questions: the number of questions). */
  readonly rounds: number;
  readonly perRound: number;
  readonly answers: readonly AnswerChoice[];
  readonly seconds: number;
  readonly points: number;
  readonly specials: readonly SpecialChoice[];
  /** Questions may have pictures from Wikimedia Commons. */
  readonly pictures: boolean;
  /** Anything else the person wants, in their own words. */
  readonly extra: string;
  /** The language the person reads Quizzard in (its buttons; the assistant talks to them in it); the questions' language when not said. */
  readonly ui?: "en" | "bg";
}

/** What the result of a prompt is: a whole quiz, rounds to add, questions to add. */
type Target = "quiz" | "rounds" | "questions";

/** The languages' names, for the assistant. */
export const LANGUAGE_NAMES = { en: "English", bg: "Bulgarian" } as const;
const AUDIENCE_WORDS: Readonly<Record<AudienceChoice, string>> = { friends: "friends", colleagues: "colleagues at work", family: "a family, adults and children together", children: "children of about 8 to 12", teens: "teenagers", experts: "keen quiz players who like it hard" };
const ANSWER_WORDS: Readonly<Record<AnswerChoice, string>> = { open: "open answers", choice: "multiple choice", trueFalse: "true / false" };
const SPECIAL_WORDS: Readonly<Record<SpecialChoice, string>> = { pyramid: "Golden pyramid", safe: "Safe", laugh: "Make the quizmaster laugh", task: "a free game" };

const l = limits;

/** "The format": what one round, one question and every special round look like. */
function questionSections(): readonly string[] {
  return [
    "### Every question",
    `\`q\` (required): the question, up to ${String(l.PROMPT_MAX)} characters. Optional: \`explanation\` (shown with the answer, up to ${String(l.EXPLANATION_MAX)} — a fact or a source makes a quiz better) and \`note\` (only the host sees it, up to ${String(l.HOST_NOTE_MAX)}). Teams write on paper and the host judges, so name other answers to accept in \`note\`.`,
    "### Answers of a standard round",
    `Each question has ONE answer:\n- Open: \`"a"\`, up to ${String(l.ANSWER_TEXT_MAX)} characters.\n- Multiple choice: \`"options"\` (${String(l.MIN_OPTIONS)}–${String(l.MAX_OPTIONS)} texts of up to ${String(l.OPTION_TEXT_MAX)} characters) and \`"correct"\`: the NUMBER of the right option, from 1, without quotes — or a list of numbers when several are right (\`"correct": 2\` marks the second).\n- True / false: \`"a": true\` or \`false\`, with the statement in \`q\`.`,
    `A question may have its own \`seconds\` and \`points\`, and \`pointsNote\` (how it is scored, up to ${String(l.POINTS_NOTE_MAX)} characters).`,
  ];
}

/** The section of one special round. */
const SPECIAL_SECTIONS: Readonly<Record<SpecialChoice, readonly string[]>> = {
  pyramid: [
    "### Round type `pyramid` — Golden pyramid",
    `Exactly ${String(PYRAMID_QUESTIONS)} questions on one screen: question n asks for n answers; a team gets 1 point per answer on the question's list, and 0 for the question if it writes more than asked. Each question has \`q\` (say the number: "Name 3 noble gases.") and \`accepted\`: every DIFFERENT answer that counts, at least as many as asked, up to ${String(l.LIST_ITEMS_MAX)} (spellings of one answer go in \`note\`). No \`points\`. \`seconds\` per question (default 60), added up into one timer.`,
  ],
  safe: [
    "### Round type `safe` — Safe",
    `Exactly ${String(SAFE_QUESTIONS)} questions, each answered by ONE digit 0–9 (a count, the last digit of a year, a small sum); the five digits are a safe's code (a digit may repeat). Each has \`q\` and \`digit\`. 1 point per right digit — no \`points\`; all five right add \`bonus\` (${String(l.SAFE_BONUS_MIN)}–${String(l.SAFE_BONUS_MAX)}, default ${String(l.SAFE_BONUS_DEFAULT)}). \`seconds\` per question, default 45.`,
  ],
  laugh: [
    "### Round type `laugh` — Make the quizmaster laugh",
    `No \`questions\`, no \`points\`: every team tells a joke, the host picks the two funniest. Fields: \`seconds\` (30–${String(l.MAX_SECONDS)} in steps of 30, default 300), \`first\` and \`second\` — the two prizes (0–${String(l.ROUND_VALUE_MAX)}, default ${String(LAUGH_FIRST_DEFAULT)} and ${String(LAUGH_SECOND_DEFAULT)}), optional \`text\`: an extra condition, up to ${String(l.PROMPT_MAX)} characters ("about the birthday girl").`,
  ],
  task: [
    "### Round type `task` — free game",
    `No \`questions\`: a task the teams do — draw, build, sing — and the host gives the points. Fields: \`text\` (required: the task, up to ${String(l.PROMPT_MAX)} characters), \`seconds\` (30–${String(l.MAX_SECONDS)} in steps of 30, default 180), \`points\`: the most a team can get (0–${String(l.ROUND_VALUE_MAX)}, default ${String(TASK_POINTS_DEFAULT)}).`,
  ],
};

/** The fields of a quiz and of every round. */
function roundSections(target: Target): readonly string[] {
  const quiz = [
    "### The quiz",
    `- \`name\` (required): up to ${String(l.QUIZ_NAME_MAX)} characters.\n- \`language\`: \`"en"\` or \`"bg"\`, always the language of your questions.\n- \`teams\`: ${String(l.MIN_TEAMS)}–${String(l.MAX_TEAMS)}, default ${String(l.DEFAULT_TEAMS)}.\n- \`rounds\` (required): 1–${String(l.MAX_ROUNDS)} rounds, played in this order.\n${TIEBREAK_FIELD}`,
  ];
  const round = [
    "### Every round",
    `- \`type\`: \`"standard"\` (default), \`"pyramid"\`, \`"safe"\`, \`"laugh"\` or \`"task"\`.\n- \`name\` (required): up to ${String(l.ROUND_NAME_MAX)} characters, in the quiz's language ("Golden pyramid" / "Златна пирамида").\n- \`rules\`: optional text shown before the round, up to ${String(l.RULES_MAX)} characters; none for special rounds (Quizzard writes theirs).`,
    "### Round type `standard`",
    `1–${String(l.MAX_QUESTIONS_PER_ROUND)} questions of any mix. On the round: \`seconds\` per question (${String(l.MIN_SECONDS)}–${String(l.MAX_SECONDS)}, default ${String(l.DEFAULT_SECONDS)}) and \`points\` per question (0–${String(l.MAX_POINTS)}, default ${String(l.DEFAULT_POINTS)}).`,
  ];
  return target === "quiz" ? [...quiz, ...round] : round;
}

/** "Write good questions". */
export function qualitySection(): readonly string[] {
  return [
    "## Write good questions",
    "- Every fact must be true and checkable: if you are not sure of an answer, drop the question.\n- One clear right answer per question.\n- Short questions (under 150 characters) read best on a big screen.\n- Mix easy and hard; no two questions about the same thing in one round.\n- Wrong options must be plausible, and the right one not always in the same place.",
  ];
}

/**
 * An example of the result: a standard round of one question per kind of answer, only the special rounds that may be
 * in it, and the tiebreak questions without their explanations — the text says what else a field may hold, and every
 * character saved keeps the prompt under the input limit of the smaller assistants (about 10,000).
 */
function exampleOf(target: Target, specials: readonly SpecialChoice[]): string {
  const [standard, ...others] = DRAFT_EXAMPLE.rounds;
  const questions = standard.questions.slice(0, 4);
  const rounds = [{ ...standard, questions }, ...others.filter((round) => (specials as readonly string[]).includes(round.type))];
  const tiebreak = DRAFT_EXAMPLE.tiebreak.map(({ q, number, ...rest }) => ("unit" in rest ? { q, number, unit: rest.unit } : { q, number }));
  const value = { quiz: { ...DRAFT_EXAMPLE, rounds, tiebreak }, rounds, questions: { questions } }[target];
  return jsonBlock(value);
}

/** "The format", for a result of one shape, with the special rounds it may hold and its tiebreak section (a whole quiz's always). */
function formatSections(target: Target, specials: readonly SpecialChoice[], tiebreak: readonly string[] = target === "quiz" ? tiebreakSection() : []): readonly string[] {
  const what = { quiz: "One JSON object", rounds: "One JSON list of rounds", questions: "One JSON object with a \"questions\" list" }[target];
  return [
    "## The format",
    `${what}. Text in any language and script. ${QUOTES_RULE} All numbers are whole numbers${tiebreak.length > 0 ? ", except a tiebreak `number`" : ""}. Leave out what you do not need: every field not marked required has a default.`,
    exampleOf(target, specials),
    ...(target === "questions" ? [] : roundSections(target)),
    ...questionSections(),
    ...(target === "questions" ? [] : specials.flatMap((special) => SPECIAL_SECTIONS[special])),
    ...tiebreak,
  ];
}

const ALL_SPECIALS: readonly SpecialChoice[] = ["pyramid", "safe", "laugh", "task"];

/** "Ask first": what the assistant asks when nobody chose anything yet (the guide on the site). */
function askSection(): readonly string[] {
  return [
    "## Ask first",
    "Talk to the person in their own language. Before you write anything, ask these in ONE short message, and offer a sensible default for each. If the person already told you, or says \"go\", do not ask again: use the defaults.",
    `- What is the quiz about, and who plays (friends, colleagues, children)? How hard?\n- Its name, and the language of the questions (English or Bulgarian).\n- How many rounds and how many questions per round (at most ${String(l.MAX_ROUNDS)} rounds, ${String(l.MAX_QUESTIONS_PER_ROUND)} questions a round; 5–10 a round plays well). A round may have a theme.\n- Which special rounds, if any: Golden pyramid, Safe, Make the quizmaster laugh, a free game.\n- Seconds per question (default ${String(l.DEFAULT_SECONDS)}) and points per question (default ${String(l.DEFAULT_POINTS)}).\n- Open answers, multiple choice, true / false, or a mix?\n- Pictures? You need no web page for them: you only name what each one shows (see Pictures).`,
  ];
}

/**
 * The whole guide, for an assistant that starts with no choices made (the site's `ai.md`).
 * @returns Markdown
 */
export function draftGuide(): string {
  return `${[
    "# How to make a quiz for Quizzard",
    "You are helping a person make a quiz for Quizzard, a free quiz app (https://simeontsvetanov.github.io/Quizzard/). You write the quiz as JSON in the format below; the person pastes it into Quizzard, which checks it and turns it into a quiz they can edit, play on a big screen and export.",
    ...askSection(),
    ...formatSections("quiz", ALL_SPECIALS),
    ...pictureSection({ target: "guide", rounds: 0, perRound: 0 }),
    ...qualitySection(),
    ...handOverSection("quiz", { guide: true }),
  ].join("\n\n")}\n`;
}

/**
 * The person's choices every prompt has, as lines: what about, who plays and how hard.
 * @param wishes - what the person chose in the form
 */
export function aboutLines(wishes: Pick<QuizWishes, "topic" | "audience" | "difficulty">): readonly string[] {
  const topic = wishes.topic.trim() === "" ? "your choice: varied general knowledge" : wishes.topic.trim();
  return [`- Topic: ${topic}`, `- Players: ${AUDIENCE_WORDS[wishes.audience]}; difficulty: ${wishes.difficulty}`];
}

/** The person's choices as lines of the prompt; `more` are the job's own (the tiebreak questions new rounds bring). */
function wishLines(wishes: QuizWishes, target: Target, more: readonly string[]): readonly string[] {
  const answers = wishes.answers.length === 0 ? ANSWER_WORDS.open : wishes.answers.map((one) => ANSWER_WORDS[one]).join(", ");
  const each = `${String(wishes.seconds)} seconds and ${String(wishes.points)} point${wishes.points === 1 ? "" : "s"} a question; answers: ${answers}${wishes.answers.length > 1 ? " (mix them)" : ""}`;
  const standard = target === "questions"
    ? `- ${String(wishes.perRound)} new questions; answers: ${answers}${wishes.answers.length > 1 ? " (mix them)" : ""}`
    : `- ${wishes.rounds === 0 ? "No standard rounds" : `${String(wishes.rounds)} standard round${wishes.rounds === 1 ? "" : "s"} of ${String(wishes.perRound)} questions each, ${each}`}`;
  const where = wishes.specials.includes("laugh") ? "place them where they play best; the laugh round works well last" : "place them where they play best";
  const specials = target === "questions" ? [] : [`- Special rounds: ${wishes.specials.length === 0 ? "none — write no special round" : `${wishes.specials.map((one) => SPECIAL_WORDS[one]).join(", ")} (${where})`}`];
  return [
    ...aboutLines(wishes),
    ...(target === "quiz" ? [`- Name of the quiz: ${wishes.name.trim() === "" ? "think of a short, fun one" : wishes.name.trim()}`] : []),
    `- Language of the questions: ${LANGUAGE_NAMES[wishes.language]} ("${wishes.language}")`,
    standard,
    ...specials,
    ...(target === "quiz" ? [TIEBREAK_WISH] : more),
    `- Pictures: ${wishes.pictures ? "YES — required, see Pictures" : "no"}`,
    ...(wishes.extra.trim() === "" ? [] : [`- More wishes, in the person's words: ${wishes.extra.trim()}`]),
  ];
}

/** "What the person chose": the form's answers, and that nothing is asked again. */
function wishSection(wishes: QuizWishes, target: Target, more: readonly string[] = []): readonly string[] {
  const what = { quiz: "the quiz", rounds: "the new rounds", questions: "the new questions" }[target];
  return [
    "## What the person chose",
    `The person already chose these in Quizzard. Do not ask about them: write ${what} now. Talk to the person in ${LANGUAGE_NAMES[wishes.ui ?? wishes.language]}.`,
    wishLines(wishes, target, more).join("\n"),
  ];
}

/**
 * The prompt for a new quiz with the person's choices.
 * @param wishes - what the person chose in the form
 */
export function newQuizPrompt(wishes: QuizWishes): string {
  return `${[
    "# Make a quiz for Quizzard",
    "You are making a quiz for Quizzard, a free quiz app: you write it as JSON in the format below, and the person pastes it into Quizzard.",
    ...wishSection(wishes, "quiz"),
    ...formatSections("quiz", wishes.specials),
    ...(wishes.pictures ? pictureSection({ target: "quiz", rounds: wishes.rounds, perRound: wishes.perRound }) : []),
    ...qualitySection(),
    ...handOverSection("quiz"),
  ].join("\n\n")}\n`;
}

/**
 * The prompt for rounds to add to a quiz: its rounds so far (no question twice), the person's choices.
 * @param quiz - the quiz the rounds are for
 * @param wishes - what the person chose in the form
 */
export function addRoundsPrompt(quiz: Quiz, wishes: QuizWishes): string {
  // The tiebreak is no round of the count (20 played rounds and the tiebreak fit), nor of the list: the
  // assistant reads "N rounds" and as many "Round n" lines.
  const playedList = playedRounds(quiz);
  const played = playedList.length;
  // A quiz with fewer than 5 tiebreak questions it can play gets the rest with the rounds (DECISIONS 2026-12-02).
  const missing = missingTiebreak(quiz);
  return `${[
    "# Add rounds to a Quizzard quiz",
    `You are adding rounds to the quiz "${quiz.name}" made in Quizzard, a free quiz app. You write only the new rounds, as JSON in the format below; the person pastes them into Quizzard, which adds them after the rounds it has.`,
    ...wishSection(wishes, "rounds", missing > 0 ? [tiebreakWishForRounds(missing)] : []),
    "## The quiz so far",
    `It has ${String(played)} of at most ${String(l.MAX_ROUNDS)} rounds: write at most ${String(l.MAX_ROUNDS - played)} new rounds. Do not repeat a question it already has.\n\n${quizLines({ ...quiz, rounds: playedList }, false)}`,
    ...formatSections("rounds", wishes.specials, missing > 0 ? roundsTiebreakSection(quiz, missing) : []),
    ...(wishes.pictures ? pictureSection({ target: "rounds", rounds: wishes.rounds, perRound: wishes.perRound }) : []),
    ...qualitySection(),
    ...handOverSection("rounds"),
  ].join("\n\n")}\n`;
}

/**
 * The prompt for questions to add to a standard round: the round's questions so far, the person's choices.
 * @param quiz - the quiz
 * @param round - the round the questions are for
 * @param wishes - what the person chose in the form
 */
export function addQuestionsPrompt(quiz: Quiz, round: Round, wishes: QuizWishes): string {
  const own = round.questions.map((question, index) => `${String(index + 1)}. ${question.prompt.replace(/\s+/g, " ").trim()}`).join("\n");
  return `${[
    "# Add questions to a Quizzard round",
    `You are adding questions to the round "${round.name}" of the quiz "${quiz.name}" made in Quizzard, a free quiz app. Its questions get ${String(round.defaults.seconds)} seconds and ${String(round.defaults.points.value)} point(s) each unless one says otherwise. You write only the new questions, as JSON in the format below; the person pastes them into Quizzard, which adds them at the end of the round.`,
    ...wishSection(wishes, "questions"),
    "## The round so far",
    `Do not repeat a question it already has${own === "" ? " (it has none yet)" : ""}.${own === "" ? "" : `\n\n${own}`}`,
    ...formatSections("questions", []),
    ...(wishes.pictures ? pictureSection({ target: "questions", rounds: 1, perRound: wishes.perRound }) : []),
    ...qualitySection(),
    ...handOverSection("questions"),
  ].join("\n\n")}\n`;
}
