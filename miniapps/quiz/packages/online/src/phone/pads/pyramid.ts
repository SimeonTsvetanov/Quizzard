// The Golden pyramid's pad on the phone (SPEC O3, §4b; SOLO-SPEC §8; mock-ups P4f, P4f-kb): the player's field under a
// question — a button that looks like a text field, "Write 3 answers" while empty — opens the entry window: one numbered
// field per answer asked for, „Готово“ in the window's head so it stays above an open keyboard. The fields save
// themselves: a pause in typing, a field left (blur), „Готово“, Enter on the last field or Esc sends the whole list when
// it changed. The window repeats its question's save line ("Записано: Хелий, Неон"); a list the room would refuse keeps
// it open with the reason, and with the connection lost it stays in reach and says so (what it sends waits for the room,
// run.ts). Words a window was closed on without sending come back when it opens again. A question alone (a list outside
// the pyramid's screen) gets its pad here, the save line pinned to the bottom bar; a screen of several is
// pyramid-screen.ts.
import { ANSWER_TEXT_MAX, type AnswerFault, type Given, type PhoneQuestion } from "@simeonts/quizzard-quiz-online-core";
import { h, icon } from "../dom.ts";
import type { PhoneTextKey } from "../i18n/index.ts";
import type { PadView } from "../states.ts";
import type { Say } from "../views/frame.ts";
import type { Pad, PadContext } from "./pad.ts";
import { type StatusLine, statusLine } from "./status.ts";
import { AUTOSAVE_MS } from "./typed.ts";
import { listLine } from "./words.ts";

/** The answers a list holds, one per field (missing ones empty). */
function itemsOf(given: Given | null, asks: number): readonly string[] {
  const items = given?.type === "list" ? given.items : [];
  return Array.from({ length: asks }, (_, index) => items[index] ?? "");
}

/** The numbered fields of the window. */
function entryInputs(say: Say, asks: number): readonly HTMLInputElement[] {
  return Array.from({ length: asks }, (_, index) => h("input", {
    class: "join-entry-input", type: "text", "aria-label": say("pad.answerN", { n: index + 1 }), autocomplete: "off", autocapitalize: "sentences",
    spellcheck: "false", maxlength: String(ANSWER_TEXT_MAX), enterkeyhint: index === asks - 1 ? "done" : "next",
  }));
}

/** The field under the question: the answers in one line, or "Write N answers"; its name says both. */
function drawField(field: HTMLButtonElement, text: HTMLElement, say: Say, view: PadView, asks: number): void {
  const typed = view.given?.type === "list" ? listLine(view.given.items) : "";
  const empty = asks === 1 ? say("pad.writeOne") : say("pad.writeMany", { count: asks });
  text.textContent = typed === "" ? empty : typed;
  field.toggleAttribute("data-empty", typed === "");
  field.setAttribute("aria-label", typed === "" ? empty : say("pad.yourAnswers", { answers: typed }));
  // `aria-disabled`, not `disabled`: a field that had the focus when the time ran out keeps it.
  field.setAttribute("aria-disabled", String(!view.isOpen));
}

/** The entry window: the question's prompt, a numbered field per answer asked for, „Готово“ and the save line. */
interface EntryWindow {
  readonly dialog: HTMLDialogElement;
  readonly inputs: readonly HTMLInputElement[];
  readonly done: HTMLButtonElement;
  readonly inside: StatusLine;
  /** Why the list was not sent (the room would refuse it); empty when it was. */
  readonly fault: HTMLElement;
  /** The connection is lost: what is sent waits for the room. */
  readonly away: HTMLElement;
}

/** Why a list is not sent, as the window says it. */
const FAULT_TEXT: Readonly<Record<AnswerFault, PhoneTextKey>> = { size: "pad.tooLongMany", shape: "pad.refusedShape" };

/** Enter goes to the next field and, from the last one, asks to close the window; a letter being composed is left alone. */
function chainFields(inputs: readonly HTMLInputElement[], close: () => void): void {
  for (const [index, input] of inputs.entries()) {
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      const next = inputs[index + 1];
      if (next === undefined) close();
      else next.focus();
    });
  }
}

