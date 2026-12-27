// Which of the round's questions the phone shows (docs/online/EARLIER-ANSWERS.md §4): the one on the big screen, or one
// the team stays on — an earlier question it opened, or the question it was in the middle of when the quizmaster moved
// on. The quizmaster's move never takes a question away; only the team goes back. Beside it, what the strip of the
// round's questions says of each. Pure: read from the phone's model; views/strip.ts and views/round-ways.ts draw it.
import { type PhoneModel, type RoundItem, phoneAnswerOf, phoneRound } from "@simeonts/quizzard-quiz-online-core";

/** The question the phone stays on in place of the one on the big screen. */
export interface Viewed {
  readonly q: string;
  /** The question on the big screen when the team left it: another one there now means the quizmaster moved on. */
  readonly from: string;
}

/** How the team's answer to a question of the strip stands: `unsaved` = the room did not take its last change. */
export type ChipState = "answered" | "sending" | "unsaved" | "empty";

/** One question of the strip. */
export interface Chip {
  readonly q: string;
  readonly no: number;
  readonly state: ChipState;
  /** It is on the big screen now. */
  readonly isLive: boolean;
  /** It is the one the phone shows. */
  readonly isViewed: boolean;
}

/** The round's questions as the phone moves among them. */
export interface Strip {
  readonly chips: readonly Chip[];
  /** The question on the big screen now: its number. */
  readonly liveNo: number;
  /** The phone shows the question on the big screen. */
  readonly isLive: boolean;
  /** The quizmaster went on to another question since the team left the one on the big screen. */
  readonly isMoved: boolean;
  /** The earlier questions without an answer that can still get one, in their order. */
  readonly todo: readonly string[];
}

/**
 * Returns the question on the big screen while the round's other questions can be answered too; `null` on any other
 * screen, with an older host, and on a Golden pyramid (all of its questions are on the screen, its clock is hard).
 * @param model - the phone's model
 */
export function liveQuestion(model: PhoneModel): string | null {
  const show = model.picture?.show;
  return show?.at === "question" && show.soft === true && model.sheet?.shut === false ? show.q.id : null;
}

/**
 * Returns the question the phone stays on after a change of its model: the one it stayed on, while the round is open and
 * until it is on the big screen itself; or the question just left by the quizmaster, when the team was using it.
 * @param viewed - the question the phone stayed on, or `null` when it followed the big screen
 * @param models - the phone's model before and after the change
 * @param isInUse - the team is typing in a field, or a window is open
 */
export function viewedAfter(viewed: Viewed | null, models: { readonly before: PhoneModel; readonly after: PhoneModel }, isInUse: boolean): Viewed | null {
  const { before, after } = models;
  const live = liveQuestion(after);
  if (live === null) return null;
  const was = liveQuestion(before);
  const staying = viewed ?? (isInUse && was !== null ? { q: was, from: was } : null);
  if (staying === null || staying.q === live) return null;
  return after.sheet?.questions.some((question) => question.id === staying.q) === true ? staying : null;
}

/** How the team's answer to one question stands. */
function chipState(model: PhoneModel, { question, view }: RoundItem): ChipState {
  if (view?.state === "sending") return "sending";
  if (phoneAnswerOf(model, question.id)?.refused != null) return "unsaved";
  return hasAnswer(view) ? "answered" : "empty";
}

/** Whether there is an answer, not a cleared one. */
const hasAnswer = (view: RoundItem["view"]): boolean => view !== null && view.given !== null;

/**
 * Returns the strip of the round's questions; `null` when the round has no other question to go to.
 * @param model - the phone's model
 * @param viewed - the question the phone stays on, or `null` = the one on the big screen
 */
export function stripOf(model: PhoneModel, viewed: Viewed | null): Strip | null {
  const live = liveQuestion(model);
  const items = phoneRound(model);
  const onScreen = items.find((item) => item.question.id === live);
  if (live === null || onScreen === undefined || items.length < 2) return null;
  const shown = viewed?.q ?? live;
  return {
    chips: items.map((item) => ({ q: item.question.id, no: item.question.no, state: chipState(model, item), isLive: item === onScreen, isViewed: item.question.id === shown })),
    liveNo: onScreen.question.no,
    isLive: shown === live,
    isMoved: viewed !== null && viewed.from !== live,
    todo: items.filter((item) => item !== onScreen && item.isOpen && !hasAnswer(item.view)).map((item) => item.question.id),
  };
}
