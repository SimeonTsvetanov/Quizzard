// How the team's answer stands on the phone (SPEC O3, O5, B4, §4b; online ARCHITECTURE §4 "Three answer states"; mock-ups
// P4a–P6c): read only from the phone's model (online-core `phoneModel`) and the room's clock as the page counts it, never
// from what a pad shows. „Записано“ only for the answer the room confirmed; final only by the room; a pad whose clock
// reached 0 locks itself and waits for the room. Pure: screen.ts picks the screen, the pads draw these.
import { type Given, type PhoneModel, type PhoneQuestion, type Result, phoneAnswerView } from "@simeonts/quizzard-quiz-online-core";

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
  | { readonly kind: "timeUp"; readonly saved: Held | null };

/** What a pad shows and whether it takes a change. */
export interface PadView {
  /** The team's answer as the pad shows it: the newest one on its way, else the one the room holds; `null` = none. */
  readonly given: Given | null;
  readonly status: PadStatus;
  /** The question takes a change now: the room is open, the answer not final, the clock not at 0. */
  readonly isOpen: boolean;
}

/** The final answer of a question (P5, P5b). */
export interface FinalView {
  /** The answer that counts: the one the room holds; `null` = none. */
  readonly own: Given | null;
  /** The change the room refused as late (P5b), else `null`. */
  readonly late: Held | null;
  /** The room's clock ran out (else the quizmaster closed the question first). */
  readonly byTime: boolean;
}

/** The reveal (P6a–P6c): the result the room relayed, and its question when the phone was shown it. */
export interface RevealedView {
  readonly result: Result;
  readonly question: PhoneQuestion | null;
}

/** The answer the room holds for the question on show, or `null` when it holds none. */
function heldOf(model: PhoneModel): Held | null {
  return model.answer?.saved ?? null;
}

/**
 * Returns how the pad of the question on show stands.
 * @param model - the phone's model
 * @param options - `leftMs`: the room's clock as the page counts it (`null`: no clock runs); `isDraft`: the pad holds
 * typed words that differ from the answer it shows
 */
export function padViewOf(model: PhoneModel, options: { readonly leftMs: number | null; readonly isDraft: boolean }): PadView {
  const shown = phoneAnswerView(model);
  const given = shown?.given ?? null;
  const saved = heldOf(model);
  const isRoomOpen = model.picture?.state === "open" && model.answer !== null && !model.answer.final;
  if (isRoomOpen && options.leftMs === 0) return { given, status: { kind: "timeUp", saved }, isOpen: false };
  return { given, status: statusOf(model, shown?.state ?? null, options.isDraft), isOpen: isRoomOpen };
}

/** The line under an open pad: sending first (B4), then what is typed, a refusal, what the room holds. */
function statusOf(model: PhoneModel, shown: "sending" | "saved" | "final" | null, isDraft: boolean): PadStatus {
  const saved = heldOf(model);
  if (shown === "sending") return { kind: "sending" };
  if (isDraft) return { kind: "draft", saved };
  const why = model.answer?.refused;
  if (why === "shape" || why === "size") return { kind: "refused", why, saved };
  return saved === null ? { kind: "none" } : { kind: "saved", given: saved.given };
}

/**
 * Returns the final answer of the question on show, or `null` while it is not final (only the room makes it so).
 * @param model - the phone's model
 */
export function finalOf(model: PhoneModel): FinalView | null {
  const { answer, picture } = model;
  if (answer === null || !answer.final || picture === null) return null;
  const byTime = picture.ends !== null && picture.now >= picture.ends;
  return { own: heldOf(model)?.given ?? null, late: answer.late, byTime };
}

/**
 * Returns the reveal to show: the room relayed a result since the last question was shown, and that question is not
 * open any more (the next one clears it).
 * @param model - the phone's model
 */
export function revealedOf(model: PhoneModel): RevealedView | null {
  const { result, asked, picture } = model;
  if (result === null || picture === null) return null;
  const { show } = picture;
  const isWaiting = show.at === "wait" || (show.at === "question" && show.q.id === result.q && picture.state !== "open");
  if (!isWaiting) return null;
  return { result, question: asked?.id === result.q ? asked : null };
}
