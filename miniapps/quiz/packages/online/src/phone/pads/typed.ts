// The written pads (SPEC O3, §4b; mock-ups P4c, P4d, P4c-kb): a field and „Запиши“ beside it — an open answer, or a
// number with its unit on the number keyboard (a decimal comma is kept as typed: the host reads it in the quiz's
// language, as the player does). Enter sends too, and so does a pause in typing, leaving the field, the page going to the
// background or the clock reaching 0 (Moni 2026-12-16: half an answer typed and never saved still counts) — never an
// empty answer or one the room would refuse. What is typed and not sent is the page's draft, so the save line can say it
// is not saved; once sent, the field shows the model's answer. Closed, the field is read only and keeps the focus.
// „Запиши“ and Enter also end the writing: the field lets the focus go, so the keyboard closes and the phone follows the
// big screen again (viewing.ts: a field in use holds it); Tab goes on from the field, and the save line is spoken.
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
/** How long typing must pause before the words save themselves, in ms. */
export const AUTOSAVE_MS = 800;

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

/** Whether the field holds the answer the pad shows (one there is), unchanged. */
function isShown(view: PadView, text: string): boolean {
  return view.given !== null && text.trim() === fieldText(view.given).trim();
}

/** Typed words saving themselves: after a pause in typing, when the field is left, when the page goes to the background. */
interface Autosaver {
  /** Starts the pause again (`true`), or stops it (`false`: nothing is left to save). */
  readonly schedule: (isTyped: boolean) => void;
  readonly stop: () => void;
  readonly dispose: () => void;
}

/**
 * Makes a field's words save themselves.
 * @param input - the field
 * @param save - sends what the field holds, when there is something to send
 */
function autosaver(input: HTMLInputElement, save: () => unknown): Autosaver {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const stop = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const now = (): void => {
    stop();
    save();
  };
  const onHidden = (): void => { if (document.visibilityState === "hidden") now(); };
  input.addEventListener("blur", now);
  document.addEventListener("visibilitychange", onHidden);
  window.addEventListener("pagehide", now);
  return {
    schedule: (isTyped) => {
      stop();
      if (isTyped) timer = setTimeout(now, AUTOSAVE_MS);
    },
    stop,
    dispose: () => {
      stop();
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", now);
    },
  };
}

/** The pad's form: the field with its label and unit, „Запиши“ beside it, the line that says why an answer was not sent. */
function answerForm({ question, say }: PadContext, type: "open" | "number"): { readonly form: HTMLFormElement; readonly input: HTMLInputElement; readonly save: HTMLButtonElement; readonly showError: (text: string) => void } {
  const input = answerField(type, question.unit);
  const save = h("button", { class: "join-button", type: "submit" }, say("pad.save"));
  const error = h("p", { class: "join-error", role: "alert" });
  const unit = question.unit === undefined ? [] : [h("span", { class: "join-unit", id: `${FIELD_ID}-unit` }, question.unit)];
  const box = h("span", { class: "join-input-box" }, input, ...unit);
  const form = h("form", { class: "join-field", novalidate: "" }, h("label", { class: "join-label", for: FIELD_ID }, say("pad.label")), h("div", { class: "join-entry" }, box, save), error);
  const showError = (text: string): void => {
    error.textContent = text;
    input.setAttribute("aria-invalid", String(text !== ""));
  };
  return { form, input, save, showError };
}

/**
 * Creates a written pad: an open answer or a number.
 * @param context - the question, its words, the page's words, the draft and the `give` action
 */
export function typedPad(context: PadContext): Pad {
  const { question, say, give, draft } = context;
  const type = question.type === "number" ? "number" : "open";
  const { form, input, save, showError } = answerForm(context, type);
  const status = statusLine({ say, question, change: "pad.changeOne", isUntilRound: context.isUntilRound });
  let view: PadView | null = null;
  // The typed words save themselves: only words not sent yet, only an answer the room takes; quietly otherwise (the
  // save line still says "not saved", and „Запиши“ says why).
  const sendTyped = (): boolean => {
    if (draft.typed?.q !== question.id || view?.isOpen !== true) return false;
    const read = answerOfText(type, input.value);
    return "given" in read && give(read.given) === null;
  };
  const auto = autosaver(input, sendTyped);
  input.addEventListener("input", () => {
    showError("");
    // Words that match the answer shown are no change: the draft goes, and with it "not saved".
    draft.typed = input.value.trim() === fieldText(view?.given ?? null).trim() ? null : { q: question.id, values: [input.value] };
    auto.schedule(draft.typed !== null);
    context.refresh();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    auto.stop();
    // Saved a moment ago by itself (leaving the field for „Запиши“ did it): nothing new to send.
    if (view?.isOpen !== true) return;
    if (draft.typed?.q !== question.id && isShown(view, input.value)) {
      input.blur();
      return;
    }
    const read = answerOfText(type, input.value);
    if ("error" in read) {
      showError(say(read.error));
      return;
    }
    const isGiven = give(read.given) === null;
    showError(isGiven ? "" : say("pad.tooLong"));
    if (isGiven) input.blur();
  });
  return {
    body: [context.words, form, status.element],
    actions: [],
    update: (next) => {
      // The clock reached 0 with words typed and not sent: they are still sent — only the room knows whether they came in
      // time (else it says "late", P5b). After this draw, not inside it.
      if (view?.isOpen === true && !next.isOpen && draft.typed?.q === question.id) {
        const read = answerOfText(type, input.value);
        if ("given" in read) queueMicrotask(() => { give(read.given); });
      }
      view = next;
      const typed = draft.typed?.q === question.id ? draft.typed.values[0] : undefined;
      const shown = typed ?? fieldText(next.given);
      // The field being typed in holds the newest words: writing them back would move the caret.
      if (input.value !== shown && document.activeElement !== input) input.value = shown;
      input.readOnly = !next.isOpen;
      save.setAttribute("aria-disabled", String(!next.isOpen));
      // Green once the room holds an answer, until the words change.
      save.toggleAttribute("data-saved", next.status.kind === "saved" && next.status.given !== null);
      status.show(next.status);
    },
    flush: sendTyped,
    dispose: auto.dispose,
  };
}
