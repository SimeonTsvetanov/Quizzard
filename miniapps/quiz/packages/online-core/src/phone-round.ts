// What a phone page reads of a round whose answers stay open (docs/online/EARLIER-ANSWERS.md): the round's questions with
// the team's answer to each, whether a question still takes a change, and whether the quizmaster has the answers. Read
// from the phone's model only; the page draws them (the strip, the "handed in" line). Pure.
import { type PhoneModel, phoneAnswerOf, phoneAnswerView } from "./phone-model.ts";
import { type PhoneAnswerView, questionsOn } from "./phone-answers.ts";
import { type HandedIn, type PhoneSheet, confirmedOn, handedInOf } from "./phone-sheet.ts";
import { type LateAnswer, lateBefore } from "./phone-sheets.ts";
import type { PhoneQuestion } from "./protocol.ts";

/** One question of the round as the phone lists it. */
export interface RoundItem {
  readonly question: PhoneQuestion;
  /** It is on the big screen now. */
  readonly isOnScreen: boolean;
  /** The room still takes a change of it; `false` once the sheet is shut, and for a question more than `EARLIER_MAX` back. */
  readonly isOpen: boolean;
  /** The team's answer and how it stands; `null` = none given. A cleared answer has a `given` of `null`. */
  readonly view: PhoneAnswerView | null;
}

/** The answer that counts for a question the room no longer asks; `null` = none. */
function keptView(sheet: PhoneSheet, q: string): PhoneAnswerView | null {
  const kept = confirmedOn(sheet, q);
  return kept === undefined ? null : { given: kept.given, state: "final" };
}

/**
 * Returns the questions of the declared round the phone was shown so far, by their number, with the team's answers —
 * while they are asked and, all final, after the sheet is shut until the next round opens.
 * @param model - the phone's model
 * @returns none when the host keeps no sheet for the round
 */
export function phoneRound(model: PhoneModel): readonly RoundItem[] {
  const { sheet, picture } = model;
  if (sheet === null || picture === null) return [];
  const onScreen = new Set(questionsOn(picture.show).map((question) => question.id));
  const items = sheet.questions.map((question): RoundItem => {
    const taken = phoneAnswerOf(model, question.id);
    const view = taken === null ? keptView(sheet, question.id) : phoneAnswerView(model, question.id);
    return { question, isOnScreen: onScreen.has(question.id), isOpen: taken !== null && !taken.final, view };
  });
  return items.sort((one, other) => one.question.no - other.question.no);
}

/**
 * Tells whether a question takes a change now: the room asks it, its answer is not final, and its clock has not run out —
 * a clock that is only shown (the show's `soft`) never stops an answer, nor does the clock of the question on the screen
 * stop one to an earlier question.
 * @param model - the phone's model
 * @param leftMs - the room's clock as the page counts it (`phoneLeftMs`); `null` = none runs
 * @param q - the question; left out = the show's own `q`
 */
export function phoneTakes(model: PhoneModel, leftMs: number | null, q?: string): boolean {
  const answer = phoneAnswerOf(model, q);
  const { picture } = model;
  if (answer === null || answer.final || picture?.show.at !== "question") return false;
  if (picture.show.round === undefined && picture.state !== "open") return false;
  return picture.show.soft === true || leftMs !== 0;
}

/**
 * Tells whether the quizmaster's device holds the team's answers to the round, once its sheet is shut. Only the state
 * `held` may be shown as "the quizmaster has your answers": it comes from the device's own receipt.
 * @param model - the phone's model
 * @returns `null` while the round is open, or when the host keeps no sheet for it
 */
export function phoneHandedIn(model: PhoneModel): HandedIn | null {
  return handedInOf(model.sheet);
}

/**
 * Returns the changes to rounds before the one on show that did not arrive in time and that the team has not been shown,
 * the oldest round first: a phone that was away while a round ended may come back when the next one is on, and
 * {@link phoneHandedIn} speaks of the round on show only. They stay until the page says it has shown them, with the input
 * `lateShown` (which it also gives once it has shown `phoneHandedIn`'s `late`, or they are listed here after the round).
 * @param model - the phone's model
 */
export function phoneLateBefore(model: PhoneModel): readonly LateAnswer[] {
  return lateBefore(model, model.picture);
}
