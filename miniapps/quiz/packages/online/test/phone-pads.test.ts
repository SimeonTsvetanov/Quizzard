// @vitest-environment jsdom
// The answer pads of the phone page (online PLAN ON-06b; SPEC O3–O6, B4, §4b; mock-ups P4a–P6c) against a room run by
// online-core's own `roomStep`: each answer type given, saved („Записано“ only after the room's `saved`), changed,
// refused (for its shape, or late — P5b), locked by the clock or the quizmaster (P5), revealed (P6a–P6c); an answer the
// room would refuse is never sent; a lost connection and a reload in the middle of a question.
import { type PhoneQuestion, type Result, ANSWER_TEXT_MAX } from "@simeonts/quizzard-quiz-online-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DOUBLE_TAP_MS } from "../src/phone/pads/options.ts";
import { AUTOSAVE_MS } from "../src/phone/pads/typed.ts";
import { closePages, openPage, press, settle, titleOf, typeInto } from "./phone-page.ts";
import { PhoneRoom, ROOM_PIN } from "./phone-room.ts";

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
  // jsdom has no modal dialogs: open and close as a browser does, the close event at once.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.open) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

afterEach(() => {
  closePages();
  vi.useRealTimers();
});

const CHOICE: PhoneQuestion = { id: "q1", no: 3, of: 12, text: "Closest planet to the Sun?", type: "choice", options: [{ id: "a", text: "Venus" }, { id: "b", text: "Mercury" }, { id: "c", text: "Mars" }] };
const OPEN: PhoneQuestion = { id: "q2", no: 4, of: 12, text: "Who declared the war on terror?", type: "open" };
const NUMBER: PhoneQuestion = { id: "q3", no: 5, of: 12, text: "How long is the Danube?", type: "number", unit: "km" };
const TRUE_FALSE: PhoneQuestion = { id: "q4", no: 6, of: 12, text: "The wall is seen from the Moon.", type: "trueFalse" };
const DIGIT: PhoneQuestion = { id: "q5", no: 7, of: 12, text: "How many colours has the flag?", type: "digit" };
const LIST: PhoneQuestion = { id: "q6", no: 8, of: 12, text: "Name 3 noble gases.", type: "list", asks: 3 };

/** A page whose team "Owls" joined, with a question shown (a clock of 30 s, or none). */
async function asked(question: PhoneQuestion, options: { readonly clock?: boolean; readonly room?: PhoneRoom } = {}): Promise<ReturnType<typeof openPage> & { readonly room: PhoneRoom }> {
  const room = options.room ?? new PhoneRoom();
  const opened = openPage(room, { hash: `#${ROOM_PIN}` });
  await settle(room);
  typeInto(opened.root.querySelector<HTMLInputElement>("input[name=team]"), "Owls");
  press(opened.root, "Join the game");
  await settle(room);
  room.show({ at: "question", q: question, clock: options.clock === false ? null : { run: true, leftMs: 30_000 } });
  await settle(room);
  return { ...opened, room };
}

const status = (root: HTMLElement): string => root.querySelector(".join-status")?.textContent ?? "";
const option = (root: HTMLElement, words: string): HTMLButtonElement => {
  const found = [...root.querySelectorAll<HTMLButtonElement>(".join-option")].find((button) => button.textContent.includes(words));
  if (found === undefined) throw new Error(`no option "${words}"`);
  return found;
};
const field = (root: HTMLElement): HTMLInputElement => {
  const input = root.querySelector<HTMLInputElement>("#join-answer");
  if (input === null) throw new Error("no answer field");
  return input;
};
const answers = (room: PhoneRoom): unknown[] => room.sent("answer").map((frame) => frame["given"]);

