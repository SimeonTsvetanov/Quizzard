// Every answer sheet a phone still has something to say about (docs/online/EARLIER-ANSWERS.md): the one of the round the
// room shows, and those of the rounds before it — a phone that was away while a round ended may come back when the next one
// is on, and a change it typed meanwhile must not go without a word. Pure parts of phone-model.ts; one sheet's own rules
// are in phone-sheet.ts.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import { type LateChange, type PhoneSheet, type RefusedChange, confirmedOn, newSheet, sheetClosed, sheetLate, sheetPictured, sheetReceived, sheetRefused } from "./phone-sheet.ts";
import type { PhonePicture, PhoneQuestion, Receipt } from "./protocol.ts";

/** The sheets of a phone's model. */
export interface PhoneSheets {
  /** The declared round's answer sheet, until the next round opens; `null` when the host keeps no sheet. */
  readonly sheet: PhoneSheet | null;
  /**
   * The sheets before it, the newest first: the last one always (a pad may still hold a draft of it, and the host may go
   * back into its round), an older one only while it has a late change the team was not shown.
   */
  readonly past: readonly PhoneSheet[];
  /** The last receipt heard, whichever round it is of: one may come while the room shows no sheet at all. */
  readonly receipt: Receipt | null;
}

/** The rounds' sheets alone: what most steps change. */
export type RoundSheets = Pick<PhoneSheets, "sheet" | "past">;

/** A change to a question of a round before the one on show that did not arrive in time. */
export interface LateAnswer {
  readonly question: PhoneQuestion;
  /** What the team wanted to give (`null` = cleared). */
  readonly given: Given | null;
  /** The answer that counts instead; `null` = none. */
  readonly counts: Given | null;
}

/** The shows that begin something new: what the phone was shown before belongs to the past. */
export const FRESH_SHOWS: readonly PhonePicture["show"]["at"][] = ["lobby", "round", "end"];

/** A phone without a sheet. */
export const NO_SHEETS: PhoneSheets = { sheet: null, past: [], receipt: null };

const isOn = (sheet: PhoneSheet, q: string): boolean => sheet.questions.some((question) => question.id === q);
const hasUnshown = (sheet: PhoneSheet): boolean => sheet.late.some((change) => change.shown !== true);

/** The phone's sheets, the newest first. */
const allOf = ({ sheet, past }: RoundSheets): readonly PhoneSheet[] => (sheet === null ? past : [sheet, ...past]);

/**
 * Returns the sheets after a whole picture: the picture's round goes on with the sheet the phone had for it, wherever it
 * was; the other rounds' are past.
 * @param before - the sheets the phone had
 * @param picture - the room's picture
 */
export function sheetsPictured(before: PhoneSheets, picture: PhonePicture): RoundSheets {
  const round = picture.sheet?.round;
  const past = allOf(before).filter((sheet) => sheet.round !== round).map(sheetClosed).filter((sheet, index) => index === 0 || hasUnshown(sheet));
  if (picture.sheet === undefined) return { sheet: null, past };
  const known = allOf(before).find((sheet) => sheet.round === round);
  return { sheet: sheetPictured(known ?? newSheet(picture.sheet.round, before.receipt), picture.sheet, picture), past };
}

/**
 * Tells whether a question was asked on a sheet that is past in a picture: what the phone typed for it then is of that
 * round, also when a new sheet asks the same question ("Start the game again").
 * @param before - the sheets the phone had when it was typed
 * @param picture - the room's picture now
 * @param q - the question
 */
export function isOfPastSheet({ sheet }: RoundSheets, picture: PhonePicture, q: string): boolean {
  return sheet !== null && picture.sheet !== undefined && picture.sheet.round !== sheet.round && isOn(sheet, q);
}

/**
 * Returns the sheets with a change that did not arrive in time, on the newest sheet that asked its question; the same
 * sheets when none did.
 * @param sheets - the phone's sheets
 * @param change - the question and what the team wanted to give
 * @param of - `isPast`: the change is of a round before the current sheet's
 */
