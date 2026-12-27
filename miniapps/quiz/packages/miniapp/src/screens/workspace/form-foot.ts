// The foot of a question's form: one button that goes on — "Next question", on a round's last one "+ Add question", and where
// a round takes no more (a special round, the limit) the next round, else a new one. It is the screen's filled button until
// the quiz can be played; from then on Play is. Beside it stands the shortcut, or what the question still lacks.
import { canAddQuestion, canPlay, shapeOf } from "@simeonts/quizzard-quiz-core";
import type { App } from "../../app/state.ts";
import { h } from "../../dom/h.ts";
import { icon } from "../../dom/icons.ts";
import { isTouchOnly } from "../../dom/name-field.ts";
import { missingNote } from "../missing-note.ts";
import { type CardPlace, placeOf } from "../question-moves.ts";
import { newQuestion } from "../round.ts";
import type { Desk } from "./desk.ts";
import { openRoundChooser } from "./outline-foot.ts";
import { selectQuestion, selectRound } from "./selection.ts";

/** Where the form's button leads now. */
interface Step {
  readonly label: string;
  /** A plus before the words, or an arrow after them. */
  readonly isNew: boolean;
  /** Its `data-*` hook. */
  readonly hook: "data-next-question" | "data-add-another" | "data-next-round";
  readonly go: (button: HTMLElement) => void;
}

/** What a selected question puts the focus on: its text, or its title where that would open the on-screen keyboard. */
function intoText(): string | null {
  return isTouchOnly() ? null : '[data-focus="prompt"]';
}

/** What comes after a question. */
function stepAfter(app: App, { quiz, round, index }: CardPlace): Step {
  const { t } = app;
  const next = round.questions[index + 1];
  if (next) return { label: t("desk.next"), isNew: false, hook: "data-next-question", go: () => { selectQuestion(app, next.id, intoText()); } };
  if (canAddQuestion(round) && !shapeOf(round, app.env.registries)) return { label: t("question.add"), isNew: true, hook: "data-add-another", go: () => { newQuestion(app, round.id, "replace"); } };
  const later = quiz.rounds[quiz.rounds.indexOf(round) + 1];
  if (!later) return { label: t("round.add"), isNew: true, hook: "data-next-round", go: (button) => { openRoundChooser(app, button); } };
  const first = later.questions[0];
  return { label: t("desk.nextRound"), isNew: false, hook: "data-next-round", go: () => { if (first) selectQuestion(app, first.id, intoText()); else selectRound(app, later.id); } };
}

/** The foot and how it follows an edit. */
export interface FormFoot {
  readonly element: HTMLElement;
  readonly update: () => void;
  /** Does what the button does (Ctrl/Cmd+Enter). */
  readonly go: () => void;
}

/**
 * Draws the foot of a question's form.
 * @param desk - what the workspace's parts share
 * @param questionId - the selected question
 */
export function formFoot({ app }: Desk, questionId: string): FormFoot {
  const { t } = app;
  const button = h("button", { type: "button", class: "button quiz-button quiz-desk-next" });
  const keys = h("span", { class: "quiz-desk-keys", "aria-hidden": "true" }, t(/Mac|iPhone|iPad/.test(navigator.userAgent) ? "desk.keysMac" : "desk.keys"));
  const missing = missingNote(app, questionId);
  let step: Step | null = null;
  let shown = "";
  const go = (): void => { step?.go(button); };
  button.addEventListener("click", go);
  const update = (): void => {
    const place = placeOf(app, questionId);
    if (!place) return;
    step = stepAfter(app, place);
    if (shown !== step.hook + step.label) {
      shown = step.hook + step.label;
      for (const hook of ["data-next-question", "data-add-another", "data-next-round"]) button.toggleAttribute(hook, hook === step.hook);
      const words = h("span", {}, step.label);
      button.replaceChildren(...(step.isNew ? [icon("plus"), words] : [words, icon("right")]));
    }
    button.classList.toggle("button--primary", !canPlay(place.quiz, app.env.registries));
    missing.update();
    keys.hidden = missing.element.textContent !== "";
  };
  update();
  return { element: h("div", { class: "quiz-desk-form-foot" }, button, keys, missing.element), update, go };
}
