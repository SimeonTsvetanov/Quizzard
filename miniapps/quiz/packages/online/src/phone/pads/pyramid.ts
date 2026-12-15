// The Golden pyramid's pad on the phone (SPEC O3, §4b; SOLO-SPEC §8; mock-ups P4f, P4f-kb): the player's field under the
// question — a button that looks like a text field, "Write 3 answers" while empty — opens the entry window: one numbered
// field per answer asked for, „Готово“ in the window's head so it stays above an open keyboard. The fields save
// themselves: a field left (blur), „Готово“, Enter on the last field or Esc sends the whole list when it changed. The
// save line is pinned to the bottom bar (P4f) and repeated in the window ("Записано: Хелий, Неон").
import { ANSWER_TEXT_MAX, type Given } from "@simeonts/quizzard-quiz-online-core";
import { h } from "../dom.ts";
import type { PadView } from "../states.ts";
import type { Pad, PadContext } from "./pad.ts";
import { type StatusLine, statusLine } from "./status.ts";
import { listLine } from "./words.ts";

/** The window's title id. */
const TITLE_ID = "join-entry-title";

/** The answers a list holds, one per field (missing ones empty). */
function itemsOf(given: Given | null, asks: number): readonly string[] {
  const items = given?.type === "list" ? given.items : [];
  return Array.from({ length: asks }, (_, index) => items[index] ?? "");
}

/** The numbered fields of the window. */
function entryInputs(context: PadContext, asks: number): readonly HTMLInputElement[] {
  return Array.from({ length: asks }, (_, index) => h("input", {
    class: "join-entry-input", type: "text", "aria-label": context.say("pad.answerN", { n: index + 1 }), autocomplete: "off", autocapitalize: "sentences",
    spellcheck: "false", maxlength: String(ANSWER_TEXT_MAX), enterkeyhint: index === asks - 1 ? "done" : "next",
  }));
}

/** The field under the question: the answers in one line, or "Write N answers"; its name says both. */
function drawField(field: HTMLButtonElement, text: HTMLElement, context: PadContext, view: PadView, asks: number): void {
  const { say } = context;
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
  readonly inside: StatusLine;
}

/** Enter goes to the next field and, from the last one, closes the window; a letter still being composed is left alone. */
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

/** Builds the entry window, with „Готово“ in its head (it stays above an open keyboard). */
function entryWindow(context: PadContext, asks: number): EntryWindow {
  const { question, say } = context;
  const inputs = entryInputs(context, asks);
  const inside = statusLine({ say, question, change: "pad.changeMany", items: true });
  const done = h("button", { class: "join-entry-done", type: "button" }, say("pad.done"));
  const rows = inputs.map((input, index) => h("label", { class: "join-entry-row" }, h("span", { class: "join-entry-n", "aria-hidden": "true" }, String(index + 1)), input));
  const dialog = h("dialog", { class: "join-dialog", "aria-labelledby": TITLE_ID },
    h("div", { class: "join-dialog-head" }, h("h2", { class: "join-dialog-title", id: TITLE_ID }, say("pad.entryTitle", { no: question.no })), done),
    h("div", { class: "join-dialog-body" }, h("p", { class: "join-entry-prompt" }, question.text), h("div", { class: "join-entry-fields" }, ...rows)),
    h("div", { class: "join-dialog-foot" }, inside.element));
  done.addEventListener("click", () => { dialog.close(); });
  chainFields(inputs, () => { dialog.close(); });
  return { dialog, inputs, inside };
}

/**
 * Creates the Golden pyramid's pad for a `list` question.
 * @param context - the question (its `asks`), its words, the page's words and the `give` action
 */
export function pyramidPad(context: PadContext): Pad {
  const { question, say, give } = context;
  const asks = Math.max(1, question.asks ?? 1);
  const { dialog, inputs, inside } = entryWindow(context, asks);
  const status = statusLine({ say, question, change: "pad.changeMany" });
  const text = h("span", { class: "join-pyramid-field-text" });
  const field = h("button", { class: "join-pyramid-field", type: "button", "aria-haspopup": "dialog" }, text);
  let view: PadView | null = null;
  /** The fields' answers when they differ from the answer shown, else `null`. */
  const changed = (): readonly string[] | null => {
    const items = inputs.map((input) => input.value);
    const shown = itemsOf(view?.given ?? null, asks);
    return items.every((item, index) => item === shown[index]) ? null : items;
  };
  /** Sends the fields when they changed, while the question takes a change. */
  const saveFields = (): void => {
    const items = changed();
    if (view?.isOpen === true && items !== null) give({ type: "list", items });
  };
  field.addEventListener("click", () => {
    if (view?.isOpen !== true || dialog.open) return;
    itemsOf(view.given, asks).forEach((item, index) => { if (inputs[index] !== undefined) inputs[index].value = item; });
    dialog.showModal();
    (inputs.find((input) => input.value.trim() === "") ?? inputs[0])?.focus();
  });
  dialog.addEventListener("close", () => {
    saveFields();
    field.focus();
  });
  for (const input of inputs) input.addEventListener("blur", saveFields);
  context.words.classList.replace("join-q-text", "join-pyramid-text");
  const row = h("li", { class: "join-pyramid-q" }, h("span", { class: "join-pyramid-n", "aria-hidden": "true" }, String(asks)), context.words, field);
  return {
    body: [h("p", { class: "join-text" }, say("pad.listHint")), h("ol", { class: "join-pyramid" }, row), dialog],
    actions: [status.element],
    update: (next) => {
      view = next;
      drawField(field, text, context, next, asks);
      status.show(next.status);
      inside.show(next.status);
      for (const input of inputs) input.readOnly = !next.isOpen;
      if (next.isOpen || !dialog.open) return;
      // The clock reached 0 with the window open: it goes, and what it held is still sent — only the room knows whether
      // it came in time (else it says "late", P5b). After this draw, not inside it.
      const items = changed();
      if (items !== null) queueMicrotask(() => { give({ type: "list", items }); });
      dialog.close();
    },
    dispose: () => { if (dialog.open) dialog.close(); },
  };
}
