// @vitest-environment jsdom
// The open round on the phone page (docs/online/EARLIER-ANSWERS.md §4; mock-ups P9a–P9d) against a room run by
// online-core's own `roomStep`: the strip of the round's questions, an earlier one answered and changed, the way back to
// the big screen's, nobody moved away from what they are doing by the quizmaster's move, a question's own time up, one too
// far back, and the round's answers handed in — held only by the quizmaster's own word, missing out loud.
import { type PhoneModel, type PhoneQuestion, type PhoneSheet, type Show, phoneStart } from "@simeonts/quizzard-quiz-online-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lateNotes } from "../src/phone/handed.ts";
import { LATE_SEEN_MS } from "../src/phone/late-seen.ts";
import { WAKE_WAIT_MS } from "../src/link/transport.ts";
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

const OF = 30;
const question = (no: number, more: Pick<PhoneQuestion, "type"> & Partial<PhoneQuestion> = { type: "open" }): PhoneQuestion => ({ id: `q${String(no)}`, no, of: OF, text: `Words of question ${String(no)}`, ...more });
const ROUND: readonly PhoneQuestion[] = Array.from({ length: OF }, (_, index) => index + 1).map((no) => {
  if (no === 2) return question(no, { type: "trueFalse" });
  if (no === 4) return question(no, { type: "list", asks: 2 });
  return question(no);
});
const NEXT = { no: 2, of: 2, name: "Music", kind: "standard", from: 1, to: 8 } as const;
const THIS = { no: 1, of: 2, name: "History", kind: "standard", from: 1, to: OF } as const;

type Opened = ReturnType<typeof openPage> & { readonly room: PhoneRoom };

/** The host shows question `live` of the round, those before it open too. */
async function goTo(room: PhoneRoom, live: number, seconds: number | null = 30): Promise<void> {
  const q = ROUND[live - 1];
  if (q === undefined) throw new Error("no such question");
  const earlier = ROUND.slice(0, live - 1).slice(-24);
  room.show({ at: "question", q, round: "s1", soft: true, clock: seconds === null ? null : { run: true, leftMs: seconds * 1000 }, ...(earlier.length === 0 ? {} : { earlier }) });
  await settle(room);
}

/** A page whose team "Owls" joined, the round at question `live` (every one before it was shown too). */
async function playing(live: number): Promise<Opened> {
  const room = new PhoneRoom();
  const opened = openPage(room, { hash: `#${ROOM_PIN}` });
  await settle(room);
  typeInto(opened.root.querySelector<HTMLInputElement>("input[name=team]"), "Owls");
  press(opened.root, "Join the game");
  await settle(room);
  for (let no = 1; no <= live; no += 1) await goTo(room, no);
  return { ...opened, room };
}

const chips = (root: HTMLElement): HTMLButtonElement[] => [...root.querySelectorAll<HTMLButtonElement>(".join-strip-chip")];
const names = (root: HTMLElement): (string | null)[] => chips(root).map((chip) => chip.getAttribute("aria-label"));
const status = (root: HTMLElement): string => root.querySelector(".join-status")?.textContent ?? "";
const back = (root: HTMLElement): HTMLButtonElement | null => root.querySelector<HTMLButtonElement>(".join-back:not([hidden])");
const backWords = (root: HTMLElement): string | undefined => back(root)?.querySelector(":scope > span:not([aria-hidden])")?.textContent;
const todo = (root: HTMLElement): HTMLButtonElement | null => root.querySelector<HTMLButtonElement>(".join-todo:not([hidden])");
const said = (root: HTMLElement): string => root.querySelector(".join-said")?.textContent ?? "";
const field = (root: HTMLElement): HTMLInputElement => {
  const input = root.querySelector<HTMLInputElement>("#join-answer");
  if (input === null) throw new Error("no answer field");
  return input;
};
const text = (words: string): unknown => ({ type: "open", text: words });
const sentTo = (room: PhoneRoom): unknown[] => room.sent("answer").map((frame) => [frame["q"], frame["given"]]);

