// @vitest-environment jsdom
// A screen of several questions and a choice with several right options on the phone page (online PLAN ON-06c; SPEC O3–O6,
// B4, §4b; mock-ups P4f, P4f-kb, P5, P6) against a room run by online-core's own `roomStep`: the Golden pyramid's four
// questions on one screen, each field saving itself to its own question, one save line that says „Saved“ only once
// nothing of the screen is on its way; one lock makes all four final; results arrive one by one; a reload brings every
// answer back — also from a picture larger than a host frame; and check boxes for a choice with several right options.
import { HOST_FRAME_MAX_BYTES, type PhoneQuestion, type Result, utf8Length } from "@simeonts/quizzard-quiz-online-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

const pyramid = (no: number, text = `Name ${String(no)} noble gases.`): PhoneQuestion => ({ id: `p${String(no)}`, no: 8 + no, of: 12, text, type: "list", asks: no });
const [P1, P2, P3, P4] = [pyramid(1), pyramid(2), pyramid(3), pyramid(4)];
const SEVERAL: PhoneQuestion = { id: "s1", no: 2, of: 12, text: "Which are planets?", type: "choice", options: [{ id: "a", text: "Mars" }, { id: "b", text: "Moon" }, { id: "c", text: "Venus" }], several: true };

/** A page whose team "Owls" joined, with the pyramid's four questions on show (or other questions). */
async function asked(questions: readonly PhoneQuestion[] = [P1, P2, P3, P4], room = new PhoneRoom()): Promise<ReturnType<typeof openPage> & { readonly room: PhoneRoom }> {
  const opened = openPage(room, { hash: `#${ROOM_PIN}` });
  await settle(room);
  typeInto(opened.root.querySelector<HTMLInputElement>("input[name=team]"), "Owls");
  press(opened.root, "Join the game");
  await settle(room);
  const [q, ...more] = questions;
  if (q === undefined) throw new Error("no question");
  room.show({ at: "question", q, ...(more.length === 0 ? {} : { more }), clock: { run: true, leftMs: 90_000 } });
  await settle(room);
  return { ...opened, room };
}

const fields = (root: HTMLElement): HTMLButtonElement[] => [...root.querySelectorAll<HTMLButtonElement>(".join-pyramid-field")];
const saveLine = (root: HTMLElement): string => root.querySelector(".join-actions .join-status")?.textContent ?? "";
const answers = (room: PhoneRoom): unknown[] => room.sent("answer").map((frame) => [frame["q"], frame["given"]]);

/** Opens the field of question `place` (from 0), types the answers into its window and leaves it with „Done“. */
function write(root: HTMLElement, place: number, items: readonly string[]): void {
  fields(root)[place]?.click();
  const dialog = root.querySelectorAll<HTMLDialogElement>(".join-dialog")[place];
  if (dialog?.open !== true) throw new Error(`the window of question ${String(place + 1)} did not open`);
  const inputs = [...dialog.querySelectorAll<HTMLInputElement>(".join-entry-input")];
  items.forEach((item, index) => { typeInto(inputs[index] ?? null, item); });
  const done = dialog.querySelector<HTMLButtonElement>(".join-entry-done");
  done?.click();
}