describe("tapped pads (P4a, P4b, P4e)", () => {
  it("a choice: the tap is sending, „Saved“ only after the room's saved; tapped again it is cleared", async () => {
    const { root, room } = await asked(CHOICE);
    expect(root.querySelector(".join-options")?.getAttribute("aria-labelledby")).toBe(root.querySelector("h1")?.id);
    option(root, "Mercury").click();
    expect(status(root)).toBe("Sending… We keep the answer on this phone until it reaches the room.");
    expect(option(root, "Mercury").getAttribute("aria-pressed")).toBe("true");
    await settle(room);
    expect(status(root)).toBe("Saved. You can change it while the time runs.");
    // A tap, not the second half of a double tap (options.ts DOUBLE_TAP_MS).
    await vi.advanceTimersByTimeAsync(DOUBLE_TAP_MS);
    option(root, "Mercury").click();
    await settle(room);
    expect(answers(room)).toEqual([{ type: "choice", picked: ["b"] }, null]);
    expect(option(root, "Mercury").getAttribute("aria-pressed")).toBe("false");
  });

  it("a picked option is marked, not called right: no tick in any option", async () => {
    const { root, room } = await asked(CHOICE);
    option(root, "Mercury").click();
    await settle(room);
    expect(root.querySelectorAll(".join-option svg")).toHaveLength(0);
  });

  it("true / false and the Safe's digit give their own answers", async () => {
    const tf = await asked(TRUE_FALSE);
    option(tf.root, "False").click();
    await settle(tf.room);
    expect(answers(tf.room)).toEqual([{ type: "trueFalse", value: false }]);
    closePages();
    // Another phone: no kept seat.
    localStorage.clear();
    const digit = await asked(DIGIT);
    expect(digit.root.querySelectorAll(".join-option")).toHaveLength(10);
    expect(digit.root.textContent).toContain("The answer is one digit: 0–9");
    option(digit.root, "3").click();
    await settle(digit.room);
    expect(answers(digit.room)).toEqual([{ type: "digit", digit: 3 }]);
    expect(status(digit.root)).toBe("Saved. You can change it while the time runs.");
  });
});

describe("written pads (P4c, P4d)", () => {
  it("typed is not saved; „Save“ sends it; a change after a save is sent again with „Save“", async () => {
    const { root, room } = await asked(OPEN);
    const input = field(root);
    expect([input.getAttribute("inputmode"), input.getAttribute("enterkeyhint"), input.getAttribute("autocomplete"), input.maxLength]).toEqual(["text", "send", "off", ANSWER_TEXT_MAX]);
    typeInto(input, "Bush");
    expect(status(root)).toBe("Not saved yet. It saves by itself in a moment — or press “Save”.");
    press(root, "Save");
    await settle(room);
    expect(status(root)).toBe("Saved. You can change it while the time runs.");
    typeInto(input, "George Bush");
    expect(status(root)).toBe("Not saved yet. It saves by itself in a moment — or press “Save”. The saved answer counts: Bush");
    press(root, "Save");
    await settle(room);
    expect(answers(room)).toEqual([{ type: "open", text: "Bush" }, { type: "open", text: "George Bush" }]);
    expect(status(root)).toBe("Saved. You can change it while the time runs.");
  });

  it("„Save“ is marked saved only while the room holds what the field shows", async () => {
    const { root, room } = await asked(OPEN);
    const isGreen = (): boolean => root.querySelector(".join-entry .join-button")?.hasAttribute("data-saved") ?? false;
    expect(isGreen()).toBe(false);
    typeInto(field(root), "Bush");
    expect(isGreen()).toBe(false);
    press(root, "Save");
    expect(isGreen()).toBe(false);
    await settle(room);
    expect(isGreen()).toBe(true);
    typeInto(field(root), "George Bush");
    expect(isGreen()).toBe(false);
    // It saves by itself after a pause in typing: green again without a tap.
    await vi.advanceTimersByTimeAsync(AUTOSAVE_MS);
    await settle(room);
    expect(isGreen()).toBe(true);
  });

  it("an empty answer or one too long is never sent, and says why", async () => {
    const { root, room } = await asked(OPEN);
    press(root, "Save");
    expect(root.querySelector(".join-error")?.textContent).toBe("Type an answer.");
    // Past the field's own limit (a paste around maxlength): the room's rule refuses it here first.
    typeInto(field(root), "x".repeat(ANSWER_TEXT_MAX + 1));
    press(root, "Save");
    await settle(room);
    expect(root.querySelector(".join-error")?.textContent).toBe("This answer is too long. Make it shorter.");
    expect(field(root).getAttribute("aria-invalid")).toBe("true");
    expect(room.sent("answer")).toEqual([]);
  });

  it("a number on the number keyboard, with its unit; a decimal comma is kept as typed; words are not a number", async () => {
    const { root, room } = await asked(NUMBER);
    expect(field(root).getAttribute("inputmode")).toBe("decimal");
    expect(root.querySelector(".join-unit")?.textContent).toBe("km");
    typeInto(field(root), "about");
    press(root, "Save");
    expect(root.querySelector(".join-error")?.textContent).toBe("Type a number.");
    typeInto(field(root), "2 850,5");
    press(root, "Save");
    await settle(room);
    expect(answers(room)).toEqual([{ type: "number", text: "2 850,5" }]);
  });
});