export function lateOn({ sheet, past }: RoundSheets, change: Pick<LateChange, "q" | "given">, { isPast = false }: { readonly isPast?: boolean } = {}): RoundSheets {
  if (!isPast && sheet !== null && isOn(sheet, change.q)) return { sheet: sheetLate(sheet, change), past };
  const at = past.findIndex((each) => isOn(each, change.q));
  return { sheet, past: past.map((each, index) => (index === at ? sheetLate(each, change) : each)) };
}

/**
 * Returns the sheets once the room refused a change: as late, it is told; for its size or shape, it is kept while the
 * round's sheet is open.
 * @param sheets - the phone's sheets
 * @param change - the question, what the team wanted to give, and why it was refused
 */
export function refusedOn(sheets: RoundSheets, { q, given, why }: { readonly q: string; readonly given: Given | null; readonly why: RefusedChange["why"] | "late" }): RoundSheets {
  if (why === "late") return lateOn(sheets, { q, given });
  const { sheet, past } = sheets;
  return { sheet: sheet === null || !isOn(sheet, q) ? sheet : sheetRefused(sheet, { q, given, why }), past };
}

/**
 * Returns the sheets with the quizmaster's receipt on the sheet of its round.
 * @param sheets - the phone's sheets
 * @param receipt - what the quizmaster's device holds
 */
export function receiptOn({ sheet, past }: PhoneSheets, receipt: Receipt): PhoneSheets {
  return { sheet: sheet === null ? null : sheetReceived(sheet, receipt), past: past.map((each) => sheetReceived(each, receipt)), receipt };
}

/**
 * Returns the changes a sheet kept as late that can still arrive: the host looked at a question closed before, the phone
 * showed no sheet meanwhile, and now the same sheet is on show and open again. Not those the team was already told of.
 * @param before - the sheets before the picture
 * @param sheet - the picture's sheet
 */
export function backInTime(before: RoundSheets, sheet: PhoneSheet | null): readonly LateChange[] {
  if (sheet === null || sheet.shut || before.sheet?.round === sheet.round) return [];
  return sheet.late.filter((change) => change.shown !== true);
}

/** A sheet whose late changes the team has seen. */
function shown(sheet: PhoneSheet): PhoneSheet {
  return hasUnshown(sheet) ? { ...sheet, late: sheet.late.map((change) => ({ ...change, shown: true as const })) } : sheet;
}

/**
 * Whether the newest past sheet has only gone from the show and may come back ({@link backInTime}): it is not shut, and
 * nothing new has begun. Nothing of it is late yet.
 */
function isAway([newest]: readonly PhoneSheet[], picture: PhonePicture | null): boolean {
  return newest?.shut === false && picture !== null && picture.sheet === undefined && picture.show.at !== "question" && !FRESH_SHOWS.includes(picture.show.at);
}

/**
 * Returns the sheets once the page has shown the team its late changes, those it could show: of the sheet on show when it
 * is shut, and of the rounds before ({@link lateBefore}). They are not told again after the round.
 * @param sheets - the phone's sheets
 * @param picture - the room's picture; `null` = none yet
 */
export function lateShown({ sheet, past }: RoundSheets, picture: PhonePicture | null): RoundSheets {
  const newest = past.slice(0, 1);
  return { sheet: sheet?.shut === true ? shown(sheet) : sheet, past: isAway(past, picture) ? newest : newest.map(shown) };
}

/**
 * Returns the late changes of the rounds before the one on show that the team was not shown yet, the oldest round first;
 * none of a sheet that may come back.
 * @param sheets - the phone's sheets
 * @param picture - the room's picture; `null` = none yet
 */
export function lateBefore({ past }: RoundSheets, picture: PhonePicture | null): readonly LateAnswer[] {
  return past.slice(isAway(past, picture) ? 1 : 0).reverse().flatMap((sheet) =>
    sheet.late.flatMap(({ q, given, shown: isShown }) => {
      const question = sheet.questions.find((each) => each.id === q);
      return question === undefined || isShown === true ? [] : [{ question, given, counts: confirmedOn(sheet, q)?.given ?? null }];
    }),
  );
}
