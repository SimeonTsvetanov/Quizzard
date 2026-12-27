// What the phones get after the reveal (docs/online/ARCHITECTURE.md §6 steps 7, 9; SPEC O4): the right answer as one
// line of text, and the host's `result` split into frames that each fit the room's limit. Used by the host's device;
// the room relays each seat's result to its phone and keeps none.
import { type Question, type RevealLabels, choiceReveal, digitReveal, listReveal, numberReveal, openReveal, trueFalseReveal } from "@simeonts/quizzard-quiz-core/play";
import { HOST_FRAME_MAX_BYTES, RIGHT_MAX_BYTES, RIGHT_TEXT_MAX, cutText, fitsBytes, utf8Length } from "./limits.ts";
import { type HostUp, type Receipt, type Result, type Seat, wrapFrame } from "./protocol.ts";

/** The host's frame that carries results to the phones. */
export type ResultMessage = Extract<HostUp, { t: "result" }>;
/** The host's frame that tells the phones what the quizmaster's device holds of their round. */
export type ReceiptMessage = Extract<HostUp, { t: "receipt" }>;

/** The reveal text of each answer type a phone answers: the core's own words, as the answer-type registry has them. */
function revealOf(question: Question, labels: RevealLabels): string {
  const { answer } = question;
  switch (answer.type) {
    case "choice":
      return choiceReveal(answer);
    case "trueFalse":
      return trueFalseReveal(answer, labels);
    case "open":
      return openReveal(answer);
    case "number":
      return numberReveal(answer, labels);
    case "digit":
      return digitReveal(answer);
    case "list":
      return listReveal(answer);
    default:
      return "";
  }
}

/** The most bytes a text takes as a JSON string, quotes and escapes included. */
const jsonBytes = (text: string): number => utf8Length(JSON.stringify(text));

/** Cuts a text, whole characters only, so that it takes at most `maxBytes` as a JSON string. */
function cutToJsonBytes(text: string, maxBytes: number): string {
  if (jsonBytes(text) <= maxBytes) return text;
  // The two quotes, then each character's own bytes: JSON escapes one character at a time, so the sizes add up.
  let used = 2;
  let kept = "";
  for (const { segment } of new Intl.Segmenter().segment(text)) {
    used += jsonBytes(segment) - 2;
    if (used > maxBytes) break;
    kept += segment;
  }
  return kept;
}

/**
 * Returns a question's right answer as the phones show it after the reveal (a `Result`'s `right`): the core's reveal
 * text of its answer type — the right options, "True" or "False", the text, the number with its unit, the digit, every
 * accepted answer of a list — cut to {@link RIGHT_TEXT_MAX} characters and {@link RIGHT_MAX_BYTES} bytes.
 * @param question - the question of the host's quiz
 * @param labels - "True", "False" and the number format, in the quiz's language
 * @returns "" for an answer type a phone does not answer
 */
export function rightText(question: Question, labels: RevealLabels): string {
  return cutToJsonBytes(cutText(revealOf(question, labels), RIGHT_TEXT_MAX), RIGHT_MAX_BYTES);
}

/** A host's frame that carries something for each seat. */
type SeatMessage<T> = HostUp & { readonly n: number; readonly to: Readonly<Record<Seat, T>> };

/**
 * Splits what the seats are told into frames that each fit {@link HOST_FRAME_MAX_BYTES}: as many seats in a frame as
 * fit, in the seats' order, each frame with the next running number from `n0`.
 */
function seatFrames<T, M extends SeatMessage<T>>(to: Readonly<Record<Seat, T>>, n0: number, frameOf: (n: number, to: Readonly<Record<Seat, T>>) => M): readonly M[] {
  const fits = (frame: M): boolean => fitsBytes(wrapFrame(frame), HOST_FRAME_MAX_BYTES);
  const frames: M[] = [];
  let batch: Record<Seat, T> = {};
  for (const [key, told] of Object.entries(to)) {
    const seat = Number(key);
    const n = n0 + frames.length;
    const grown = { ...batch, [seat]: told };
    if (fits(frameOf(n, grown))) {
      batch = grown;
      continue;
    }
    if (Object.keys(batch).length === 0) throw new RangeError(`What seat ${key} is told does not fit one frame`);
    frames.push(frameOf(n, batch));
    batch = { [seat]: told };
    if (!fits(frameOf(n + 1, batch))) throw new RangeError(`What seat ${key} is told does not fit one frame`);
  }
  if (Object.keys(batch).length > 0) frames.push(frameOf(n0 + frames.length, batch));
  return frames;
}

/**
 * Splits the results of one reveal into `result` frames that each fit {@link HOST_FRAME_MAX_BYTES}: as many seats in a
 * frame as fit, in the seats' order, each frame with the next running number from `n0`.
 * @param to - each seat's result
 * @param n0 - the running number of the first frame
 * @returns none for no results
 * @throws {@link RangeError} when one seat's result alone does not fit — never for a `right` from {@link rightText} and
 * an `own` answer accepted by `isGivenFor`
 */
export function resultFrames(to: Readonly<Record<Seat, Result>>, n0: number): readonly ResultMessage[] {
  return seatFrames(to, n0, (n, batch): ResultMessage => ({ t: "result", n, to: batch }));
}

/**
 * Splits the receipts of a round's sheet into `receipt` frames, as {@link resultFrames} splits results.
 * @param to - each seat's receipt, of at most `ROUND_QUESTIONS_MAX` answers
 * @param n0 - the running number of the first frame
 * @returns none for no receipts
 */
export function receiptFrames(to: Readonly<Record<Seat, Receipt>>, n0: number): readonly ReceiptMessage[] {
  return seatFrames(to, n0, (n, batch): ReceiptMessage => ({ t: "receipt", n, to: batch }));
}
