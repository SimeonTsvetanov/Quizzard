// The tapped pads (SPEC O3; mock-ups P4a, P4b, P4e): the options of a choice with their letters, true / false as two
// big halves, the Safe's ten digits. A tap gives the answer at once; the same option tapped again clears it, as the
// player's slide does (views/solo-slide.ts `tapped`). The pressed option is the model's answer — the newest on its way,
// else the one the room holds — never the button's own memory. Closed, a button is `aria-disabled` (a `disabled` one
// would drop the focus) and its tap does nothing.
import type { Given, PhoneQuestion } from "@simeonts/quizzard-quiz-online-core";
import { h, icon } from "../dom.ts";
import type { PadView } from "../states.ts";
import { type Pad, type PadContext, QUESTION_WORDS_ID } from "./pad.ts";
import { type ChangeWords, statusLine } from "./status.ts";

/** One option of a tapped pad: what it gives and how it is drawn. */
interface Option {
  readonly given: Given;
  readonly parts: readonly (Node | string)[];
}

/** The letters of a choice's options, as the stage paints them. */
const LETTERS = "ABCDEFGH";
/** The Safe's keys in the mock-up's order: 1–9, then 0. */
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0] as const;

/** Whether two answers are the same one. */
function isSame(one: Given | null, other: Given | null): boolean {
  return JSON.stringify(one) === JSON.stringify(other);
}

/** The options of a question's kind, the class of their group and how "change it" is said. */
function optionsOf(question: PhoneQuestion, context: PadContext): { readonly options: readonly Option[]; readonly variant: string; readonly change: ChangeWords } {
  const { say } = context;
  switch (question.type) {
    case "trueFalse":
      return {
        options: [true, false].map((value) => ({ given: { type: "trueFalse", value }, parts: [say(value ? "pad.true" : "pad.false")] })),
        variant: "join-options join-options--two", change: "pad.changeOne",
      };
    case "digit":
      return { options: DIGITS.map((digit) => ({ given: { type: "digit", digit }, parts: [String(digit)] })), variant: "join-options join-options--digits", change: "pad.changeDigit" };
    case "choice":
    case "open":
    case "number":
    case "list":
      return {
        options: (question.options ?? []).map((option, index) => ({ given: { type: "choice", picked: [option.id] }, parts: [h("span", { class: "join-option-letter" }, LETTERS[index] ?? ""), " ", h("span", { class: "join-option-text" }, option.text)] })),
        variant: "join-options", change: "pad.changeOne",
      };
  }
}

/**
 * Creates a tapped pad: choice, true / false, or a digit of the Safe.
 * @param context - the question, its words, the page's words and the `give` action
 */
export function optionsPad(context: PadContext): Pad {
  const { question, say, give } = context;
  const { options, variant, change } = optionsOf(question, context);
  const status = statusLine({ say, question, change });
  let view: PadView | null = null;
  const buttons = options.map((option) => {
    const parts = question.type === "digit" ? option.parts : [...option.parts, icon("check", 22)];
    const button = h("button", { class: "join-option", type: "button", "aria-pressed": "false" }, ...parts);
    button.addEventListener("click", () => {
      if (view?.isOpen !== true) return;
      give(isSame(view.given, option.given) ? null : option.given);
    });
    return { button, option };
  });
  context.words.id = QUESTION_WORDS_ID;
  const hint = question.type === "digit" ? [h("p", { class: "join-text" }, say("pad.digitHint"))] : [];
  const group = h("div", { class: variant, role: "group", "aria-labelledby": QUESTION_WORDS_ID }, ...buttons.map(({ button }) => button));
  return {
    body: [context.words, ...hint, group, status.element],
    actions: [],
    update: (next) => {
      view = next;
      for (const { button, option } of buttons) {
        button.setAttribute("aria-pressed", String(isSame(next.given, option.given)));
        button.setAttribute("aria-disabled", String(!next.isOpen));
      }
      status.show(next.status);
    },
  };
}
