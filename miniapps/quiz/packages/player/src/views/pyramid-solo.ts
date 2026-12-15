// The Golden pyramid played alone (SOLO-SPEC §8 P1, P3, P7): under each question a field in place of "Write N answers"
// — a button that looks like a text field and opens the entry window (views/pyramid-entry.ts). Empty it shows those
// words, filled the answers typed ("Rome · Paris"), final it says so and takes no tap. Only the window with the
// controls opens anything; the audience's window and the host's previews show the same field as text. A game of two
// or more teams, and a pyramid kept by hand (an older save, §8 P8), never come here: their screen is drawn as before.
import { type Given, type Question, type Round, answersAsked } from "@simeonts/quizzard-quiz-core/play";
import { type SoloQuiz, answerOf, isScoredFromMarks, soloQuiz, takesAnswer } from "../game/solo.ts";
import { type GameState, isSolo } from "../game/state.ts";
import { h } from "../render/h.ts";
import type { DrawnView, ViewContext } from "./context.ts";
import { openEntry } from "./pyramid-entry.ts";

/** The fields of the pyramid's questions, in the round's order, and what brings them up to date with the game. */
export interface PyramidFields {
  readonly fields: readonly HTMLElement[];
  readonly sync: (state: GameState) => void;
}

/** The answers typed for a question, blank ones skipped, as the field shows them: "Rome · Paris". */
export function typedList(given: Given | undefined): string {
  return given?.type === "list" ? given.items.filter((item) => item.trim() !== "").join(" · ") : "";
}

/** One field and its sync; a button only where the controls are and a dialog can open. */
function field(context: ViewContext, quiz: SoloQuiz, question: Question, index: number): { element: HTMLElement; sync: (state: GameState) => void } {
  const { env, canEdit, round } = context;
  const asks = round ? answersAsked(round, index, quiz.rules.rounds) : 0;
  const text = h("span", { class: "qp-pyramid-field-text" });
  // E-14: a field that takes nothing more says why, where the answers are given.
  const final = h("span", { class: "qp-pyramid-final" }, env.t("solo.locked"));
  const parts = [h("span", { class: "qp-visually-hidden" }, `${env.t("question.name", { n: index + 1 })}: `), text, final];
  const marks = { class: "qp-pyramid-field", "data-pyramid-field": String(index + 1) };
  const isButton = canEdit && env.openDialog !== undefined;
  const element = isButton ? h("button", { ...marks, type: "button", "aria-haspopup": "dialog", "data-focus": `pyramid-${question.id}` }, ...parts) : h("span", marks, ...parts);
  let shown: GameState = context.state;
  if (element instanceof HTMLButtonElement) {
    element.addEventListener("click", () => { openEntry({ env, state: shown, quiz, question, index, asks, opener: element }); });
  }
  const sync = (state: GameState): void => {
    shown = state;
    const isOpen = takesAnswer(state, question.id, quiz);
    const typed = typedList(answerOf(state, question.id));
    const empty = isOpen ? env.t("special.write", { count: asks }) : env.t("solo.noAnswer");
    const words = typed === "" ? empty : typed;
    if (text.textContent !== words) text.textContent = words;
    element.toggleAttribute("data-empty", typed === "");
    final.hidden = isOpen || !canEdit;
    // `aria-disabled`, not `disabled`: a field that had the focus when the time ran out keeps it.
    if (isButton) element.setAttribute("aria-disabled", String(!isOpen));
  };
  sync(context.state);
  return { element, sync };
}

/**
 * The fields of a Golden pyramid's questions in a game played alone and scored from its marks.
 * @param context - the pyramid's screen
 * @returns `null` with two or more teams, without the round, and for a round kept by hand
 */
export function pyramidFields(context: ViewContext): PyramidFields | null {
  const { env, state, round } = context;
  if (!round || !isSolo(state)) return null;
  const quiz = soloQuiz(env.file.quiz, env.lang);
  if (!isScoredFromMarks(state, round.id, quiz)) return null;
  const parts = round.questions.map((question, index) => field(context, quiz, question, index));
  return { fields: parts.map((part) => part.element), sync: (next) => { for (const part of parts) part.sync(next); } };
}

/**
 * The pyramid's questions with their fields in the host's panel while the audience's window is open (S12, P7): the
 * answers are typed here, and the room's window shows them.
 * @param context - the pyramid's screen, with the controls
 * @param round - its round
 */
export function pyramidPanel(context: ViewContext, round: Round): DrawnView | null {
  const solo = pyramidFields(context);
  if (!solo) return null;
  const lines = round.questions.map((question, index) => h("li", { class: "qp-panel-pyramid-line" },
    h("span", { class: "qp-panel-pyramid-n", "aria-hidden": "true" }, String(index + 1)),
    h("span", { class: "qp-panel-pyramid-words" }, h("span", { class: "qp-panel-pyramid-prompt" }, question.prompt.trim() || context.env.labels.emptyPrompt), solo.fields[index] ?? "")));
  return { element: h("ol", { class: "qp-panel-pyramid" }, ...lines), sync: solo.sync };
}