/** Opens a question of the strip. */
async function open({ root, room }: Opened, no: number): Promise<void> {
  chips(root)[no - 1]?.click();
  await settle(room);
}

/** Writes an answer and saves it. */
async function save({ root, room }: Opened, text: string): Promise<void> {
  field(root).focus();
  typeInto(field(root), text);
  press(root, "Save");
  await settle(room);
}

/** The host leaves the round's questions: its sheet is shut, the answers come next. */
async function endRound(room: PhoneRoom, live: number): Promise<void> {
  room.host({ t: "lock", q: `q${String(live)}`, last: true });
  room.show({ at: "answers", round: THIS, next: NEXT });
  await settle(room);
}

/** The host says which of the team's answers it has: the newest the phone sent of each question, without `lost`. */
async function sayHeld(room: PhoneRoom, lost: readonly string[] = []): Promise<void> {
  const newest = new Map(room.sent("answer").map((frame) => [String(frame["q"]), Number(frame["n"])]));
  const have = [...newest].filter(([q]) => !lost.includes(q)).map(([q, n]) => ({ q, n }));
  room.host({ t: "receipt", to: { 1: { round: "s1", have } } });
  await settle(room);
}

const handedRows = (root: HTMLElement): (string | undefined)[] => [...root.querySelectorAll(".join-round-list > li")].map((row) => row.querySelector(".join-round-own")?.textContent);

describe("the strip of the round's questions (P9a)", () => {
  it("comes with the second question, says how each answer stands, and follows the quizmaster", async () => {
    const page = await playing(1);
    const { root, room } = page;
    expect(root.querySelector<HTMLElement>(".join-strip-nav")?.hidden).toBe(true);
    await save(page, "Danube");
    expect(status(root)).toBe("Saved. You can change it until the round ends.");
    await goTo(room, 2);
    await goTo(room, 3);
    expect(titleOf(root)).toBe("Words of question 3");
    expect(names(root)).toEqual(["Question 1, answered", "Question 2, no answer yet", "Question 3, no answer yet, on the big screen now"]);
    expect(chips(root).map((chip) => chip.getAttribute("aria-current"))).toEqual([null, null, "true"]);
    expect(back(root)).toBeNull();
    expect(root.querySelector("nav")?.getAttribute("aria-label")).toBe("Questions of this round");
  });

  it("“1 question without an answer” opens the first of them; the question on the big screen does not count", async () => {
    const page = await playing(2);
    const { root, room } = page;
    expect(todo(root)?.textContent).toBe("1 question without an answer");
    await goTo(room, 3);
    expect(todo(root)?.textContent).toBe("2 questions without an answer");
    todo(root)?.click();
    await settle(room);
    expect(titleOf(root)).toBe("Words of question 1");
    expect(todo(root)).toBeNull();
    await save(page, "Danube");
    back(root)?.click();
    await settle(room);
    expect(todo(root)?.textContent).toBe("1 question without an answer");
  });
});

describe("an earlier question (P9b, P9c)", () => {
  it("shows its saved answer, takes a change, and one button goes back with the time left in it", async () => {
    const page = await playing(1);
    const { root, room } = page;
    await save(page, "Rhine");
    await goTo(room, 2);
    await open(page, 1);
    expect(field(root).value).toBe("Rhine");
    expect(root.querySelector<HTMLElement>(".join-q-meta .join-clock")?.hidden).toBe(true);
    expect(backWords(root)).toBe("Back to question 2");
    expect(back(root)?.querySelector(".join-clock--mini")?.textContent).toContain("30");
    await save(page, "Danube");
    expect(sentTo(room)).toEqual([["q1", text("Rhine")], ["q1", text("Danube")]]);
    back(root)?.click();
    await settle(room);
    expect(titleOf(root)).toBe("Words of question 2");
  });

  it("the quizmaster goes on: the team stays, the button and a spoken line say so, once", async () => {
    const page = await playing(2);
    const { root, room } = page;
    await open(page, 1);
    const shown = field(root);
    expect(said(root)).toBe("");
    await goTo(room, 3);
    expect(field(root)).toBe(shown);
    expect(titleOf(root)).toBe("Words of question 1");
    expect(backWords(root)).toBe("Question 3 is on now");
    expect(said(root)).toBe("Question 3 is on the big screen now.");
    expect(names(root).at(-1)).toBe("Question 3, no answer yet, on the big screen now");
    back(root)?.click();
    await settle(room);
    expect(titleOf(root)).toBe("Words of question 3");
    expect(back(root)).toBeNull();
  });

  it("a page loaded again shows the question on the big screen, the answers kept in the strip", async () => {
    const page = await playing(1);
    await save(page, "Danube");
    await goTo(page.room, 2);
    await open(page, 1);
    page.page.stop();
    page.root.remove();
    const again = openPage(page.room, { hash: "" });
    await settle(page.room);
    expect(titleOf(again.root)).toBe("Words of question 2");
    expect(names(again.root)[0]).toBe("Question 1, answered");
  });
});

