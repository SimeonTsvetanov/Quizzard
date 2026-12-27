// How the team's answers stand on the phone (SPEC O3, O5, B4, §4b; online ARCHITECTURE §4 "Three answer states"; mock-ups
// P4a–P6c, PLAN ON-06c): read only from the phone's model (online-core `phoneModel`, one answer state per question on
// show) and the room's clock as the page counts it, never from what a pad shows. „Записано“ only for an answer the room
// confirmed, and on a screen of several questions only while none is on its way; final only by the room; a pad whose
// clock reached 0 locks itself and waits for the room. Pure: screen.ts picks the screen, the pads draw these.
import { type Given, type PhoneModel, type PhoneQuestion, type Result, phoneAnswerOf, phoneAnswerView, phoneRound, phoneTakes, questionsOn } from "@simeonts/quizzard-quiz-online-core";

/** An answer the room holds: `given` is `null` when the team cleared its answer. */
export interface Held {
  readonly given: Given | null;
}

/** What the line under a pad says. */
export type PadStatus =
  /** Nothing given yet. */
  | { readonly kind: "none" }
  /** Sent (or kept to send after the connection is back), no `saved` for it yet. */
  | { readonly kind: "sending" }
  /** Typed on the phone, not sent: „Запиши“ sends it; the answer the room holds still counts. */
  | { readonly kind: "draft"; readonly saved: Held | null }
  /** The room refused the last change for its shape or size; the answer it holds still counts. */
  | { readonly kind: "refused"; readonly why: "shape" | "size"; readonly saved: Held | null }
  /** The room confirmed this answer. */
  | { readonly kind: "saved"; readonly given: Given | null }
  /** The room's clock reached 0 on this phone; only the room makes the answer final. */
  | { readonly kind: "timeUp"; readonly saved: Held | null }
  /** The question's time ran out with nothing given, but it takes an answer until its round ends. */
  | { readonly kind: "timeSoft" }
  /** An earlier question of the round too far back for the room to take a change of it. */
  | { readonly kind: "tooFar" };

/** What a pad shows and whether it takes a change. */
export interface PadView {
  /** The team's answer as the pad shows it: the newest one on its way, else the one the room holds; `null` = none. */
  readonly given: Given | null;
  readonly status: PadStatus;
  /** The question takes a change now: the room is open, the answer not final, the clock not at 0. */
  readonly isOpen: boolean;
}

/** One question's final answer (P5, P5b). */
export interface FinalAnswer {
  readonly question: PhoneQuestion;
  /** The answer that counts: the one the room holds; `null` = none. */
  readonly own: Given | null;
  /** The change the room refused as late (P5b), else `null`. */
  readonly late: Held | null;
}

/** The final answers of the screen (P5, P5b): every question on show, in the show's order. */
export interface FinalView {
  readonly answers: readonly FinalAnswer[];
  /** The room's clock ran out (else the quizmaster closed the question first). */
  readonly byTime: boolean;
}

/** One question of the reveal: its result once the room relayed it (`null`: still waiting), and the team's answer. */
export interface RevealedItem {
  /** The question, when the phone was shown it. */
  readonly question: PhoneQuestion | null;
  readonly result: Result | null;
  /** The team's answer: the result's own, or before it came the one the room held. */
  readonly own: Given | null;
}

/** The reveal (P6a–P6c): one item per question of the screen, or per result when the phone was not shown its question. */
export interface RevealedView {
  readonly items: readonly RevealedItem[];
}

/**
 * Tells whether the clock on show is only shown: the question takes an answer after it too, until its round ends.
 * @param model - the phone's model
 */
export function isClockSoft(model: PhoneModel): boolean {
  return model.picture?.show.at === "question" && model.picture.show.soft === true;
}

/** The pad of a question of the open round the room asks no more (more than two dozen back): its answer, not to change. */
function tooFarView(model: PhoneModel, q: string | undefined): PadView | null {
  const item = model.sheet?.shut === false ? phoneRound(model).find((each) => each.question.id === q) : undefined;
  return item === undefined || item.isOpen ? null : { given: item.view?.given ?? null, status: { kind: "tooFar" }, isOpen: false };
}

/**
 * Returns how the pad of a question on show stands.
 * @param model - the phone's model
 * @param options - `leftMs`: the room's clock as the page counts it (`null`: no clock runs, or it is another question's); `isDraft`: the pad holds
 * typed words that differ from the answer it shows; `q`: the question (left out: the show's own `q`)
 */
