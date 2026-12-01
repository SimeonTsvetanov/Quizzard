// The "Tiebreak questions" part of the AI prompts (draft/guide.ts, TIEBREAK-PLAN §3.2): only for a whole quiz
// (a new one or the site's guide) — rounds and questions added later never bring a tiebreak. Exactly 5, always,
// each answered by one number, so the team closest to it wins (draft/tiebreak.ts reads them).
import { NUMBER_UNIT_MAX } from "../limits.ts";
import { TIEBREAK_AI } from "../rounds/tiebreak.ts";

const count = String(TIEBREAK_AI);

/** The quiz's field that holds the tiebreak questions, as the list of the quiz's fields names it. */
export const TIEBREAK_FIELD = `- \`tiebreak\` (required): exactly ${count} tiebreak questions, see "Tiebreak questions".`;

/** The line of the person's choices that asks for them: a quiz made with AI always has them. */
export const TIEBREAK_WISH = `- Tiebreak: exactly ${count} tiebreak questions in "tiebreak" (always)`;

/**
 * The "Tiebreak questions" section: when they are played, what makes a good one, and their fields.
 * @returns the section's heading and text
 */
export function tiebreakSection(): readonly string[] {
  return [
    "### Tiebreak questions",
    `\`tiebreak\`: a list of exactly ${count} questions, played only if two or more teams end level on first place — one at a time, sudden death: the team whose number is closest to the answer wins the question. So every answer is ONE number that teams can estimate but are unlikely to know exactly: a year, a count, a distance, a height, a price. Each has \`q\` and \`number\`: the right answer as a JSON number, without quotes, units or thousands separators, with a dot for decimals (\`1989\`, \`206\`, \`8848.86\`); optional \`unit\` (up to ${String(NUMBER_UNIT_MAX)} characters: "m", "km"), \`explanation\` and \`note\`. No \`points\`, no \`seconds\`, no pictures. Write them in the quiz's language, never repeat a question of the rounds and never reuse the example's questions (the example shows the format only). Put \`tiebreak\` in the first block of a long answer. Always write them, even if not asked for.`,
  ];
}