describe("nothing in use is taken away", () => {
  it("the quizmaster goes on while a field is being typed in: the words stay, and the phone follows only when asked", async () => {
    const page = await playing(3);
    const { root, room } = page;
    field(root).focus();
    typeInto(field(root), "Dan");
    await goTo(room, 4);
    expect(titleOf(root)).toBe("Words of question 3");
    expect(document.activeElement).toBe(field(root));
    expect(field(root).value).toBe("Dan");
    expect(backWords(root)).toBe("Question 4 is on now");
    typeInto(field(root), "Danube");
    back(root)?.click();
    await settle(room);
    expect(titleOf(root)).toBe("Words of question 4");
    expect(sentTo(room).at(-1)).toEqual(["q3", text("Danube")]);
    expect(names(root)[2]).toBe("Question 3, answered");
  });

  it("words typed and not sent go out before another question opens", async () => {
    const page = await playing(3);
    field(page.root).focus();
    typeInto(field(page.root), "Danube");
    await open(page, 1);
    expect(sentTo(page.room)).toEqual([["q3", text("Danube")]]);
    expect(titleOf(page.root)).toBe("Words of question 1");
  });

  it("an open window of several answers stays open, and its answers are kept", async () => {
    const page = await playing(4);
    const { root, room } = page;
    root.querySelector<HTMLButtonElement>(".join-entry-open, .join-pyramid-field, [aria-haspopup=dialog]")?.click();
    const dialog = root.querySelector("dialog");
    expect(dialog?.open).toBe(true);
    await goTo(room, 5);
    expect(root.querySelector("dialog")).toBe(dialog);
    expect(dialog?.open).toBe(true);
    expect(backWords(root)).toBe("Question 5 is on now");
  });
});

describe("what a question can still take", () => {
  it("its own time up: said, and the answer is still saved", async () => {
    const page = await playing(2);
    const { root, room, clock } = page;
    await goTo(room, 3, 1);
    clock.now += 1_500;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(status(root)).toBe("Time is up for this question. You can still answer until the round ends.");
    expect(field(root).readOnly).toBe(false);
    await save(page, "Danube");
    expect(status(root)).toBe("Saved. You can change it until the round ends.");
    expect(names(root)[2]).toBe("Question 3, answered, on the big screen now");
  });

  it("more than 24 questions back: to be read, not changed, and it does not count as one to answer", async () => {
    const page = await playing(26);
    const { root } = page;
    expect(todo(root)?.textContent).toBe("24 questions without an answer");
    await open(page, 1);
    expect(field(root).readOnly).toBe(true);
    expect(status(root)).toBe("This question is too far back: its answer can't be changed any more.");
    await open(page, 3);
    expect(field(root).readOnly).toBe(false);
  });
});

