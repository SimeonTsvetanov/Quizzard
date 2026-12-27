// The questions of a round's sheet as the room keeps and tells them (docs/online/EARLIER-ANSWERS.md): their words are
// kept with the sheet, so a phone that reloads once the round is over can still list them with the team's answers; and a
// phone's picture is cut until it fits its frame. The host is never sent them. Pure; parts of `roomStep`.
import { PHONE_DOWN_MAX_BYTES, RESULT_TEXT_MAX, ROUND_QUESTIONS_MAX, cutText, utf8Length } from "./limits.ts";
import type { FrozenSet, OwnAnswer, PhonePicture, PhoneQuestion, SheetPicture } from "./protocol.ts";
import type { Frozen } from "./room-data.ts";

/** A question with its words cut to `max` characters. */
const cutQuestion = (question: PhoneQuestion, max: number): PhoneQuestion => ({ ...question, text: cutText(question.text, max) });

/**
 * Returns the questions of a round's sheet shown so far, as its next lock keeps them.
 * @param frozen - what the last lock kept; `null` = nothing yet
 * @param shown - the questions of the show now, the screen's and the earlier ones
 */
export function askedSoFar(frozen: Frozen | null, shown: readonly PhoneQuestion[]): readonly PhoneQuestion[] {
  const before = (frozen?.asked ?? []).filter((question) => !shown.some((each) => each.id === question.id));
  return [...before, ...shown.map((question) => cutQuestion(question, RESULT_TEXT_MAX))].slice(-ROUND_QUESTIONS_MAX);
}

/**
 * Returns a frozen set as the host is sent it: without the questions' words, which its quiz has.
 * @param frozen - the row's frozen set
 */
export function forHost(frozen: Frozen): FrozenSet {
  // A fresh copy, so taking the key out of it leaves the row as it was.
  const set: { -readonly [K in keyof Frozen]: Frozen[K] } = { ...frozen };
  delete set.asked;
  return set;
}

/** A question as a seat's list needs it: of a choice only the options the team picked. */
function listed(question: PhoneQuestion, own: OwnAnswer | undefined): PhoneQuestion {
  const given = own?.given ?? null;
  const picked = given?.type === "choice" ? (question.options ?? []).filter((option) => given.picked.includes(option.id)) : [];
  const rest: { -readonly [K in keyof PhoneQuestion]: PhoneQuestion[K] } = { ...question };
  delete rest.options;
  return picked.length === 0 ? rest : { ...rest, options: picked };
}

/**
 * Returns a shut sheet's part of a picture with its questions that the show does not carry; an open one's as it is.
 * @param sheet - the sheet's part of a seat's picture
 * @param frozen - what the row holds
 * @param shown - the questions of the show
 */
export function withQuestions(sheet: SheetPicture, frozen: Frozen | null, shown: readonly PhoneQuestion[]): SheetPicture {
  const questions = (frozen?.asked ?? []).filter((question) => !shown.some((each) => each.id === question.id));
  if (sheet.shut !== true || questions.length === 0) return sheet;
  return { ...sheet, questions: questions.map((question) => listed(question, sheet.own.find((own) => own.q === question.id))) };
}

/** Room left for the envelope of the frame that carries a picture (`joined` with its token). */
const ENVELOPE_BYTES = 256;

/** How long the words of a shut sheet's questions may be when the picture is too large with them: shorter, then none. */
const SHORTER_WORDS = [60, 0] as const;

/** The picture without one question that is not on the screen, nor the seat's answer to it. */
function withoutQuestion(picture: PhonePicture, sheet: SheetPicture, q: string): PhonePicture {
  const { questions = [], ...rest } = sheet;
  const listedStill = questions.filter((question) => question.id !== q);
  const cut: PhonePicture = { ...picture, sheet: { ...rest, own: sheet.own.filter((own) => own.q !== q), ...(listedStill.length === 0 ? {} : { questions: listedStill }) } };
  if (picture.show.at !== "question" || picture.show.earlier === undefined) return cut;
  const { earlier, ...show } = picture.show;
  const kept = earlier.filter((question) => question.id !== q);
  return { ...cut, show: kept.length === 0 ? show : { ...show, earlier: kept } };
}

const isTooLarge = (picture: PhonePicture): boolean => utf8Length(JSON.stringify(picture)) > PHONE_DOWN_MAX_BYTES - ENVELOPE_BYTES;

/**
 * Returns a phone's picture that fits {@link PHONE_DOWN_MAX_BYTES}: while it does not, the words of a shut sheet's
 * questions are cut shorter (their numbers and the answers stay), then the round's oldest question that
 * is not on the screen is left out, with the seat's answer to it. The room keeps that answer and the host gets it; the
 * phone just cannot change it. Only two dozen answers near the length limit come to that.
 * @param picture - the picture
 */
export function fitPicture(picture: PhonePicture): PhonePicture {
  let fit = picture;
  for (const max of SHORTER_WORDS) {
    if (fit.sheet?.questions === undefined || !isTooLarge(fit)) break;
    fit = { ...fit, sheet: { ...fit.sheet, questions: fit.sheet.questions.map((question) => cutQuestion(question, max)) } };
  }
  while (fit.sheet !== undefined && isTooLarge(fit)) {
    const earlier = fit.show.at === "question" ? (fit.show.earlier ?? []).map((question) => question.id) : [];
    const oldest = fit.sheet.own.find((own) => !earlier.includes(own.q))?.q ?? earlier[0];
    if (oldest === undefined) return fit;
    fit = withoutQuestion(fit, fit.sheet, oldest);
  }
  return fit;
}