/** Builds the entry window of a question, with „Готово“ in its head (it stays above an open keyboard). */
function entryWindow({ say, question, place, isUntilRound = false }: RowContext): EntryWindow {
  const asks = Math.max(1, question.asks ?? 1);
  const inputs = entryInputs(say, asks);
  const inside = statusLine({ say, question, change: "pad.changeMany", items: true, isUntilRound });
  const fault = h("p", { class: "join-error", role: "alert" });
  const away = h("p", { class: "join-note", role: "status", hidden: "" }, icon("info"), say("pad.away"));
  const done = h("button", { class: "join-entry-done", type: "button" }, say("pad.done"));
  const rows = inputs.map((input, index) => h("label", { class: "join-entry-row" }, h("span", { class: "join-entry-n", "aria-hidden": "true" }, String(index + 1)), input));
  // Each question of a screen has its window, named by its place on the screen (a question's id may hold any text).
  const titleId = `join-entry-${String(place)}`;
  const dialog = h("dialog", { class: "join-dialog", "aria-labelledby": titleId },
    h("div", { class: "join-dialog-head" }, h("h2", { class: "join-dialog-title", id: titleId }, say("pad.entryTitle", { no: question.no })), done),
    h("div", { class: "join-dialog-body" }, h("p", { class: "join-entry-prompt" }, question.text), h("div", { class: "join-entry-fields" }, ...rows)),
    h("div", { class: "join-dialog-foot" }, fault, away, inside.element));
  return { dialog, inputs, done, inside, fault, away };
}

/** What a pyramid row is made with: the page's words, its question and its words, and the `give` action. */
export interface RowContext {
  readonly say: Say;
  readonly question: PhoneQuestion;
  /** The question's words: the screen's `h1` for a question alone, an `h2` on a screen of several. */
  readonly words: HTMLElement;
  readonly give: PadContext["give"];
  /** Its place on the screen, from 0. */
  readonly place: number;
  /** Whether the room is out of reach now (the window says so; what it sends waits). */
  readonly isAway: () => boolean;
  /** The question takes changes until its round ends (see `PadContext`). */
  readonly isUntilRound?: boolean;
}

/** One question of the pyramid on the screen: its row (number, words, field) and its entry window. */
export interface PyramidRow {
  readonly row: HTMLLIElement;
  readonly dialog: HTMLDialogElement;
  /** Draws the field and the window's save line from the question's pad view. */
  readonly update: (view: PadView) => void;
  /** Sends what the open window holds and the room does not have; returns whether something went out. */
  readonly flush: () => boolean;
  readonly dispose: () => void;
}

/** What a row keeps between draws: the question's pad view, and the words a window was closed on without sending. */
interface RowState {
  view: PadView | null;
  unsent: readonly string[] | null;
}

/** The window's answers when they differ from the answer shown, else `null`. */
function changedItems(entry: EntryWindow, state: RowState, asks: number): readonly string[] | null {
  const items = entry.inputs.map((input) => input.value);
  const shown = itemsOf(state.view?.given ?? null, asks);
  return items.every((item, index) => item === shown[index]) ? null : items;
}

/**
 * Sends the window's answers when they changed, while the question takes a change; a list the room would refuse is not
 * sent and the window says why.
 * @returns whether nothing is left unsent (the window may close)
 */
function sendItems(context: RowContext, entry: EntryWindow, state: RowState): boolean {
  const items = changedItems(entry, state, Math.max(1, context.question.asks ?? 1));
  if (state.view?.isOpen !== true || items === null) return true;
  const fault = context.give({ type: "list", items });
  entry.fault.replaceChildren(...(fault === null ? [] : [icon("alert"), context.say(FAULT_TEXT[fault])]));
  return fault === null;
}