describe("the round is over (P9d)", () => {
  it("the answers one under the other; “the quizmaster has them” only by the quizmaster's own word", async () => {
    const page = await playing(1);
    const { root, room } = page;
    await save(page, "Danube");
    await goTo(room, 2);
    await goTo(room, 3);
    await open(page, 2);
    await endRound(room, 3);
    expect(titleOf(root)).toBe("The round is over");
    expect(status(root)).toBe("Handing in your answers…");
    expect(handedRows(root)).toEqual(["Danube", "No answer", "No answer"]);
    expect(root.textContent).toContain("Music");
    await sayHeld(room);
    expect(status(root)).toBe("The quizmaster has your answers. 1\u00A0of\u00A03 answered.");
    expect(root.querySelector(".join-alert")?.textContent).toBe("");
  });

  it("an answer the quizmaster lacks is one loud line, there on the next screens too, and gone once it is there", async () => {
    const page = await playing(1);
    const { root, room } = page;
    await save(page, "Danube");
    await goTo(room, 2);
    await endRound(room, 2);
    await sayHeld(room, ["q1"]);
    const alert = root.querySelector(".join-alert");
    expect(alert?.getAttribute("role")).toBe("alert");
    expect(alert?.textContent).toBe("1 of your answers did not reach the quizmaster. Tell the quizmaster now.");
    expect(handedRows(root)[0]).toBe("DanubeDid not reach the quizmaster");
    expect(root.querySelector<HTMLElement>(".join-status")?.hidden).toBe(true);
    room.show({ at: "answer", q: { id: "q1", no: 1, of: OF, text: "Words of question 1" }, right: "Danube" });
    await settle(room);
    expect(root.querySelector(".join-alert")?.textContent).toContain("did not reach the quizmaster");
    await sayHeld(room);
    expect(root.querySelector(".join-alert")?.textContent).toBe("");
  });

  it("words typed and not sent as the round ends are not lost unsaid: they stand beside the answer that counts", async () => {
    const page = await playing(1);
    const { root, room } = page;
    await save(page, "Rhine");
    await goTo(room, 2);
    await open(page, 1);
    field(root).focus();
    typeInto(field(root), "Danube");
    await endRound(room, 2);
    expect(sentTo(room)).toEqual([["q1", text("Rhine")]]);
    expect(handedRows(root)[0]).toBe("RhineDid not arrive in time: Danube");
  });
});

describe("a phone that knows the round only from its picture", () => {
  it("back after the round: the round's list is there again, with the quizmaster's word", async () => {
    const page = await playing(1);
    await save(page, "Danube");
    await goTo(page.room, 2);
    await endRound(page.room, 2);
    page.page.stop();
    page.root.remove();
    const again = openPage(page.room, { hash: "" });
    await settle(page.room);
    expect(titleOf(again.root)).toBe("The round is over");
    expect(status(again.root)).toBe("Handing in your answers…");
    await sayHeld(page.room);
    expect(status(again.root)).toBe("The quizmaster has your answers. 1\u00A0of\u00A02 answered.");
    expect(handedRows(again.root)).toEqual(["Danube", "No answer"]);
  });

  it("changes that came too late have their questions' numbers and whether an earlier answer counts, on every screen until the team was shown them", () => {
    const shut: PhoneSheet = {
      round: "s1", shut: true, questions: ROUND.slice(0, 3), receipt: null,
      confirmed: [{ q: "q1", n: 1, given: { type: "open", text: "Rhine" } }, { q: "q3", n: 2, given: null }],
      late: [{ q: "q1", given: { type: "open", text: "Danube" } }, { q: "q3", given: { type: "open", text: "Oslo" } }],
    };
    const at = (show: Show): PhoneModel => ({ ...phoneStart(), sheet: shut, picture: { v: 1, lang: "en", name: "Owls", hero: "owl", state: "idle", show, ends: null, now: 0, n: 2 } });
    const notes = [{ no: 1, hasEarlier: true, isPast: false }, { no: 3, hasEarlier: false, isPast: false }];
    expect(lateNotes(at({ at: "round", round: NEXT }))).toEqual(notes);
    expect(lateNotes(at({ at: "answers", round: THIS, next: NEXT }))).toEqual(notes);
    expect(lateNotes(at({ at: "end" }))).toEqual(notes);
    expect(lateNotes({ ...at({ at: "round", round: NEXT }), sheet: { ...shut, late: shut.late.map((change) => ({ ...change, shown: true as const })) } })).toEqual([]);
    expect(lateNotes({ ...at({ at: "end" }), bye: "ended" })).toEqual([]);
    expect(lateNotes({ ...at({ at: "round", round: NEXT }), sheet: { ...shut, shut: false } })).toEqual([]);
  });
});

