import { type Locator, type Page, expect } from "@playwright/test";
import type { FrozenSet, PhoneQuestion, PhoneRound, Receipt } from "../../../miniapps/quiz/packages/online-core/src/index.ts";
import type { HostSocket } from "./host-socket.ts";

// A round whose answers stay open until it ends, on the phone (docs/online/EARLIER-ANSWERS.md): the parts of its screens
// by the words and roles a person meets — the strip of the round's questions, the way back to the big screen's, the
// round's answers handed in — and, for the specs that play the host's part frame by frame, how a host shows a round's
// questions, ends the round and says what it has.

/** The strip of the round's questions. */
export const strip = (page: Page): Locator => page.locator(".join-strip-nav");
/** A chip of the strip, by its question's number. */
export const chip = (page: Page, no: number): Locator => page.locator(".join-strip-chip").filter({ hasText: new RegExp(`^${String(no)}$`) });
/** The question's words on the phone: the screen's heading, whatever its pad. */
export const words = (page: Page): Locator => page.locator(".join-page h1");
/** The one main button of an earlier question: back to the big screen's. */
export const backButton = (page: Page): Locator => page.locator(".join-actions .join-back");
/** "2 questions without an answer", under the pad of the big screen's question. */
export const todoButton = (page: Page): Locator => page.locator(".join-todo");
/** The answers of the round that is over, as its list shows them. */
export const handedAnswers = (page: Page): Locator => page.locator(".join-round-list .join-round-answer");
/** The line over the list: whether the quizmaster has the answers. */
export const handedLine = (page: Page): Locator => page.locator(".join-body > .join-status");
/** The loud line about answers the quizmaster does not have. */
export const missingLine = (page: Page): Locator => page.locator(".join-alert");

/** A round's screen as a host shows it: the question on the big screen and those shown before it. */
export interface RoundShown {
  /** The sheet's name: a new one for each round. */
  readonly round: string;
  readonly questions: readonly PhoneQuestion[];
  /** Which of them is on the big screen, by its number. */
  readonly live: number;
  /** The clock's time; `null` = no clock. */
  readonly seconds: number | null;
}

/**
 * Shows a question of a round whose earlier ones stay open.
 * @param host - the stand-in host
 * @param shown - the round, its questions shown so far, the one on the big screen and its clock
 */
export function showRound(host: HostSocket, { round, questions, live, seconds }: RoundShown): void {
  const q = questions.find((question) => question.no === live);
  if (q === undefined) throw new Error(`no question ${String(live)}`);
  const earlier = questions.filter((question) => question.no < live).slice(-24);
  host.send({ t: "show", show: { at: "question", q, round, soft: true, clock: seconds === null ? null : { run: true, leftMs: seconds * 1000 }, ...(earlier.length === 0 ? {} : { earlier }) } });
}

/**
 * Ends the round: its sheet is shut and the big screen says that the answers come next.
 * @param host - the stand-in host
 * @param q - the question on the big screen
 * @param round - the round, and the one after it
 * @returns the round's answers as the host got them
 */
export async function endRound(host: HostSocket, q: string, { round, next }: { readonly round: PhoneRound; readonly next: PhoneRound }): Promise<FrozenSet> {
  host.send({ t: "lock", q, last: true });
  const set = await host.next("answers");
  host.send({ t: "show", show: { at: "answers", round, next } });
  return set;
}

/**
 * Tells one seat which of its answers the host has, as the host's page does after a round — or without some of them.
 * @param host - the stand-in host
 * @param seat - the seat
 * @param set - the round's answers as the host got them
 * @param lost - questions the host says nothing about
 */
export function sendReceipt(host: HostSocket, seat: number, set: FrozenSet, lost: readonly string[] = []): void {
  const have: Receipt["have"] = [...(set.more ?? []), set].flatMap(({ q, at }) => {
    const n = at?.[seat];
    return n === undefined || lost.includes(q) ? [] : [{ q, n }];
  });
  host.send({ t: "receipt", to: { [seat]: { round: set.round ?? "", have } } });
}

/**
 * Opens a question of the strip and waits for its words.
 * @param page - the phone
 * @param question - the question
 */
export async function openChip(page: Page, question: Pick<PhoneQuestion, "no" | "text">): Promise<void> {
  await chip(page, question.no).click();
  await expect(words(page)).toHaveText(question.text);
}
