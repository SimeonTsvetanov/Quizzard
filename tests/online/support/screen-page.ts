import { type Locator, type Page, expect } from "@playwright/test";
import type { Given, HostDown, PhoneQuestion, Result } from "../../../miniapps/quiz/packages/online-core/src/index.ts";
import type { HostSocket } from "./host-socket.ts";

// A screen of several questions in the online e2e (online PLAN ON-06c): the Golden pyramid's four on the phone at once
// (`Show.more`), each field opening its own window, the frozen set of all four the stand-in host gets at the lock, and the
// results it sends one question at a time.

/** The Golden pyramid's four questions, as a phone gets them (question n asks for n answers; never a right answer). */
export const PYRAMID = [
  { id: "e2e-pyramid-1", no: 9, of: 12, text: "Which is the highest peak of the Balkan Peninsula?", type: "list", asks: 1 },
  { id: "e2e-pyramid-2", no: 10, of: 12, text: "Name 2 countries the Danube flows through.", type: "list", asks: 2 },
  { id: "e2e-pyramid-3", no: 11, of: 12, text: "Name 3 noble gases.", type: "list", asks: 3 },
  { id: "e2e-pyramid-4", no: 12, of: 12, text: "Name 4 of the seven wonders of the ancient world.", type: "list", asks: 4 },
] as const satisfies readonly PhoneQuestion[];

/** A choice with two right options: the phone gets only `several`. */
export const SEVERAL = {
  id: "e2e-several", no: 4, of: 12, text: "Which of these are planets?", type: "choice", several: true,
  options: [{ id: "a", text: "Mars" }, { id: "b", text: "The Moon" }, { id: "c", text: "Venus" }, { id: "d", text: "The Sun" }],
} as const satisfies PhoneQuestion;

/**
 * Shows several questions on one screen (the first as `q`, the others in `more`) and waits until the phone draws them.
 * @param host - the stand-in host
 * @param page - the phone
 * @param questions - the questions, in their order
 * @param seconds - the clock's time; `null` = no clock
 */
export async function askScreen(host: HostSocket, page: Page, questions: readonly PhoneQuestion[], seconds: number | null = 120): Promise<void> {
  const [q, ...more] = questions;
  if (q === undefined) throw new Error("no question to show");
  host.send({ t: "show", show: { at: "question", q, more, clock: seconds === null ? null : { run: true, leftMs: seconds * 1000 } } });
  await expect(page.locator(".join-pyramid-text")).toHaveText(questions.map((question) => question.text));
}

/** The field under question `place` (from 0) of the screen. */
export const screenField = (page: Page, place: number): Locator => page.locator(".join-pyramid-field").nth(place);

/**
 * Opens the field of question `place`, types the answers into its window and leaves it with „Done“ (the fields save
 * themselves; „Done“ sends what changed).
 * @param page - the phone
 * @param place - the question's place on the screen, from 0
 * @param items - the answers, one per field from the first
 * @param done - the words of „Done“ (the page's language)
 */
export async function writeAnswers(page: Page, place: number, items: readonly string[], done = "Done"): Promise<void> {
  await screenField(page, place).click();
  const window = page.locator("dialog[open]");
  await expect(window).toHaveCount(1);
  const inputs = window.locator(".join-entry-input");
  for (const [index, item] of items.entries()) await inputs.nth(index).fill(item);
  await window.getByRole("button", { name: done }).click();
  await expect(window).toHaveCount(0);
}

/**
 * Locks the screen (the room freezes the answers to every question on show) and returns what the host gets: each
 * question's answers by seat.
 * @param host - the stand-in host
 * @param first - the screen's first question
 */
export async function lockScreen(host: HostSocket, first: PhoneQuestion): Promise<ReadonlyMap<string, Readonly<Record<number, Given>>>> {
  host.send({ t: "lock", q: first.id });
  const frozen: Extract<HostDown, { t: "answers" }> = await host.next("answers");
  return new Map([[frozen.q, frozen.by], ...(frozen.more ?? []).map((each) => [each.q, each.by] as const)]);
}

/**
 * Sends one seat its result for one question (the room relays it at once; the show is the host's).
 * @param host - the stand-in host
 * @param seat - the seat
 * @param result - its result
 */
export function sendResult(host: HostSocket, seat: number, result: Result): void {
  host.send({ t: "result", to: { [seat]: result } });
}
