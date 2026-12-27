// The foot of a round's form: "+ Add question"; for a round with a fixed set the way to its first question, for one of a
// single screen the round after it. For an empty round an assistant is the quiet second way to fill it.
import { canAddQuestion, canPlay, isApart, shapeOf } from "@simeonts/quizzard-quiz-core";
import { h } from "../../dom/h.ts";
import { icon } from "../../dom/icons.ts";
import { aiButton } from "../ai-door.ts";
import { newQuestion } from "../round.ts";
import { liveRound } from "../round-moves.ts";
import type { Desk } from "./desk.ts";
import { selectQuestion, selectRound } from "./selection.ts";

/** The foot and how it follows an edit. */
export interface RoundFoot {
  readonly element: HTMLElement;
  readonly update: () => void;
  /** Does what the button does (Ctrl/Cmd+Enter). */
  readonly go: () => void;
}

/**
 * Draws the foot of a round's form.
 * @param desk - what the workspace's parts share
 * @param roundId - the selected round
 */
export function roundFoot({ app }: Desk, roundId: string): RoundFoot {
  const { t } = app;
  const { registries } = app.env;
  const words = h("span", {});
  const button = h("button", { type: "button", class: "button quiz-button quiz-desk-next" });
  const ask = h("div", { class: "quiz-desk-foot-ai" });
  const buttons = h("div", { class: "quiz-desk-foot-row" }, button, ask);
  let run = (): void => undefined;
  button.addEventListener("click", () => { run(); });
  const set = (label: string, isNew: boolean, hook: string, go: () => void): void => {
    run = go;
    words.textContent = label;
    button.replaceChildren(...(isNew ? [icon("plus"), words] : [words, icon("right")]));
    for (const name of ["data-round-add", "data-next-question", "data-next-round"]) button.toggleAttribute(name, name === hook);
  };
  const update = (): void => {
    const now = liveRound(app, roundId);
    if (!now) return;
    const { round, quiz } = now;
    const canAdd = canAddQuestion(round) && !shapeOf(round, registries);
    const first = registries.rounds.get(round.kind)?.statesTask === true ? undefined : round.questions[0];
    const later = quiz.rounds[now.index + 1];
    buttons.hidden = !canAdd && !first && !later;
    if (canAdd) set(t("question.add"), true, "data-round-add", () => { newQuestion(app, roundId, "replace"); });
    else if (first) set(t("desk.firstQuestion", { count: round.questions.length }), false, "data-next-question", () => { selectQuestion(app, first.id); });
    else if (later) set(t("desk.nextRound"), false, "data-next-round", () => { selectRound(app, later.id); });
    const isEmpty = canAdd && round.questions.length === 0;
    ask.replaceChildren(...(isEmpty && !isApart(round, registries.rounds) ? [aiButton(app, "questions", roundId)] : []));
    // The next step of a quiz that cannot be played yet, and of a round nobody has filled: then Play is not the one.
    button.classList.toggle("button--primary", !canPlay(quiz, registries));
  };
  update();
  return { element: h("div", { class: "quiz-desk-form-foot" }, buttons), update, go: () => { run(); } };
}