describe("the Golden pyramid (P4f, P4f-kb)", () => {
  it("the field opens the window; each field saves itself when left, „Done“ closes it", async () => {
    const { root, room } = await asked(LIST);
    const button = root.querySelector<HTMLButtonElement>(".join-pyramid-field");
    expect(button?.textContent).toBe("Write 3 answers");
    button?.click();
    const dialog = root.querySelector<HTMLDialogElement>(".join-dialog");
    expect(dialog?.open).toBe(true);
    expect(dialog?.querySelector(".join-dialog-head")?.textContent).toBe("Question 8Done");
    const inputs = [...root.querySelectorAll<HTMLInputElement>(".join-entry-input")];
    expect(inputs.map((input) => input.getAttribute("aria-label"))).toEqual(["Answer 1", "Answer 2", "Answer 3"]);
    expect(document.activeElement).toBe(inputs[0]);
    typeInto(inputs[0] ?? null, "Helium");
    inputs[1]?.focus();
    await settle(room);
    expect(dialog?.querySelector(".join-status")?.textContent).toBe("Saved: Helium");
    typeInto(inputs[1] ?? null, "Neon");
    press(root, "Done");
    await settle(room);
    expect(dialog?.open).toBe(false);
    expect(answers(room)).toEqual([{ type: "list", items: ["Helium", "", ""] }, { type: "list", items: ["Helium", "Neon", ""] }]);
    expect(button?.textContent).toBe("Helium, Neon");
    expect(button?.getAttribute("aria-label")).toBe("Your answers: Helium, Neon");
    expect(root.querySelector(".join-actions .join-status")?.textContent).toBe("Saved. You can change them while the time runs.");
  });
});

describe("the clock and the room make it final (P5, P5b)", () => {
  it("at 0 the pad locks itself and waits; the room's lock makes the answer final", async () => {
    const { root, room, clock } = await asked(CHOICE);
    option(root, "Venus").click();
    await settle(room);
    clock.now += 30_000;
    await vi.advanceTimersByTimeAsync(250);
    expect(status(root)).toBe("Time is up. Waiting for the quizmaster to close the question.");
    expect(option(root, "Mars").getAttribute("aria-disabled")).toBe("true");
    option(root, "Mars").click();
    room.now += 30_001;
    room.host({ t: "lock", q: "q1" });
    await settle(room);
    expect(answers(room)).toEqual([{ type: "choice", picked: ["a"] }]);
    expect(titleOf(root)).toBe("Time is up");
    expect(root.querySelector(".join-answers")?.textContent).toBe("Your answerVenus");
  });

  it("closed by the quizmaster before the time: no answer is no answer", async () => {
    const { root, room } = await asked(OPEN);
    room.host({ t: "lock", q: "q2" });
    await settle(room);
    expect(titleOf(root)).toBe("The question is closed");
    expect(root.querySelector(".join-answers")?.textContent).toBe("Your answerNo answer");
  });

  it("a change that reaches the room after its time is refused: the saved answer counts (P5b)", async () => {
    const { root, room } = await asked(OPEN);
    typeInto(field(root), "Bush");
    press(root, "Save");
    await settle(room);
    typeInto(field(root), "George Bush");
    press(root, "Save");
    room.now += 31_000;
    await settle(room);
    expect(titleOf(root)).toBe("The answer was late");
    expect(root.querySelector(".join-answers")?.textContent).toBe("Saved answerBushDid not arrive in timeGeorge Bush");
  });

  it("a refusal for its shape keeps the pad open and the saved answer counting", async () => {
    const { root, room } = await asked(CHOICE);
    option(root, "Venus").click();
    await settle(room);
    // A choice the room does not show (a stale pad): only the room can tell; the phone says so plainly.
    room.sockets[0]?.hear(JSON.stringify({ mark: "quizzard-online", v: 1, t: "refused", q: "q1", n: 2, why: "shape" }));
    await settle(room);
    expect(status(root)).toBe("The room did not take this answer. The saved answer counts: Venus");
    expect(option(root, "Mars").getAttribute("aria-disabled")).toBe("false");
  });
});

