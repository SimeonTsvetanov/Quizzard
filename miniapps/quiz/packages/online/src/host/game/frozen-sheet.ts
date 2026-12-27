// One team's sheet with an answer the room froze (online ARCHITECTURE §6 step 6): cleaned to the shape the game keeps and
// made final. Used by a single question's set (online.ts) and by a round's whole sheet (gathered.ts). Pure.
import { type PlacedQuestion, type Solo, answersOf, cleanGiven } from "@simeonts/quizzard-quiz-player/kit";
import type { OnlineRules } from "./model.ts";

/**
 * Whether the question is answered on the slide, and so on the phones: a round whose questions all are.
 * @param placed - the question
 * @param rules - the quiz
 */
export function isOnPhones({ round }: PlacedQuestion, rules: OnlineRules): boolean {
  return round.questions.every((question, index) => answersOf({ round, question, index }, rules.quiz) > 0);
}

/**
 * Whether the question is answered on the slide in this team's game: a round all answered there, not by hand, not closed.
 * @param sheet - the team's sheet
 * @param placed - the question
 * @param rules - the quiz
 */
export function takesFrozen(sheet: Solo, placed: PlacedQuestion, rules: OnlineRules): boolean {
  const { id } = placed.round;
  return isOnPhones(placed, rules) && sheet.byHand?.includes(id) !== true && sheet.closed?.includes(id) !== true;
}

/**
 * Returns one team's sheet with a question's answers final.
 * @param sheet - the team's sheet
 * @param id - the question
 */
export function withFinal(sheet: Solo, id: string): Solo {
  return sheet.locked?.includes(id) === true ? sheet : { ...sheet, locked: [...(sheet.locked ?? []), id] };
}

/**
 * Returns one team's sheet with its frozen answer (cleaned as alone; none, or one that does not fit, = "No answer"); an
 * answer that changed drops its marks.
 * @param sheet - the team's sheet
 * @param placed - the question
 * @param raw - what the room froze for the team's seat; `undefined` = nothing
 * @param rules - the quiz
 */
export function withFrozen(sheet: Solo, placed: PlacedQuestion, raw: unknown, rules: OnlineRules): Solo {
  const id = placed.question.id;
  const given = raw === undefined ? null : (cleanGiven(placed.question, raw, answersOf(placed, rules.quiz)) ?? null);
  const before = Object.hasOwn(sheet.answers, id) ? sheet.answers[id] : undefined;
  if (JSON.stringify(before ?? null) === JSON.stringify(given)) return sheet;
  const without = <T>(record: Readonly<Record<string, T>>): Readonly<Record<string, T>> => Object.fromEntries(Object.entries(record).filter(([key]) => key !== id));
  // A changed answer drops its marks, as alone (solo-step.ts `soloAnswer`).
  const marks = { marks: without(sheet.marks), ...(sheet.itemMarks === undefined ? {} : { itemMarks: without(sheet.itemMarks) }) };
  return { ...sheet, answers: given === null ? without(sheet.answers) : { ...without(sheet.answers), [id]: given }, ...marks };
}

/**
 * Returns one team's sheet with its frozen answer made final ({@link withFrozen}, {@link withFinal}).
 * @param sheet - the team's sheet
 * @param placed - the question
 * @param raw - what the room froze for the team's seat; `undefined` = nothing
 * @param rules - the quiz
 */
export function frozenSheet(sheet: Solo, placed: PlacedQuestion, raw: unknown, rules: OnlineRules): Solo {
  return withFinal(withFrozen(sheet, placed, raw, rules), placed.question.id);
}
