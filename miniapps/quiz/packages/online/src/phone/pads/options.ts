// The tapped pads (SPEC O3; mock-ups P4a, P4b, P4e, P4a-several): the options of a choice with their letters, true /
// false as two big halves, the Safe's ten digits. A tap gives the answer at once; the same option tapped again clears it,
// as the player's slide does (views/solo-slide.ts `tapped`) — and with several right options (`several`) a tap switches
// that option alone, as check boxes do, and none picked is no answer. The pressed option is the model's answer — the
// newest on its way, else the one the room holds — never the button's own memory. Closed, a button is `aria-disabled` (a
// `disabled` one would drop the focus) and its tap does nothing. A double tap on one option counts once: its second tap
// would take back the answer the first gave.
import type { Given, PhoneQuestion } from "@simeonts/quizzard-quiz-online-core";
import { h, icon } from "../dom.ts";
import type { PadView } from "../states.ts";
import { type Pad, type PadContext, QUESTION_WORDS_ID } from "./pad.ts";
import { type ChangeWords, statusLine } from "./status.ts";

/** One option of a tapped pad: whether the answer shown holds it, the answer a tap gives, and how it is drawn. */
interface Option {
  readonly isIn: (given: Given | null) => boolean;
  readonly tapped: (given: Given | null) => Given | null;
  readonly parts: readonly (Node | string)[];
}

/** The letters of a choice's options, as the stage paints them. */
const LETTERS = "ABCDEFGH";
/** The id of the hint "there may be more than one right answer", which describes the group of check boxes. */
const SEVERAL_HINT_ID = "join-several";
/** The Safe's keys in the mock-up's order: 1–9, then 0. */
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0] as const;
/** A second tap on the same option within this many ms is a double tap, ignored (a phone's double-tap time is ~300 ms). */
export const DOUBLE_TAP_MS = 400;

/** Whether two answers are the same one. */
function isSame(one: Given | null, other: Given | null): boolean {
  return JSON.stringify(one) === JSON.stringify(other);
}

/** An option that is the whole answer: tapped, it replaces the answer; tapped again, it clears it. */
function oneOf(given: Given, parts: readonly (Node | string)[]): Option {
  return { isIn: (shown) => isSame(shown, given), tapped: (shown) => (isSame(shown, given) ? null : given), parts };
}

/** The options picked in an answer. */
function pickedOf(given: Given | null): readonly string[] {
  return given?.type === "choice" ? given.picked : [];
}

/** A choice's option among several right ones: tapped, it is switched; with none left the answer is cleared. */
function switchOf(id: string, parts: readonly (Node | string)[]): Option {
  return {
    isIn: (shown) => pickedOf(shown).includes(id),
    tapped: (shown) => {
      const picked = pickedOf(shown);
      const next = picked.includes(id) ? picked.filter((each) => each !== id) : [...picked, id];
      return next.length === 0 ? null : { type: "choice", picked: next };
    },
    parts,
  };
}

/** A choice's options with their letters: each the whole answer, or switched when several are right. */
function choiceOptions(question: PhoneQuestion): readonly Option[] {
  return (question.options ?? []).map((option, index) => {
    const parts = [h("span", { class: "join-option-letter" }, LETTERS[index] ?? ""), " ", h("span", { class: "join-option-text" }, option.text)];
    return question.several === true ? switchOf(option.id, parts) : oneOf({ type: "choice", picked: [option.id] }, parts);
  });
}

/** The options of a question's kind, the class of their group and how "change it" is said. */
function optionsOf(question: PhoneQuestion, context: PadContext): { readonly options: readonly Option[]; readonly variant: string; readonly change: ChangeWords } {
  const { say } = context;
  switch (question.type) {
    case "trueFalse":
      return {
        options: [true, false].map((value) => oneOf({ type: "trueFalse", value }, [say(value ? "pad.true" : "pad.false")])),
        variant: "join-options join-options--two", change: "pad.changeOne",
      };
    case "digit":
      return { options: DIGITS.map((digit) => oneOf({ type: "digit", digit }, [String(digit)])), variant: "join-options join-options--digits", change: "pad.changeDigit" };
    case "choice":
    case "open":
    case "number":
    case "list":
      return { options: choiceOptions(question), variant: "join-options", change: "pad.changeOne" };
  }
}

/** The line under the question: the Safe's one digit, or that a choice may have more than one right answer. */
function hintOf(question: PhoneQuestion, say: PadContext["say"]): readonly HTMLElement[] {
  if (question.type === "digit") return [h("p", { class: "join-text" }, say("pad.digitHint"))];
  if (question.type === "choice" && question.several === true) return [h("p", { class: "join-text", id: SEVERAL_HINT_ID }, say("pad.severalHint"))];
  return [];
}

/**
 * Creates a tapped pad: choice, true / false, or a digit of the Safe.
 * @param context - the question, its words, the page's words and the `give` action
 */
export function optionsPad(context: PadContext): Pad {
  const { question, say, give } = context;
  const { options, variant, change } = optionsOf(question, context);
  const status = statusLine({ say, question, change });
  // Several right options: each option is a check box of its own (its state `aria-checked`), else a toggle button.
  const isSeveral = question.type === "choice" && question.several === true;
  const state = isSeveral ? "aria-checked" : "aria-pressed";
  let view: PadView | null = null;
  let lastTap: { readonly button: HTMLButtonElement; readonly at: number } | null = null;
  const buttons = options.map((option) => {
    const parts = question.type === "digit" ? option.parts : [...option.parts, icon("check", 22)];
    const button = h("button", { class: "join-option", type: "button", ...(isSeveral ? { role: "checkbox" } : {}), [state]: "false" }, ...parts);
    button.addEventListener("click", (event) => {
      if (view?.isOpen !== true) return;
      const isDoubleTap = lastTap?.button === button && event.timeStamp - lastTap.at < DOUBLE_TAP_MS;
      lastTap = { button, at: event.timeStamp };
      if (!isDoubleTap) give(option.tapped(view.given));
    });
    return { button, option };
  });
  context.words.id = QUESTION_WORDS_ID;
  const hint = hintOf(question, say);
  const described = isSeveral ? { "aria-describedby": SEVERAL_HINT_ID } : {};
  const group = h("div", { class: variant, role: "group", "aria-labelledby": QUESTION_WORDS_ID, ...described }, ...buttons.map(({ button }) => button));
  return {
    body: [context.words, ...hint, group, status.element],
    actions: [],
    update: (next) => {
      view = next;
      for (const { button, option } of buttons) {
        button.setAttribute(state, String(option.isIn(next.given)));
        button.setAttribute("aria-disabled", String(!next.isOpen));
      }
      status.show(next.status);
    },
  };
}