export function padViewOf(model: PhoneModel, options: { readonly leftMs: number | null; readonly isDraft: boolean; readonly q?: string }): PadView {
  const { leftMs, isDraft, q } = options;
  const answer = phoneAnswerOf(model, q);
  const tooFar = answer === null ? tooFarView(model, q) : null;
  if (tooFar !== null) return tooFar;
  const shown = phoneAnswerView(model, q);
  const given = shown?.given ?? null;
  const saved = answer?.saved ?? null;
  const isOpen = phoneTakes(model, leftMs, q);
  // Only the clock stops it: the pad locks itself and waits for the room.
  if (!isOpen && phoneTakes(model, null, q)) return { given, status: { kind: "timeUp", saved }, isOpen };
  const status = statusOf(shown?.state ?? null, { saved, refused: answer?.refused ?? null, isDraft });
  return { given, status: isOpen && leftMs === 0 && status.kind === "none" ? { kind: "timeSoft" } : status, isOpen };
}

/** The line under an open pad: sending first (B4), then what is typed, a refusal, what the room holds. */
function statusOf(shown: "sending" | "saved" | "final" | null, answer: { readonly saved: Held | null; readonly refused: string | null; readonly isDraft: boolean }): PadStatus {
  const { saved, refused } = answer;
  if (shown === "sending") return { kind: "sending" };
  if (answer.isDraft) return { kind: "draft", saved };
  if (refused === "shape" || refused === "size") return { kind: "refused", why: refused, saved };
  return saved === null ? { kind: "none" } : { kind: "saved", given: saved.given };
}

/** Which line a screen of several questions shows first: the clock at 0, anything on its way, typed, refused, saved. */
const SCREEN_ORDER: readonly PadStatus["kind"][] = ["timeUp", "sending", "draft", "refused", "saved"];

/**
 * Returns the one save line of a screen of several questions: „Записано“ only when no answer of the screen is on its
 * way, typed and not sent, or refused — and at least one is saved.
 * @param views - each question's pad view, in the show's order
 */
export function screenStatusOf(views: readonly PadView[]): PadStatus {
  for (const kind of SCREEN_ORDER) {
    const found = views.find((view) => view.status.kind === kind);
    if (found !== undefined) return found.status;
  }
  return { kind: "none" };
}

/**
 * Tells whether the room holds the team's answers — on show and to the round's earlier questions — and none is on its
 * way: the line under the banner of P7.
 * @param model - the phone's model
 */
export function isAnswerInRoom(model: PhoneModel): boolean {
  const views = [...model.answers, ...model.earlier].map((answer) => phoneAnswerView(model, answer.q));
  return views.some((view) => view !== null) && views.every((view) => view?.state !== "sending");
}

/**
 * Returns the final answers of the questions on show, or `null` while they are not final (only the room makes them so).
 * @param model - the phone's model
 */
export function finalOf(model: PhoneModel): FinalView | null {
  const { answers, picture } = model;
  if (picture === null || answers.length === 0 || !answers.every((answer) => answer.final)) return null;
  const byTime = picture.ends !== null && picture.now >= picture.ends;
  const finals = questionsOn(picture.show).flatMap((question) => {
    const answer = answers.find((each) => each.q === question.id);
    return answer === undefined ? [] : [{ question, own: answer.saved?.given ?? null, late: answer.late }];
  });
  return { answers: finals, byTime };
}

/**
 * Returns the final answers of the questions the room showed last, while it waits after them (the stage stays on the
 * closed question): the team still sees what it gave. `null` when no question was shown since the round began.
 * @param model - the phone's model
 */
export function waitedOf(model: PhoneModel): FinalView | null {
  if (model.asked.length === 0) return null;
  return { answers: model.asked.map((each) => ({ question: each.question, own: each.own, late: null })), byTime: false };
}

/**
 * Returns the reveal to show: the room relayed a result since the screen's questions were shown, and they are not open
 * any more (the next screen clears it). Each question of the screen is an item, its result once it came; a result of a
 * question the phone was not shown (it came back later) is an item of its own, without the question's words.
 * @param model - the phone's model
 */
export function revealedOf(model: PhoneModel): RevealedView | null {
  const { results, asked, picture } = model;
  if (results.length === 0 || picture === null) return null;
  const { show } = picture;
  const shown = questionsOn(show).map((question) => question.id);
  const isWaiting = show.at === "wait" || (show.at === "question" && picture.state !== "open" && results.some((result) => shown.includes(result.q)));
  if (!isWaiting) return null;
  const resultOf = (q: string): Result | null => results.find((result) => result.q === q) ?? null;
  const isAnyResult = asked.some((each) => resultOf(each.question.id) !== null);
  // Results stay through the round (its points screen lists them): a wait after a question shows its final answers
  // until its own result comes, never the round's older results.
  if (!isAnyResult && asked.length > 0) return null;
  if (!isAnyResult) return { items: results.map((result) => ({ question: null, result, own: result.own })) };
  return {
    items: asked.map((each) => {
      const result = resultOf(each.question.id);
      return { question: each.question, result, own: result === null ? each.own : result.own };
    }),
  };
}
