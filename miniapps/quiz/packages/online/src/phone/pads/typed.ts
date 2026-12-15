// The written pads (SPEC O3, §4b; mock-ups P4c, P4d, P4c-kb): a field and „Запиши“ beside it — an open answer, or a
// number with its unit on the number keyboard (a decimal comma is kept as typed: the host reads it in the quiz's
// language, as the player does). Enter sends too. What is typed and not sent is the page's draft, so the save line can
// say it is not saved; once sent, the field shows the model's answer. Closed, the field is read only and keeps the focus.
import { ANSWER_TEXT_MAX, type Given } from "@simeonts/quizzard-quiz-online-core";
import { h } from "../dom.ts";
import type { PhoneTextKey } from "../i18n/index.ts";
import type { PadView } from "../states.ts";
import type { Pad, PadContext } from "./pad.ts";
import { statusLine } from "./status.ts";
import { fieldText } from "./words.ts";

/** The field's id, for its label. */
const FIELD_ID = "join-answer";
/** The longest number a team types: room for "-1 000 000,125" and a little more. */
const NUMBER_TEXT_MAX = 24;

/** The answer a field's text gives, or why it gives none. */
function answerOfText(type: "open" | "number", text: string): { readonly given: Given } | { readonly error: PhoneTextKey } {
  const typed = text.trim();
  if (typed === "") return { error: "pad.empty" };
  if (type === "number" && !/\d/.test(typed)) return { error: "pad.notNumber" };
  return { given: { type, text: typed } };
}

/** The field: an open answer's keyboard with capitals, or the number keyboard; never filled in by the browser. */
function answerField(type: "open" | "number", unit: string | undefined): HTMLInputElement {
  const keys = type === "number" ? { inputmode: "decimal", maxlength: String(NUMBER_TEXT_MAX), autocapitalize: "off" } : { inputmode: "text", maxlength: String(ANSWER_TEXT_MAX), autocapitalize: "sentences" };
  const described = unit === undefined ? {} : { "aria-describedby": `${FIELD_ID}-unit` };
  return h("input", { class: "join-input", id: FIELD_ID, type: "text", autocomplete: "off", spellcheck: "false", enterkeyhint: "send", ...keys, ...described });
}

/**
 * Creates a written pad: an open answer or a number.
 * @param context - the question, its words, the page's words, the draft and the `give` action
 */
export function typedPad(context: PadContext): Pad {
  const { question, say, give, draft } = context;
  const type = question.type === "number" ? "number" : "open";
  const input = answerField(type, question.unit);
  const save = h("button", { class: "join-button", type: "submit" }, say("pad.save"));
  const error = h("p", { class: "join-error", role: "alert" });
  const status = statusLine({ say, question, change: "pad.changeOne" });
  const unit = question.unit === undefined ? [] : [h("span", { class: "join-unit", id: `${FIELD_ID}-unit` }, question.unit)];
  const box = h("span", { class: "join-input-box" }, input, ...unit);
  const form = h("form", { class: "join-field", novalidate: "" }, h("label", { class: "join-label", for: FIELD_ID }, say("pad.label")), h("div", { class: "join-entry" }, box, save), error);
  let view: PadView | null = null;
  const showError = (text: string): void => {
    error.textContent = text;
    input.setAttribute("aria-invalid", String(text !== ""));
  };
  input.addEventListener("input", () => {
    showError("");
    // Words that match the answer shown are no change: the draft goes, and with it "not saved".
    draft.typed = input.value.trim() === fieldText(view?.given ?? null).trim() ? null : { q: question.id, values: [input.value] };
    context.refresh();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (view?.isOpen !== true) return;
    const read = answerOfText(type, input.value);
    if ("error" in read) {
      showError(say(read.error));
      return;
    }
    showError(give(read.given) === null ? "" : say("pad.tooLong"));
  });
  return {
    body: [context.words, form, status.element],
    actions: [],
    update: (next) => {
      view = next;
      const typed = draft.typed?.q === question.id ? draft.typed.values[0] : undefined;
      const shown = typed ?? fieldText(next.given);
      // The field being typed in holds the newest words: writing them back would move the caret.
      if (input.value !== shown && document.activeElement !== input) input.value = shown;
      input.readOnly = !next.isOpen;
      save.setAttribute("aria-disabled", String(!next.isOpen));
      status.show(next.status);
    },
  };
}
