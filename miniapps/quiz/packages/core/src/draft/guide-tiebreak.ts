// The "Tiebreak questions" part of the AI prompts (draft/guide.ts, TIEBREAK-PLAN §3.2): a whole quiz (a new one
// or the site's guide) always asks for exactly 5; "Add a round with AI" asks for 3 new ones every time, as the
// list's last item (DECISIONS 2026-12-13); "Write tiebreak questions with AI" asks for them alone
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
export const TIEBREAK_RULES = `played only if two or more teams end level on first place, one at a time: the closest number wins. So every answer is ONE number teams can estimate but hardly know: a year, a count, a distance, a price. Each has \`q\` and \`number\`: the answer as a JSON number, without quotes, units or thousands separators, a dot for decimals; optional \`unit\` (up to ${String(NUMBER_UNIT_MAX)} characters: "m", "km"), \`explanation\` and \`note\`. No \`points\`, \`seconds\` or pictures.`;

/** Their language, and no question twice ("… of the rounds" — and of whatever else the prompt lists). */
export const TIEBREAK_OWN = "Write them in the quiz's language, never repeat a question of the rounds";

/**
 * The "Tiebreak questions" section: when they are played, what makes a good one, and their fields.
 * @returns the section's heading and text
 */
export function tiebreakSection(): readonly string[] {
  return [
    "### Tiebreak questions",
    `\`tiebreak\`: a list of exactly ${count} questions, ${TIEBREAK_RULES} ${TIEBREAK_OWN} and never reuse the example's. Always write all ${count}.`,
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
 * The line of the person's choices for a new round that asks for new tiebreak questions.
 * @param count - how many (1 or more)
 */
export function tiebreakWishForRound(count: number): string {
  return `- Tiebreak: exactly ${String(count)} new tiebreak question${count === 1 ? "" : "s"}, as the list's last item (see "Tiebreak questions")`;
}

/**
 * The "Tiebreak questions" section of the prompt for a new round: how many new ones to write, where they go (an item
 * of the list that is no round) and the quiz's own so far, none of which is repeated.
 * @param quiz - the quiz the round is for
 * @param count - how many new ones (1 or more)
 */
export function roundTiebreakSection(quiz: Quiz, count: number): readonly string[] {
  const item = `{ "type": "${TIEBREAK_KIND}", "questions": [ { "q": "…", "number": 1989 } ] }`;
  return [
    "### Tiebreak questions",
    `Write exactly ${String(count)} new one${count === 1 ? "" : "s"}, in the same list as its LAST item: \`${item}\` (no \`name\`). It is no round. Quizmage adds them after the quiz's own. Tiebreak questions are ${TIEBREAK_RULES} ${TIEBREAK_OWN}, of the tiebreak questions below or of the example.`,
    tiebreakSoFar(quiz),
  ];
}