/** Wires the field and its window: open with the answers (or the words left unsent), send, close only once sent. */
function wireWindow(context: RowContext, entry: EntryWindow, field: HTMLButtonElement, state: RowState): void {
  const { dialog, inputs } = entry;
  const asks = Math.max(1, context.question.asks ?? 1);
  const close = (): void => { if (sendItems(context, entry, state)) dialog.close(); };
  field.addEventListener("click", () => {
    if (state.view?.isOpen !== true || dialog.open) return;
    const items = state.unsent ?? itemsOf(state.view.given, asks);
    state.unsent = null;
    items.forEach((item, index) => { if (inputs[index] !== undefined) inputs[index].value = item; });
    dialog.showModal();
    (inputs.find((input) => input.value.trim() === "") ?? inputs[0])?.focus();
  });
  entry.done.addEventListener("click", close);
  chainFields(inputs, close);
  // Esc closes only what could be sent; a browser that closes it anyway (a second Esc) leaves the words for next time.
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener("close", () => {
    state.unsent = changedItems(entry, state, asks);
    field.focus();
  });
  // The words save themselves after a pause in typing too (Moni 2026-12-16), not only when a field is left.
  let timer: ReturnType<typeof setTimeout> | null = null;
  const sendNow = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    sendItems(context, entry, state);
  };
  for (const input of inputs) {
    input.addEventListener("input", () => {
      entry.fault.replaceChildren();
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(sendNow, AUTOSAVE_MS);
    });
    input.addEventListener("blur", sendNow);
  }
  dialog.addEventListener("close", () => { if (timer !== null) clearTimeout(timer); });
}

/**
 * Creates one question of the Golden pyramid: its number on the round's gold, its words, the field under them and the
 * window the field opens. The window's fields save themselves; the clock reaching 0 with the window open closes it.
 * @param context - the page's words, the question, its words, the `give` action and whether the room is out of reach
 */
export function pyramidRow(context: RowContext): PyramidRow {
  const { question, say, give, words } = context;
  const asks = Math.max(1, question.asks ?? 1);
  const entry = entryWindow(context);
  const { dialog, inputs, inside } = entry;
  const text = h("span", { class: "join-pyramid-field-text" });
  const field = h("button", { class: "join-pyramid-field", type: "button", "aria-haspopup": "dialog" }, text);
  const state: RowState = { view: null, unsent: null };
  wireWindow(context, entry, field, state);
  words.classList.replace("join-q-text", "join-pyramid-text");
  // The field's name says what to do ("Write 3 answers"); its description, which question it answers.
  if (words.id === "") words.id = `join-pyramid-q-${String(context.place)}`;
  field.setAttribute("aria-describedby", words.id);
  const row = h("li", { class: "join-pyramid-q" }, h("span", { class: "join-pyramid-n", "aria-hidden": "true" }, String(asks)), words, field);
  return {
    row, dialog,
    update: (next) => {
      state.view = next;
      drawField(field, text, say, next, asks);
      inside.show(next.status);
      entry.away.hidden = !context.isAway();
      for (const input of inputs) input.readOnly = !next.isOpen;
      if (next.isOpen || !dialog.open) return;
      // The clock reached 0 with the window open: it goes, and what it held is still sent — only the room knows whether
      // it came in time (else it says "late", P5b). After this draw, not inside it.
      const items = changedItems(entry, state, asks);
      if (items !== null) queueMicrotask(() => { give({ type: "list", items }); });
      dialog.close();
    },
    flush: () => {
      const isChanged = dialog.open && state.view?.isOpen === true && changedItems(entry, state, asks) !== null;
      return isChanged && sendItems(context, entry, state);
    },
    dispose: () => { if (dialog.open) dialog.close(); },
  };
}

/**
 * Creates the Golden pyramid's pad for a `list` question shown alone: the hint, its row, the save line in the bottom bar.
 * @param context - the question (its `asks`), its words, the page's words and the `give` action
 */
export function pyramidPad(context: PadContext): Pad {
  const { question, say } = context;
  const row = pyramidRow({ ...context, place: 0 });
  const status = statusLine({ say, question, change: "pad.changeMany", isUntilRound: context.isUntilRound });
  return {
    body: [h("p", { class: "join-text" }, say("pad.listHint")), h("ol", { class: "join-pyramid" }, row.row)],
    layers: [row.dialog],
    actions: [status.element],
    update: (next) => {
      row.update(next);
      status.show(next.status);
    },
    flush: row.flush,
    dispose: row.dispose,
  };
}
