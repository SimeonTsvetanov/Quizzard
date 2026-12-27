// One team's sheet with an answer the room froze (online ARCHITECTURE §6 step 6): cleaned to the shape the game keeps and
// made final. Used by a single question's set (online.ts) and by a round's whole sheet (gathered.ts). Pure.
import { type PlacedQuestion, type Solo, answersOf, cleanGiven } from "@simeonts/quizzard-quiz-player/kit";
import type { OnlineRules } from "./model.ts";

/**
 * Whether the question is answered on the slide in this team's game: a round all answered there, not by hand, not closed.
 * @param sheet - the team's sheet
 * @param placed - the question
 * @param rules - the quiz
 */
export function takesFrozen(sheet: Solo, placed: PlacedQuestion, rules: OnlineRules): boolean {
  const { round } = placed;
  const isOnSlide = round.questions.every((question, index) => answersOf({ round, question, index }, rules.quiz) > 0);
  return isOnSlide && sheet.byHand?.includes(round.id) !== true && sheet.closed?.includes(round.id) !== true;
}

/**
 * Returns one team's sheet with its frozen answer (cleaned as alone; none, or one that does not fit, = "No answer") made
 * final; an answer that changed drops its marks.
 * @param sheet - the team's sheet
 * @param placed - the question
 * @param raw - what the room froze for the team's seat; `undefined` = nothing
 * @param rules - the quiz
 */
export function frozenSheet(sheet: Solo, placed: PlacedQuestion, raw: unknown, rules: OnlineRules): Solo {
  const id = placed.question.id;
  const given = raw === undefined ? null : (cleanGiven(placed.question, raw, answersOf(placed, rules.quiz)) ?? null);
  const before = Object.hasOwn(sheet.answers, id) ? sheet.answers[id] : undefined;
  const answers = Object.fromEntries(Object.entries(sheet.answers).filter(([key]) => key !== id));
  const isSame = JSON.stringify(before ?? null) === JSON.stringify(given);
  // A changed answer drops its marks, as alone (solo-step.ts `soloAnswer`).
  const marks = isSame ? sheet.marks : Object.fromEntries(Object.entries(sheet.marks).filter(([key]) => key !== id));
  const itemMarks = isSame ? sheet.itemMarks : Object.fromEntries(Object.entries(sheet.itemMarks ?? {}).filter(([key]) => key !== id));
  const locked = sheet.locked?.includes(id) === true ? sheet.locked : [...(sheet.locked ?? []), id];
  return { ...sheet, answers: given === null ? answers : { ...answers, [id]: given }, marks, ...(itemMarks === undefined ? {} : { itemMarks }), locked };
}