describe("revealed (P6a–P6c)", () => {
  const result = (mark: Result["mark"], points: number | null): Result => ({ q: "q2", right: "George W. Bush", own: { type: "open", text: "Bush" }, mark, points });

  it("waits for the mark, then shows it in place; points with the round say so", async () => {
    const { root, room } = await asked(OPEN);
    typeInto(field(root), "Bush");
    press(root, "Save");
    room.host({ t: "lock", q: "q2" });
    room.show({ at: "wait" });
    room.host({ t: "result", to: { 1: result("wait", null) } });
    await settle(room);
    expect(titleOf(root)).toBe("Who declared the war on terror?");
    const card = root.querySelector<HTMLElement>(".join-result");
    expect(card?.getAttribute("aria-live")).toBe("polite");
    expect(card?.textContent).toBe("Waiting for the checkRight answerGeorge W. BushYour answerBushPoints come after the check");
    room.host({ t: "result", to: { 1: result("right", 1) } });
    await settle(room);
    expect(root.querySelector(".join-result")).toBe(card);
    expect([card?.dataset["verdict"], card?.textContent]).toEqual(["right", "RightRight answerGeorge W. BushYour answerBushPoints for the question+1"]);
    room.host({ t: "result", to: { 1: result("wrong", null) } });
    await settle(room);
    expect(card?.textContent).toBe("WrongRight answerGeorge W. BushYour answerBushPoints come with the round's score");
    room.show({ at: "question", q: CHOICE, clock: null });
    await settle(room);
    expect(root.querySelector(".join-result")).toBeNull();
  });
});

describe("coming back inside a question (P7)", () => {
  it("an answer given while the connection is lost is kept and sent again once it is back", async () => {
    const { root, room } = await asked(CHOICE);
    option(root, "Venus").click();
    await settle(room);
    room.drop(0);
    await settle(room);
    expect(root.querySelector(".join-body")?.hasAttribute("inert")).toBe(true);
    // The pad is out of reach under the banner; the model would keep a change made now (tested in online-core).
    await vi.advanceTimersByTimeAsync(30_000);
    await settle(room);
    expect(room.sent("back")).toHaveLength(1);
    expect(option(root, "Venus").getAttribute("aria-pressed")).toBe("true");
    expect(status(root)).toBe("Saved. You can change it while the time runs.");
  });

  it("a reload lands on the same pad with the saved answer", async () => {
    const { room } = await asked(OPEN);
    typeInto(field(document.body), "Bush");
    press(document.body, "Save");
    await settle(room);
    closePages();
    await settle(room);
    const again = openPage(room, { hash: `#${ROOM_PIN}` });
    await settle(room);
    expect(field(again.root).value).toBe("Bush");
    expect(status(again.root)).toBe("Saved. You can change it while the time runs.");
  });
});
