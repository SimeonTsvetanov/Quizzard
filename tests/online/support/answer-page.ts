import { type Browser, type Locator, type Page, type WebSocketRoute, expect } from "@playwright/test";
import type { PhoneQuestion, Result } from "../../../miniapps/quiz/packages/online-core/src/index.ts";
import type { HostSocket } from "./host-socket.ts";
import { type JoinPhone, joinAs, keptSeat, openJoinPhone } from "./join-page.ts";

// The answer pads of /join in the online e2e (online PLAN ON-06b): a seated phone whose socket to the room runs through
// a route the test controls — frames to the room can be held back (an answer still "sending", or one that arrives late)
// and the socket cut and let back (P7) — and the questions a stand-in host shows (support/host-socket.ts).

/** The questions of the specs, one per answer type, as a phone gets them (never a right answer: SPEC O4). */
export const QUESTIONS = {
  choice: { id: "e2e-choice", no: 3, of: 12, text: "Which planet is closest to the Sun?", type: "choice", options: [{ id: "a", text: "Venus" }, { id: "b", text: "Mercury" }, { id: "c", text: "Mars" }, { id: "d", text: "Jupiter" }] },
  trueFalse: { id: "e2e-true-false", no: 5, of: 12, text: "The Great Wall of China can be seen from the Moon with the naked eye.", type: "trueFalse" },
  open: { id: "e2e-open", no: 6, of: 12, text: "Which American president declared the “war on terror”?", type: "open" },
  number: { id: "e2e-number", no: 7, of: 12, text: "How long is the Danube?", type: "number", unit: "km" },
  digit: { id: "e2e-digit", no: 8, of: 12, text: "How many colours does the Bulgarian flag have?", type: "digit" },
  list: { id: "e2e-list", no: 12, of: 12, text: "Name 4 of the seven wonders of the ancient world.", type: "list", asks: 4 },
} as const satisfies Readonly<Record<string, PhoneQuestion>>;

/** A seated phone and the controls of its socket. */
export interface AnswerPhone extends JoinPhone {
  /** Its seat in the room. */
  readonly seat: number;
  /** Frames to the room wait from now on (they are not lost: {@link AnswerPhone.release} sends them). */
  hold(): void;
  /** Sends the held frames, after `delayMs`, and lets the next ones through. */
  release(delayMs?: number): Promise<void>;
  /** Closes the socket as a lost network does, refusing new ones until {@link AnswerPhone.restore}; held frames are lost. */
  cut(): Promise<void>;
  /** Lets sockets through again. */
  restore(): void;
}

/**
 * Opens a phone whose sockets run through a route of the test, and seats it in the room as a team.
 * @param browser - the browser
 * @param baseURL - the app's address
 * @param options - the room's PIN, the team's name and hero, the phone's size, colour scheme and locale, and how it joins
 *   (by default with the English words of {@link joinAs})
 */
export async function answerPhone(browser: Browser, baseURL: string, options: { readonly pin: string; readonly name: string; readonly hero: string; readonly width?: number; readonly height?: number; readonly colorScheme?: "light" | "dark"; readonly locale?: string; readonly join?: (page: Page, name: string, hero: string) => Promise<void> }): Promise<AnswerPhone> {
  const phone = await openJoinPhone(browser, baseURL, { hash: `#${options.pin}`, width: options.width ?? 360, height: options.height ?? 740, colorScheme: options.colorScheme ?? "light", locale: options.locale ?? "en-GB" });
  const state = { isHeld: false, isCut: false, held: [] as string[], open: [] as { readonly page: WebSocketRoute; readonly room: WebSocketRoute }[] };
  await phone.page.routeWebSocket(/\/rooms\/\d{6}\/socket$/, (socket) => {
    if (state.isCut) {
      void socket.close({ code: 4000, reason: "cut" });
      return;
    }
    const room = socket.connectToServer();
    socket.onMessage((message) => {
      if (state.isHeld) state.held.push(String(message));
      else room.send(message);
    });
    state.open.push({ page: socket, room });
  });
  // The route applies to sockets opened from now on: the page starts again under it.
  await phone.page.reload();
  await (options.join ?? joinAs)(phone.page, options.name, options.hero);
  const seat = (await keptSeat(phone.page))?.seat ?? 0;
  return {
    ...phone, seat,
    hold: () => { state.isHeld = true; },
    release: async (delayMs = 0) => {
      if (delayMs > 0) await phone.page.waitForTimeout(delayMs);
      state.isHeld = false;
      const room = state.open.at(-1)?.room;
      for (const message of state.held.splice(0)) room?.send(message);
    },
    cut: async () => {
      state.isCut = true;
      state.held.splice(0);
      state.isHeld = false;
      await Promise.all(state.open.splice(0).map(({ page, room }) => Promise.all([room.close({ code: 4000, reason: "cut" }), page.close({ code: 4000, reason: "cut" })])));
    },
    restore: () => { state.isCut = false; },
  };
}

/**
 * Shows a question on the phones, with the room's clock running (or none).
 * @param host - the stand-in host
 * @param question - the question
 * @param seconds - the clock's time; `null` = no clock
 */
export function showQuestion(host: HostSocket, question: PhoneQuestion, seconds: number | null = 120): void {
  host.send({ t: "show", show: { at: "question", q: question, clock: seconds === null ? null : { run: true, leftMs: seconds * 1000 } } });
}

/**
 * Shows a question and waits until the phone has its pad (a pad of the question before could take the input otherwise).
 * @param host - the stand-in host
 * @param page - the phone
 * @param question - the question
 * @param seconds - the clock's time; `null` = no clock
 */
export async function ask(host: HostSocket, page: Page, question: PhoneQuestion, seconds: number | null = 120): Promise<void> {
  showQuestion(host, question, seconds);
  await expect(page.locator(".join-q-text, .join-pyramid-text").first()).toHaveText(question.text);
}

/**
 * Locks the question (the room freezes its answers) and returns them, by seat, as the host gets them.
 * @param host - the stand-in host
 * @param question - the open question
 */
export async function lockQuestion(host: HostSocket, question: PhoneQuestion): Promise<Readonly<Record<number, unknown>>> {
  host.send({ t: "lock", q: question.id });
  return (await host.next("answers")).by;
}

/**
 * Reveals a question: the room waits, and one seat gets its result.
 * @param host - the stand-in host
 * @param seat - the seat
 * @param result - its result
 */
export function reveal(host: HostSocket, seat: number, result: Result): void {
  host.send({ t: "show", show: { at: "wait" } });
  host.send({ t: "result", to: { [seat]: result } });
}

/** The pad's save line (the one in the bar for the pyramid; never the line of its window). */
export const saveLine = (page: Page): Locator => page.locator(".join-status:not(dialog .join-status)").first();
/** An option of a tapped pad, by its words. */
export const optionButton = (page: Page, words: string): Locator => page.locator(".join-option").filter({ hasText: words });
/** The written pad's field. */
export const answerField = (page: Page): Locator => page.getByLabel("Your answer", { exact: true });

/**
 * Waits until the save line says the room saved the answer.
 * @param page - the phone
 * @param words - what „Saved“ says for this pad
 */
export async function expectSaved(page: Page, words = "Saved. You can change it while the time runs."): Promise<void> {
  await expect(saveLine(page)).toHaveText(words);
}
