// The round's answer sheet on the phone (docs/online/EARLIER-ANSWERS.md): which version of each answer the room last
// confirmed, what came too late, and the quizmaster's receipt — so that "the quizmaster has your answers" is said only
// when the quizmaster's own device named every one of them, in that version. Pure parts of phone-model.ts.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import { earlierOn, questionsOn } from "./phone-answers.ts";
import type { HeldNumber, OwnAnswer, PhonePicture, PhoneQuestion, Receipt } from "./protocol.ts";

/** An answer of the round the room confirmed: its running number and what it said (`null` = cleared). */
export interface ConfirmedAnswer {
  readonly q: string;
  readonly n: number;
  readonly given: Given | null;
}

/** A change that did not reach the room before the sheet was shut (or its clock ran out): the confirmed answer counts. */
export interface LateChange {
  readonly q: string;
  readonly given: Given | null;
}

/** The sheet of the round being asked, or of the one just shut. */
export interface PhoneSheet {
  readonly round: string;
  /** The host left the round's questions: nothing is taken any more. */
  readonly shut: boolean;
  /** Its questions the phone was shown, the newest last: on the screen, or as the show's earlier ones. */
  readonly questions: readonly PhoneQuestion[];
  /**
   * The newest version of each answer the room ever confirmed to this phone. A picture that holds an older one, or none,
   * never takes one away: that difference is what the receipt is compared for.
   */
  readonly confirmed: readonly ConfirmedAnswer[];
  readonly late: readonly LateChange[];
  /** What the quizmaster's device holds, once it said so; `null` until then. */
  readonly receipt: readonly HeldNumber[] | null;
}

/** Whether the quizmaster's device holds what the team was told is saved. */
export interface HandedIn {
  /** `waiting`: no receipt yet; `held`: every answer is there; `missing`: some are not, or only in an older version. */
  readonly state: "waiting" | "held" | "missing";
  /** How many answers (not cleared ones) the room confirmed to the team. */
  readonly sent: number;
  /** How many of those the quizmaster's device holds. */
  readonly have: number;
  /** The questions whose answer is not there in the version the team was told is saved. */
  readonly missing: readonly string[];
  /** The questions with a change that came too late. */
  readonly late: readonly string[];
}

/** The answers with one confirmed: the newer version of its question stays. */
function withConfirmed(list: readonly ConfirmedAnswer[], answer: ConfirmedAnswer): readonly ConfirmedAnswer[] {
  const known = list.find((each) => each.q === answer.q);
  if (known === undefined) return [...list, answer];
  return known.n > answer.n ? list : list.map((each) => (each.q === answer.q ? answer : each));
}

/**
 * Returns the sheet after a whole picture: the picture's own answers join what was confirmed before; a picture of
 * another round starts a new sheet, one without a sheet ends it.
 * @param before - the sheet the phone had
 * @param picture - the room's picture
 */
export function sheetPictured(before: PhoneSheet | null, picture: PhonePicture): PhoneSheet | null {
  const { sheet } = picture;
  if (sheet === undefined) return null;
  const kept: PhoneSheet = before?.round === sheet.round ? before : { round: sheet.round, shut: false, questions: [], confirmed: [], late: [], receipt: null };
  const shown = [...earlierOn(picture.show), ...questionsOn(picture.show)];
  const owns: readonly OwnAnswer[] = [...(picture.own === undefined ? [] : [picture.own]), ...(picture.ownMore ?? []), ...sheet.own];
  const confirmed = owns.reduce((list, { q, n, given }) => (n === undefined ? list : withConfirmed(list, { q, n, given })), kept.confirmed);
  const questions = [...kept.questions.filter((question) => !shown.some((each) => each.id === question.id)), ...shown];
  return { ...kept, shut: sheet.shut === true, questions, confirmed };
}

/**
 * Returns the sheet once the room confirmed an answer; a change of that question that came too late is past.
 * @param sheet - the sheet, if there is one
 * @param answer - the answer confirmed
 */
export function sheetConfirmed(sheet: PhoneSheet | null, answer: ConfirmedAnswer): PhoneSheet | null {
  if (sheet === null) return null;
  return { ...sheet, confirmed: withConfirmed(sheet.confirmed, answer), late: sheet.late.filter((change) => change.q !== answer.q) };
}

/**
 * Returns the sheet with a change that did not arrive in time; the last one of a question is kept.
 * @param sheet - the sheet, if there is one
 * @param change - the question and what the team wanted to give
 */
export function sheetLate(sheet: PhoneSheet | null, change: LateChange): PhoneSheet | null {
  if (sheet === null) return null;
  const { q, given } = change;
  return { ...sheet, late: [...sheet.late.filter((each) => each.q !== q), { q, given }] };
}

/**
 * Returns the sheet with the quizmaster's receipt; one of another round says nothing about it.
 * @param sheet - the sheet, if there is one
 * @param receipt - what the quizmaster's device holds
 */
export function sheetReceived(sheet: PhoneSheet | null, receipt: Receipt): PhoneSheet | null {
  return sheet?.round === receipt.round ? { ...sheet, receipt: receipt.have } : sheet;
}

/**
 * Compares the receipt with what the room confirmed to this phone. The numbers are compared, not only the questions: a
 * device that holds an older version of an answer is caught too. A higher number is an answer of this team the phone has
 * not heard of yet (its connection dropped before `saved`), so nothing is lost; a cleared answer the device never had is
 * no answer on either side.
 * @param sheet - the phone's sheet
 * @returns `null` while the round is still open, or with no sheet
 */
export function handedInOf(sheet: PhoneSheet | null): HandedIn | null {
  if (sheet?.shut !== true) return null;
  const given = sheet.confirmed.filter((answer) => answer.given !== null);
  const late = sheet.late.map((change) => change.q);
  if (sheet.receipt === null) return { state: "waiting", sent: given.length, have: 0, missing: [], late };
  const held = new Map(sheet.receipt.map(({ q, n }) => [q, n]));
  const isThere = ({ q, n, given: answer }: ConfirmedAnswer): boolean => {
    const have = held.get(q);
    return have === undefined ? answer === null : have >= n;
  };
  const missing = sheet.confirmed.filter((answer) => !isThere(answer)).map((answer) => answer.q);
  return { state: missing.length === 0 ? "held" : "missing", sent: given.length, have: given.filter(isThere).length, missing, late };
}
