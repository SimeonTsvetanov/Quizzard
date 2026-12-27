// The round is over (docs/online/EARLIER-ANSWERS.md §4): the team's answers of the round one under the other, and whether
// the quizmaster has them — said only once the quizmaster's own device named each (online-core `phoneHandedIn`). An
// answer that is not there is said on every screen while the round's points can still be put right. Pure: read from the
// phone's model; screen.ts picks the screen, views/handed.ts and the page's frame draw it.
import { type Given, type PhoneModel, type PhoneQuestion, phoneHandedIn, phoneRound } from "@simeonts/quizzard-quiz-online-core";

/** One question of the round just left, with the team's answer to it. */
export interface HandedRow {
  readonly question: PhoneQuestion;
  /** The answer that counts; `null` = none. */
  readonly own: Given | null;
  /** A change that did not arrive before the round ended (P5b); `null` = none, `given` `null` = the answer cleared. */
  readonly late: { readonly given: Given | null } | null;
  /** The quizmaster's device does not have this answer, or only an older one. */
  readonly isMissing: boolean;
}

/** The round's sheet once the quizmaster left its questions. */
export interface Handed {
  /** The sheet's name: another round's is another screen. */
  readonly round: string;
  /** `waiting`: the quizmaster's device has not said yet what it has. */
  readonly state: "waiting" | "held" | "missing";
  /** Empty for a phone that came back after the round: it knows that the answers are there, not the round's questions. */
  readonly rows: readonly HandedRow[];
  /** How many of the rows have an answer. */
  readonly answered: number;
}

/**
 * Returns the round just handed in, with the team's answers; `null` while its questions are open, without a sheet, and
 * for a phone that knows neither a question nor an answer of the round (its team joined after it).
 * @param model - the phone's model
 */
export function handedOf(model: PhoneModel): Handed | null {
  const handed = phoneHandedIn(model);
  const items = phoneRound(model);
  if (handed === null || model.sheet === null || items.length + handed.sent === 0) return null;
  const { round, late } = model.sheet;
  const rows = items.map(({ question, view }): HandedRow => ({
    question, own: view?.given ?? null, late: late.find((change) => change.q === question.id) ?? null, isMissing: handed.missing.includes(question.id),
  }));
  return { round, state: handed.state, rows, answered: rows.filter((row) => row.own !== null).length };
}

/** The shows around a round's answers and points: an answer the quizmaster lacks can still be put right on them. */
const FIXABLE_SHOWS: readonly string[] = ["question", "wait", "answers", "answer", "score", "board", "break", "black"];

/**
 * Returns how many of the team's answers the quizmaster's device does not have; 0 while it has not said, when it has
 * them all, and once the next round began or the quiz ended.
 * @param model - the phone's model
 */
export function missingCount(model: PhoneModel): number {
  const at = model.picture?.show.at;
  if (at === undefined || !FIXABLE_SHOWS.includes(at)) return 0;
  return phoneHandedIn(model)?.missing.length ?? 0;
}

/** A change that did not arrive before its round ended, to be said by its question's number. */
export interface LateNote {
  /** The question's number in its round. */
  readonly no: number;
  /** An earlier answer counts in its place; without one the question has none. */
  readonly hasEarlier: boolean;
}

/** The shows a round ends on, and the ones the next round begins with: later the round's own answers are on the screen. */
const LATE_SHOWS: readonly string[] = ["question", "wait", "answers", "round"];

/**
 * Returns the changes of the round that is over which came too late, for a screen that does not list the round's answers.
 * @param model - the phone's model
 */
export function lateNotes(model: PhoneModel): readonly LateNote[] {
  const { sheet, picture } = model;
  if (sheet?.shut !== true || picture === null || !LATE_SHOWS.includes(picture.show.at)) return [];
  return sheet.late.flatMap(({ q }): LateNote[] => {
    const question = [...sheet.questions, ...model.seen].find((each) => each.id === q);
    return question === undefined ? [] : [{ no: question.no, hasEarlier: sheet.confirmed.some((answer) => answer.q === q && answer.given !== null) }];
  });
}
