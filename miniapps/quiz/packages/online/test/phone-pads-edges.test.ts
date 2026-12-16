// @vitest-environment jsdom
// The answer pads' edges (SPEC O3, O8, B4, §4b): a double tap on an option counts once; a saved "no answer" never says
// „Записано“; the Golden pyramid's window keeps a list the room would refuse open with the reason, and keeps working —
// with what is typed — while the connection is lost, sending it once the connection is back.
import { ANSWER_TEXT_MAX, type PhoneQuestion } from "@simeonts/quizzard-quiz-online-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DOUBLE_TAP_MS } from "../src/phone/pads/options.ts";
import { closePages, openPage, press, settle, typeInto } from "./phone-page.ts";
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

const CHOICE: PhoneQuestion = { id: "q1", no: 3, of: 12, text: "Closest planet to the Sun?", type: "choice", options: [{ id: "a", text: "Venus" }, { id: "b", text: "Mercury" }] };
const LIST: PhoneQuestion = { id: "q6", no: 12, of: 12, text: "Name 4 wonders of the ancient world.", type: "list", asks: 4 };

/** A page whose team "Owls" joined, with a question shown and a clock of 30 s. */
async function asked(question: PhoneQuestion): Promise<ReturnType<typeof openPage> & { readonly room: PhoneRoom }> {
  const room = new PhoneRoom();
  const opened = openPage(room, { hash: `#${ROOM_PIN}` });
  await settle(room);
  typeInto(opened.root.querySelector<HTMLInputElement>("input[name=team]"), "Owls");
  press(opened.root, "Join the game");
  await settle(room);
  room.show({ at: "question", q: question, clock: { run: true, leftMs: 30_000 } });
  await settle(room);
  return { ...opened, room };
}

const status = (root: HTMLElement): string => root.querySelector(".join-status")?.textContent ?? "";
const option = (root: HTMLElement, words: string): HTMLButtonElement => {
  const found = [...root.querySelectorAll<HTMLButtonElement>(".join-option")].find((button) => button.textContent.includes(words));
  if (found === undefined) throw new Error(`no option "${words}"`);
  return found;
};
const answers = (room: PhoneRoom): unknown[] => room.sent("answer").map((frame) => frame["given"]);
const entryWindow = (root: HTMLElement): HTMLDialogElement | null => root.ownerDocument.querySelector<HTMLDialogElement>(".join-dialog");
const entryInputs = (root: HTMLElement): HTMLInputElement[] => [...root.ownerDocument.querySelectorAll<HTMLInputElement>(".join-entry-input")];

describe("a double tap on an option", () => {
  it("counts once: the answer stays given and is saved; a tap after the double-tap time clears it", async () => {
    const { root, room } = await asked(CHOICE);
    option(root, "Mercury").click();
    option(root, "Mercury").click();
    await settle(room);
    expect(answers(room)).toEqual([{ type: "choice", picked: ["b"] }]);
    expect(option(root, "Mercury").getAttribute("aria-pressed")).toBe("true");
    expect(status(root)).toBe("Saved. You can change it while the time runs.");
    await vi.advanceTimersByTimeAsync(DOUBLE_TAP_MS);
    option(root, "Mercury").click();
    await settle(room);
    expect(answers(room)).toEqual([{ type: "choice", picked: ["b"] }, null]);
  });

  it("is two answers when the taps are on two options", async () => {
    const { root, room } = await asked(CHOICE);
    option(root, "Mercury").click();
    option(root, "Venus").click();
    await settle(room);
    expect(answers(room)).toEqual([{ type: "choice", picked: ["b"] }, { type: "choice", picked: ["a"] }]);
  });
});

describe("a saved „no answer“", () => {
  it("says that no answer is saved, never „Saved.“ with nothing picked", async () => {
    const { root, room } = await asked(CHOICE);
    option(root, "Mercury").click();
    await settle(room);
    await vi.advanceTimersByTimeAsync(DOUBLE_TAP_MS);
    option(root, "Mercury").click();
    await settle(room);
    expect(option(root, "Mercury").getAttribute("aria-pressed")).toBe("false");
    expect(status(root)).toBe("No answer is saved yet.");
  });
});

describe("the Golden pyramid's window", () => {
  it("keeps a list the room would refuse open, with the reason in its save line and the words kept", async () => {
    const { root, room } = await asked(LIST);
    root.querySelector<HTMLButtonElement>(".join-pyramid-field")?.click();
    // Four answers of the most characters each, each character four bytes: too large for one frame together.
    const long = "😀".repeat(ANSWER_TEXT_MAX);
    for (const input of entryInputs(root)) typeInto(input, long);
    press(root.ownerDocument.body, "Done");
    await settle(room);
    expect(entryWindow(root)?.open).toBe(true);
    expect(answers(room)).toEqual([]);
    expect(entryWindow(root)?.querySelector(".join-error")?.textContent).toBe("The answers are too long together. Make them shorter.");
    expect(entryInputs(root).map((input) => input.value)).toEqual([long, long, long, long]);
    typeInto(entryInputs(root)[3] ?? null, "Colossus");
    press(root.ownerDocument.body, "Done");
    await settle(room);
    expect(entryWindow(root)?.open).toBe(false);
    expect(answers(room)).toEqual([{ type: "list", items: [long, long, long, "Colossus"] }]);
  });

  it("stays in reach while the connection is lost, says so, and sends what was typed once it is back", async () => {
    const { root, room } = await asked(LIST);
    root.querySelector<HTMLButtonElement>(".join-pyramid-field")?.click();
    typeInto(entryInputs(root)[0] ?? null, "Colossus");
    room.drop(0);
    await vi.advanceTimersByTimeAsync(0);
    const window = entryWindow(root);
    expect(window?.open).toBe(true);
    expect(window?.closest("[inert]")).toBeNull();
    const away = window?.querySelector<HTMLElement>(".join-note");
    expect([away?.textContent, away?.hidden]).toEqual(["The connection dropped. We send your answers when it is back.", false]);
    expect(entryInputs(root)[0]?.value).toBe("Colossus");
    typeInto(entryInputs(root)[1] ?? null, "Lighthouse");
    press(root.ownerDocument.body, "Done");
    expect(window?.open).toBe(false);
    expect(root.querySelector(".join-pyramid-field")?.textContent).toBe("Colossus, Lighthouse");
    await vi.advanceTimersByTimeAsync(30_000);
    await settle(room);
    expect(answers(room)).toEqual([{ type: "list", items: ["Colossus", "Lighthouse", "", ""] }]);
    expect(root.querySelector(".join-actions .join-status")?.textContent).toBe("Saved. You can change them while the time runs.");
    expect(away?.hidden).toBe(true);
  });
});