describe("a change typed on a connection that died quietly, its round over since", () => {
  const LINE = "Your change to question 1 of an earlier round did not arrive in time. The earlier answer counts.";
  const late = (root: HTMLElement): string => root.querySelector(".join-late")?.textContent ?? "";
  const showPage = (isShown: boolean): void => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (isShown ? "visible" : "hidden") });
    document.dispatchEvent(new Event("visibilitychange"));
  };
  afterEach(() => { showPage(true); });

  /** The phone comes back when the next round is on: question 1 of round 2. */
  async function backInNextRound(): Promise<Opened> {
    const page = await playing(1);
    const { root, room } = page;
    await save(page, "Rhine");
    room.silence(0);
    field(root).focus();
    typeInto(field(root), "Danube");
    press(root, "Save");
    room.host({ t: "lock", q: "q1", last: true });
    room.show({ at: "answers", round: THIS, next: NEXT });
    showNext(room, 1);
    // Locked and unlocked: the page finds its connection dead, and opens another.
    showPage(false);
    showPage(true);
    await vi.advanceTimersByTimeAsync(WAKE_WAIT_MS + 100);
    await settle(room);
    return page;
  }

  /** The next round's question `no`. */
  function showNext(room: PhoneRoom, no: number): void {
    room.show({ at: "question", q: { ...question(no), id: `m${String(no)}`, of: 8, text: `Music ${String(no)}` }, round: "s2", soft: true, clock: null });
  }

  it("is said once: it stays on the screen it was seen on, and the next question comes without it", async () => {
    const { root, room } = await backInNextRound();
    expect(titleOf(root)).toBe("Music 1");
    expect(late(root)).toBe(LINE);
    await vi.advanceTimersByTimeAsync(LATE_SEEN_MS + 100);
    expect(late(root)).toBe(LINE);
    showNext(room, 2);
    await settle(room);
    expect(titleOf(root)).toBe("Music 2");
    expect(late(root)).toBe("");
  });

  it("is still said on the next screen while nobody could have seen it: gone too soon, or on a locked phone", async () => {
    const { root, room } = await backInNextRound();
    await vi.advanceTimersByTimeAsync(LATE_SEEN_MS / 2);
    showPage(false);
    await vi.advanceTimersByTimeAsync(LATE_SEEN_MS * 3);
    showNext(room, 2);
    await settle(room);
    expect(late(root)).toBe(LINE);
    showPage(true);
    await vi.advanceTimersByTimeAsync(LATE_SEEN_MS + 100);
    showNext(room, 3);
    await settle(room);
    expect(late(root)).toBe("");
  });
});

describe("a Golden pyramid keeps today's screen", () => {
  it("its questions all on the screen, its clock hard, no strip and no way back", async () => {
    const page = await playing(1);
    const { root, room, clock } = page;
    const level = (no: number): PhoneQuestion => ({ id: `p${String(no)}`, no, of: 2, text: `Level ${String(no)}`, type: "list", asks: no });
    room.show({ at: "question", q: level(1), more: [level(2)], round: "s2", clock: { run: true, leftMs: 1_000 } });
    await settle(room);
    expect(titleOf(root)).toBe("Golden pyramid");
    expect(root.querySelector<HTMLElement>(".join-strip-nav")?.hidden).toBe(true);
    clock.now += 1_500;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(root.textContent).toContain("Time is up. Waiting for the quizmaster to close the question.");
    expect(root.textContent).not.toContain("until the round ends");
  });
});
