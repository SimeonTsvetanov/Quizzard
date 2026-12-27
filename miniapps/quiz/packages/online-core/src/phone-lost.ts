// The answers a phone had on their way when its socket was lost (docs/online/ARCHITECTURE.md §4 "Running numbers";
// EARLIER-ANSWERS.md): the room's picture after `back` says which it has. The others go out again where the room still
// takes them; where it does not, the team is told — none is dropped without a word. And when the changes the room had no
// place for may go again. Pure parts of phone-model.ts.
import { type PhoneAnswer, type Sending, earlierOn, isTaking, questionsOn } from "./phone-answers.ts";
import { type RoundSheets, isOfPastSheet } from "./phone-sheets.ts";
import type { OwnAnswer, PhonePicture } from "./protocol.ts";

/** The answers on their way as a picture sorts them, each question's newest, in the order they were typed. */
export interface Lost {
  /** Sent again, with their numbers. */
  readonly again: readonly Sending[];
  /** Too late: their question is not taken any more. */
  readonly late: readonly Sending[];
  /** Of a round before the picture's: too late there. */
  readonly past: readonly Sending[];
  /** The room heard them and refused them (a later answer is applied, these are not): it had no place for them. */
  readonly refused: readonly Sending[];
}

/** Whether the room passed an answer over: its numbers have moved on, yet on the round's sheet it holds none as new. */
function isPassedOver({ sheet }: RoundSheets, picture: PhonePicture, { q, n }: Sending): boolean {
  if (picture.sheet === undefined || picture.sheet.round !== sheet?.round || n > picture.n) return false;
  const owns: readonly OwnAnswer[] = [...(picture.own === undefined ? [] : [picture.own]), ...(picture.ownMore ?? []), ...picture.sheet.own];
  const own = owns.find((each) => each.q === q);
  // An answer the picture leaves out for its size is no refusal; its question is left out of the show with it.
  const isListed = picture.sheet.shut === true || [...questionsOn(picture.show), ...earlierOn(picture.show)].some((question) => question.id === q);
  return own === undefined ? isListed : (own.n ?? n) < n;
}

/**
 * Sorts the answers on their way when the socket was lost by the picture that came after `back`.
 * @param before - the phone's sheets and what it had sent before the picture
 * @param picture - the room's picture
 * @param answers - the answers to the picture's questions, on the screen and earlier
 */
export function lostWithSocket(before: RoundSheets & { readonly sending: readonly Sending[] }, picture: PhonePicture, answers: readonly PhoneAnswer[]): Lost {
  const { sending } = before;
  const newest = sending.filter((sent) => !sending.some((later) => later.q === sent.q && later.n > sent.n));
  const lost = newest.filter((sent) => sent.n > picture.n);
  const isPast = (sent: Sending): boolean => isOfPastSheet(before, picture, sent.q);
  const isTaken = (sent: Sending): boolean => isTaking(picture) && answers.some((answer) => answer.q === sent.q && !answer.final);
  return {
    again: lost.filter((sent) => !isPast(sent) && isTaken(sent)),
    late: lost.filter((sent) => !isPast(sent) && !isTaken(sent)),
    past: lost.filter(isPast),
    refused: newest.filter((sent) => isPassedOver(before, picture, sent)),
  };
}

/**
 * Tells whether the room has gathered the round's sheet between two pictures, so a socket has room again: it is locked, or
 * another question is on the screen (the phone was away for the lock).
 * @param before - the picture before
 * @param picture - the picture now, of the same round
 */
export function hasLocked(before: PhonePicture | null, picture: PhonePicture): boolean {
  if (before === null || before.state === "locked") return false;
  return picture.state === "locked" || questionsOn(before.show)[0]?.id !== questionsOn(picture.show)[0]?.id;
}
