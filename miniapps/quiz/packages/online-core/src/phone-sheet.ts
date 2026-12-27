// The round's answer sheet on the phone (docs/online/EARLIER-ANSWERS.md): which version of each answer the room last
// confirmed, what came too late, and the quizmaster's receipt — so that "the quizmaster has your answers" is said only
// when the quizmaster's own device named every one of them, in that version. Pure parts of phone-model.ts.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import { earlierOn, questionsOn } from "./phone-answers.ts";
import type { HeldNumber, OwnAnswer, PhoneDown, PhonePicture, PhoneQuestion, Receipt, SheetPicture } from "./protocol.ts";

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
  /** The page has shown it to the team (`lateShown`): it is not told again once the round is past. */
  readonly shown?: true;
}

/** A change the room could not take while the sheet is open: too large for now (`size`), or not one its question takes. */
export interface RefusedChange {
  readonly q: string;
  readonly given: Given | null;
  readonly why: Exclude<Extract<PhoneDown, { t: "refused" }>["why"], "late">;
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
  /**
   * The changes the room refused while the sheet is open, one per question; left out = none. One too large goes again once
   * a lock has made room for it; what is still here when the sheet is shut came too late.
   */
  readonly refused?: readonly RefusedChange[];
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
  /** The questions with a change that came too late, or that the room could not take while the round was open. */
  readonly late: readonly string[];
}

/** The answers with one confirmed: the newer version of its question stays. */
function withConfirmed(list: readonly ConfirmedAnswer[], answer: ConfirmedAnswer): readonly ConfirmedAnswer[] {
  const known = list.find((each) => each.q === answer.q);
  if (known === undefined) return [...list, answer];
  return known.n > answer.n ? list : list.map((each) => (each.q === answer.q ? answer : each));
}

const isSame = (one: Given | null, other: Given | null): boolean => JSON.stringify(one) === JSON.stringify(other);

/**
 * Returns a round's empty sheet, with the receipt when it was heard before the sheet was.
 * @param round - the sheet's key
 * @param receipt - the last receipt the phone heard
 */
export function newSheet(round: string, receipt: Receipt | null): PhoneSheet {
  return { round, shut: false, questions: [], confirmed: [], late: [], receipt: receipt?.round === round ? receipt.have : null };
}

/**
 * Returns the newest answer to a question the room confirmed; `undefined` = none.
 * @param sheet - the sheet
 * @param q - the question
 */
export function confirmedOn(sheet: PhoneSheet, q: string): ConfirmedAnswer | undefined {
  return sheet.confirmed.find((answer) => answer.q === q);
}

/** The sheet with other refused changes; none = left out. */
function withRefused(sheet: PhoneSheet, refused: readonly RefusedChange[]): PhoneSheet {
  // A fresh copy, so taking the key out of it leaves the given sheet as it was.
  const rest: { -readonly [K in keyof PhoneSheet]: PhoneSheet[K] } = { ...sheet };
  delete rest.refused;
  return refused.length === 0 ? rest : { ...rest, refused };
}

/**
 * Returns the sheet after a picture of its round: the picture's own answers join what was confirmed before, its questions
 * those shown before.
 * @param before - the sheet the phone had for the round, or an empty one
 * @param pictured - the sheet's part of the picture
 * @param picture - the room's picture
 */
export function sheetPictured(before: PhoneSheet, pictured: SheetPicture, picture: PhonePicture): PhoneSheet {
  const shown = [...earlierOn(picture.show), ...questionsOn(picture.show)];
  const owns: readonly OwnAnswer[] = [...(picture.own === undefined ? [] : [picture.own]), ...(picture.ownMore ?? []), ...pictured.own];
  const confirmed = owns.reduce((list, { q, n, given }) => (n === undefined ? list : withConfirmed(list, { q, n, given })), before.confirmed);
  const known = before.questions.filter((question) => !shown.some((each) => each.id === question.id));
  // A phone that reloaded has the round's list from the picture alone; the questions it was shown itself are whole.
  const listed = (pictured.questions ?? []).filter((question) => ![...known, ...shown].some((each) => each.id === question.id));
  const next: PhoneSheet = { ...before, shut: pictured.shut === true, questions: [...listed, ...known, ...shown], confirmed };
  return next.shut ? sheetClosed(next) : next;
}

/**
 * Returns the sheet once nothing more is taken: the changes the room refused, still waiting to go again, came too late.
 * @param sheet - the sheet
 */
export function sheetClosed(sheet: PhoneSheet): PhoneSheet {
  return (sheet.refused ?? []).reduce(sheetLate, withRefused(sheet, []));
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
 * Returns the sheet with a change that did not arrive in time; the last one of a question is kept, and one that says what
 * counts anyway is none.
 * @param sheet - the sheet
 * @param change - the question and what the team wanted to give
 */
export function sheetLate(sheet: PhoneSheet, { q, given }: Pick<LateChange, "q" | "given">): PhoneSheet {
  const others = sheet.late.filter((each) => each.q !== q);
  return { ...sheet, late: isSame(confirmedOn(sheet, q)?.given ?? null, given) ? others : [...others, { q, given }] };
}

/**
 * Returns the sheet with a change the room refused while it is open; once it is shut, the change came too late.
 * @param sheet - the sheet
 * @param change - the question, what the team wanted to give, and why it was refused
 */
export function sheetRefused(sheet: PhoneSheet, change: RefusedChange): PhoneSheet {
  return sheet.shut ? sheetLate(sheet, change) : withRefused(sheet, [...(sheet.refused ?? []).filter((each) => each.q !== change.q), change]);
}

/**
 * Returns the sheet without the refused change of a question: a newer one of it is on its way.
 * @param sheet - the sheet, if there is one
 * @param q - the question
 */
export function sheetRetried(sheet: PhoneSheet | null, q: string): PhoneSheet | null {
  return sheet?.refused === undefined ? sheet : withRefused(sheet, sheet.refused.filter((each) => each.q !== q));
}

/**
 * Returns the sheet with the quizmaster's receipt; one of another round says nothing about it.
 * @param sheet - the sheet
 * @param receipt - what the quizmaster's device holds
 */
export function sheetReceived(sheet: PhoneSheet, receipt: Receipt): PhoneSheet {
  return sheet.round === receipt.round ? { ...sheet, receipt: receipt.have } : sheet;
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