describe("the Golden pyramid's four questions on one screen (P4f)", () => {
  it("shows each question with its number and field under „Golden pyramid“, and one save line", async () => {
    const { root } = await asked();
    expect(titleOf(root)).toBe("Golden pyramid");
    expect([...root.querySelectorAll(".join-pyramid-q h2")].map((words) => words.textContent)).toEqual([P1.text, P2.text, P3.text, P4.text]);
    expect([...root.querySelectorAll(".join-pyramid-n")].map((badge) => badge.textContent)).toEqual(["1", "2", "3", "4"]);
    expect(fields(root).map((field) => field.getAttribute("aria-label"))).toEqual(["Write 1 answer", "Write 2 answers", "Write 3 answers", "Write 4 answers"]);
    expect(fields(root).map((field) => root.querySelector(`#${field.getAttribute("aria-describedby") ?? ""}`)?.textContent)).toEqual([P1.text, P2.text, P3.text, P4.text]);
    expect(root.querySelector(".join-text")?.textContent).toBe("Tap a field to write the answers. More than asked for: 0 for the question.");
    expect(root.querySelectorAll(".join-dialog")).toHaveLength(4);
    expect(root.querySelectorAll(".join-actions .join-status")).toHaveLength(1);
  });

  it("each field saves its own question; „Saved“ only once no answer of the screen is on its way", async () => {
    const { root, room } = await asked();
    write(root, 2, ["Helium", "Neon"]);
    expect(saveLine(root)).toBe("Sending… We keep the answer on this phone until it reaches the room.");
    await settle(room);
    expect(saveLine(root)).toBe("Saved. You can change them while the time runs.");
    write(root, 0, ["Musala"]);
    // Question 3 is saved, question 1 is on its way: the screen is not saved.
    expect(saveLine(root)).toBe("Sending… We keep the answer on this phone until it reaches the room.");
    await settle(room);
    write(root, 2, ["Helium", "Neon", "Argon"]);
    await settle(room);
    expect(answers(room)).toEqual([["p3", { type: "list", items: ["Helium", "Neon", ""] }], ["p1", { type: "list", items: ["Musala"] }], ["p3", { type: "list", items: ["Helium", "Neon", "Argon"] }]]);
    expect(fields(root).map((field) => field.textContent)).toEqual(["Musala", "Write 2 answers", "Helium, Neon, Argon", "Write 4 answers"]);
    expect(saveLine(root)).toBe("Saved. You can change them while the time runs.");
    expect(root.querySelectorAll(".join-dialog")[2]?.querySelector(".join-status")?.textContent).toBe("Saved: Helium, Neon, Argon");
  });

  it("one lock makes all four final, each with its own answer; the results then come one by one", async () => {
    const { root, room } = await asked();
    write(root, 0, ["Musala"]);
    write(root, 3, ["Giza", "Rhodes"]);
    await settle(room);
    room.host({ t: "lock", q: "p1" });
    await settle(room);
    expect(titleOf(root)).toBe("The questions are closed");
    expect([...root.querySelectorAll(".join-result")].map((card) => card.textContent)).toEqual(["Your answerMusala", "Your answerNo answer", "Your answerNo answer", "Your answerGiza, Rhodes"]);
    room.show({ at: "wait" });
    const result = (q: string, mark: Result["mark"], own: Result["own"]): Result => ({ q, right: `right ${q}`, own, mark, points: mark === "wait" ? null : Number(mark === "right") });
    room.host({ t: "result", to: { 1: result("p1", "right", { type: "list", items: ["Musala"] }) } });
    await settle(room);
    expect(titleOf(root)).toBe("Golden pyramid");
    const cards = [...root.querySelectorAll<HTMLElement>(".join-result")];
    expect(cards.map((card) => card.dataset["verdict"])).toEqual(["right", "waiting", "waiting", "waiting"]);
    expect(cards[0]?.textContent).toBe("RightRight answerright p1Your answerMusalaPoints for the question+1");
    expect(cards[3]?.textContent).toBe("Waiting for the checkYour answerGiza, RhodesPoints come after the check");
    const heading = root.querySelector("h1");
    room.host({ t: "result", to: { 1: result("p4", "wrong", { type: "list", items: ["Giza", "Rhodes"] }) } });
    await settle(room);
    // The same screen, changed in place: each card a live region of its own.
    expect([root.querySelector("h1"), root.querySelectorAll(".join-result")[3]]).toEqual([heading, cards[3]]);
    expect(cards.map((card) => card.dataset["verdict"])).toEqual(["right", "waiting", "waiting", "wrong"]);
    expect(cards.every((card) => card.getAttribute("aria-live") === "polite")).toBe(true);
  });

  it("a reload brings every question's answer back, from a picture larger than a host frame", async () => {
    // The largest screen: prompts of 500 four-byte characters, every field full of three-byte ones (≈ 18 KB).
    const long = [1, 2, 3, 4].map((no) => pyramid(no, "😀".repeat(500)));
    const { root, room } = await asked(long);
    const full = (no: number): string[] => Array.from({ length: no }, () => "日".repeat(300));
    for (const place of [0, 1, 2, 3]) write(root, place, full(place + 1));
    await settle(room);
    expect(room.sent("answer")).toHaveLength(4);
    closePages();
    await settle(room);
    const again = openPage(room, { hash: `#${ROOM_PIN}` });
    const socket = room.sockets.at(-1);
    const heard: number[] = [];
    const hear = socket?.hear.bind(socket);
    if (socket !== undefined && hear !== undefined) socket.hear = (data) => { heard.push(utf8Length(String(data))); hear(data); };
    await settle(room);
    expect(Math.max(...heard)).toBeGreaterThan(HOST_FRAME_MAX_BYTES);
    expect(fields(again.root).map((field) => field.textContent.length)).toEqual([300, 2 * 300 + 2, 3 * 300 + 4, 4 * 300 + 6]);
    expect(saveLine(again.root)).toBe("Saved. You can change them while the time runs.");
  });
});

describe("a choice with several right options (P4a-several)", () => {
  const box = (root: HTMLElement, words: string): HTMLButtonElement => {
    const found = [...root.querySelectorAll<HTMLButtonElement>(".join-option")].find((button) => button.textContent.includes(words));
    if (found === undefined) throw new Error(`no option "${words}"`);
    return found;
  };

  it("is a group of check boxes with a hint: a tap switches an option, none picked is no answer", async () => {
    const { root, room } = await asked([SEVERAL]);
    expect(box(root, "Mars").getAttribute("role")).toBe("checkbox");
    expect(box(root, "Mars").hasAttribute("aria-pressed")).toBe(false);
    const hint = root.querySelector(`#${root.querySelector(".join-options")?.getAttribute("aria-describedby") ?? ""}`);
    expect(hint?.textContent).toBe("There may be more than one right answer.");
    box(root, "Mars").click();
    await settle(room);
    box(root, "Venus").click();
    await settle(room);
    expect([box(root, "Mars"), box(root, "Moon"), box(root, "Venus")].map((button) => button.getAttribute("aria-checked"))).toEqual(["true", "false", "true"]);
    box(root, "Mars").click();
    await settle(room);
    box(root, "Venus").click();
    await settle(room);
    expect(answers(room)).toEqual([["s1", { type: "choice", picked: ["a"] }], ["s1", { type: "choice", picked: ["a", "c"] }], ["s1", { type: "choice", picked: ["c"] }], ["s1", null]]);
    expect(box(root, "Venus").getAttribute("aria-checked")).toBe("false");
  });

  it("without `several`, a choice stays a single pick", async () => {
    const { root, room } = await asked([{ id: "s1", no: 2, of: 12, text: "Which is a planet?", type: "choice", options: SEVERAL.options ?? [] }]);
    expect(root.querySelector(".join-text")).toBeNull();
    box(root, "Mars").click();
    await settle(room);
    box(root, "Venus").click();
    await settle(room);
    expect(answers(room)).toEqual([["s1", { type: "choice", picked: ["a"] }], ["s1", { type: "choice", picked: ["c"] }]]);
    expect(box(root, "Mars").getAttribute("aria-pressed")).toBe("false");
  });
});
