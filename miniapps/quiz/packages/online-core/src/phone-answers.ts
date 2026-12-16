// The phone's answer to each question on show (docs/online/ARCHITECTURE.md §4 "Three answer states"; PLAN ON-06c): a
// screen asks one question, or several at once (the Golden pyramid's `q` and `more`), and the phone keeps one answer
// state per question — what the room confirmed, whether it is final, a refusal. Pure parts of phone-model.ts.
import type { Given } from "@simeonts/quizzard-quiz-core/play";
import type { OwnAnswer, PhoneDown, PhonePicture, PhoneQuestion, Show } from "./protocol.ts";

/** An answer sent and not yet answered by the room. */
export interface Sending {
  readonly q: string;
  readonly n: number;
  readonly given: Given | null;
}

/** The team's answer to one question on show. */
export interface PhoneAnswer {
  readonly q: string;
  /** The answer the room confirmed last (`null`: none yet). */
  readonly saved: { readonly given: Given | null } | null;
  /** The room is locked, its deadline passed, or it refused an answer as late: the saved answer counts. */
  readonly final: boolean;
  /** Why the room refused the last answer to this question it refused. */
  readonly refused: Extract<PhoneDown, { t: "refused" }>["why"] | null;
  /** The change the room refused as late, when it did (P5b: "did not arrive in time"); the saved answer counts. */
  readonly late: { readonly given: Given | null } | null;
}

/** A question the room showed last, with the team's answer to it as the phone last knew it (for the reveal). */
export interface Asked {
  readonly question: PhoneQuestion;
  /** The answer the room held for the team; `null` = none. */
  readonly own: Given | null;
}

/** How one answer looks on the phone (ARCHITECTURE §4): sending, saved, or final. */
export interface PhoneAnswerView {
  readonly given: Given | null;
  readonly state: "sending" | "saved" | "final";
}

/**
 * Returns the questions a show asks, in its order: its `q`, then its `more`.
 * @param show - what the room shows
 * @returns none when no question is on show
 */
export function questionsOn(show: Show): readonly PhoneQuestion[] {
  return show.at === "question" ? [show.q, ...(show.more ?? [])] : [];
}

/**
 * Returns the answers with the one to question `q` changed; the same answers when none is to `q`.
 * @param answers - the answers on show
 * @param q - the question
 * @param change - the new answer from the old one
 */
export function changeAnswer(answers: readonly PhoneAnswer[], q: string, change: (answer: PhoneAnswer) => PhoneAnswer): readonly PhoneAnswer[] {
  return answers.some((answer) => answer.q === q) ? answers.map((answer) => (answer.q === q ? change(answer) : answer)) : answers;
}

/**
 * Returns the answers of a whole picture: one per question on show while the room is open or locked on them, with the
 * room's own answers (`own`, `ownMore`); a refusal the phone heard of before is kept.
 * @param picture - the room's picture
 * @param before - the answers the phone had
 */
export function picturedAnswers(picture: PhonePicture, before: readonly PhoneAnswer[]): readonly PhoneAnswer[] {
  if (picture.state !== "open" && picture.state !== "locked") return [];
  const owns: readonly OwnAnswer[] = [...(picture.own === undefined ? [] : [picture.own]), ...(picture.ownMore ?? [])];
  const isPassed = picture.ends !== null && picture.now > picture.ends;
  return questionsOn(picture.show).map(({ id }) => {
    const own = owns.find((each) => each.q === id);
    const known = before.find((answer) => answer.q === id);
    const final = picture.state === "locked" || isPassed || own?.final === true;
    return { q: id, saved: own === undefined ? null : { given: own.given }, final, refused: known?.refused ?? null, late: known?.late ?? null };
  });
}

/**
 * Returns the questions the room showed last with the team's answers: those of the show while a question is on it, else
 * the ones kept from before — each with the answer the phone held when the room moved on (the reveal shows it).
 * @param show - what the room shows now
 * @param answers - the answers of the new picture
 * @param before - the asked questions and the answers the phone had
 */
export function askedOf(show: Show, answers: readonly PhoneAnswer[], before: { readonly asked: readonly Asked[]; readonly answers: readonly PhoneAnswer[] }): readonly Asked[] {
  const ownOf = (list: readonly PhoneAnswer[], question: PhoneQuestion, kept: Given | null): Given | null => {
    const answer = list.find((each) => each.q === question.id);
    return answer === undefined ? kept : (answer.saved?.given ?? null);
  };
  if (show.at === "question") return questionsOn(show).map((question) => ({ question, own: ownOf(answers, question, null) }));
  return before.asked.map((asked) => ({ question: asked.question, own: ownOf(before.answers, asked.question, asked.own) }));
}

/**
 * Returns how one answer looks: the newest answer to it on its way ("sending"), else the confirmed one ("saved"); once
 * final, the confirmed one counts.
 * @param answer - the answer to one question
 * @param sending - the answers on their way, oldest first
 * @returns `null` when nothing was answered
 */
export function answerView(answer: PhoneAnswer, sending: readonly Sending[]): PhoneAnswerView | null {
  if (answer.final) return { given: answer.saved?.given ?? null, state: "final" };
  const last = sending.filter((sent) => sent.q === answer.q).at(-1);
  if (last !== undefined) return { given: last.given, state: "sending" };
  return answer.saved === null ? null : { given: answer.saved.given, state: "saved" };
}
