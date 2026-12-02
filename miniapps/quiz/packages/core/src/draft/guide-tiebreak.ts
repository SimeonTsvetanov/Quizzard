// The "Tiebreak questions" part of the AI prompts (draft/guide.ts, TIEBREAK-PLAN §3.2): a whole quiz (a new one
// or the site's guide) always asks for exactly 5; new rounds ask for the ones the quiz still lacks, as the
// list's last item (DECISIONS 2026-12-02); "Write tiebreak questions with AI" asks for them alone
// (tiebreak-prompt.ts). Each is answered by one number, so the team closest to it wins (draft/tiebreak.ts reads them).
import { NUMBER_UNIT_MAX } from "../limits.ts";
import type { Quiz } from "../model.ts";
import { tiebreakOf } from "../rounds/apart.ts";
import { TIEBREAK_AI, TIEBREAK_KIND } from "../rounds/tiebreak.ts";
import { isBlankTiebreakQuestion } from "../tiebreak-ops.ts";

const count = String(TIEBREAK_AI);

/** The quiz's field that holds the tiebreak questions, as the list of the quiz's fields names it. */
export const TIEBREAK_FIELD = `- \`tiebreak\` (required): exactly ${count} tiebreak questions, see "Tiebreak questions".`;

/** The line of the person's choices that asks for them: a quiz made with AI always has them. */
export const TIEBREAK_WISH = `- Tiebreak: exactly ${count} tiebreak questions in "tiebreak" (always)`;

/** What a tiebreak question is and its fields ("Tiebreak questions are …"): every prompt that asks for them says the same. */
export const TIEBREAK_RULES = `played only if two or more teams end level on first place — one at a time, sudden death: the team whose number is closest to the answer wins the question. So every answer is ONE number that teams can estimate but are unlikely to know exactly: a year, a count, a distance, a height, a price. Each has \`q\` and \`number\`: the right answer as a JSON number, without quotes, units or thousands separators, with a dot for decimals (\`1989\`, \`206\`, \`8848.86\`); optional \`unit\` (up to ${String(NUMBER_UNIT_MAX)} characters: "m", "km"), \`explanation\` and \`note\`. No \`points\`, no \`seconds\`, no pictures.`;

/** Their language, and no question twice ("… of the rounds" — and of whatever else the prompt lists). */
export const TIEBREAK_OWN = "Write them in the quiz's language, never repeat a question of the rounds";

/**
 * The "Tiebreak questions" section: when they are played, what makes a good one, and their fields.
 * @returns the section's heading and text
 */
export function tiebreakSection(): readonly string[] {
  return [
    "### Tiebreak questions",
    `\`tiebreak\`: a list of exactly ${count} questions, ${TIEBREAK_RULES} ${TIEBREAK_OWN} and never reuse the example's questions (the example shows the format only). Put \`tiebreak\` in the first block of a long answer. Always write them, even if not asked for.`,
  ];
}

/**
 * The quiz's tiebreak questions as numbered lines, so none is asked again; its empty ones are left out.
 * @param quiz - the quiz
 * @returns the lines, or a sentence that it has none
 */
export function tiebreakSoFar(quiz: Quiz): string {
  const written = tiebreakOf(quiz)?.questions.filter((question) => !isBlankTiebreakQuestion(question) && question.prompt.trim() !== "") ?? [];
  if (written.length === 0) return "It has no tiebreak questions yet.";
  const lines = written.map((question, index) => `${String(index + 1)}. ${question.prompt.replace(/\s+/g, " ").trim()}`);
  return `Its tiebreak questions so far — do not repeat one:\n\n${lines.join("\n")}`;
}

/**
 * The line of the person's choices for new rounds that asks for the tiebreak questions the quiz lacks.
 * @param missing - how many it lacks (1–5)
 */
export function tiebreakWishForRounds(missing: number): string {
  return `- Tiebreak: exactly ${String(missing)} new tiebreak question${missing === 1 ? "" : "s"}, as the list's last item (see "Tiebreak questions")`;
}

/**
 * The "Tiebreak questions" section of the prompt for new rounds, when the quiz has fewer than 5 it can play:
 * how many to write, where they go (an item of the list that is no round) and the quiz's own so far.
 * @param quiz - the quiz the rounds are for
 * @param missing - how many it lacks (1–5)
 */
export function roundsTiebreakSection(quiz: Quiz, missing: number): readonly string[] {
  const item = `{ "type": "${TIEBREAK_KIND}", "questions": [ { "q": "…", "number": 1989 } ] }`;
  return [
    "### Tiebreak questions",
    `The quiz has ${String(TIEBREAK_AI - missing)} of the ${count} tiebreak questions it needs: write exactly ${String(missing)} new one${missing === 1 ? "" : "s"}, in the same list as its LAST item: \`${item}\` (no \`name\`). It is no round: do not count it among the new rounds. Tiebreak questions are ${TIEBREAK_RULES} ${TIEBREAK_OWN} or of the tiebreak questions below.`,
    tiebreakSoFar(quiz),
  ];
}
