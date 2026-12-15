// The Golden pyramid's entry window played alone (SOLO-SPEC §8 P2): a question's text and one numbered field per
// answer it asks for, in the player's own dialog (ui/dialog.ts, through `env.openDialog`, which only the window with the
// controls has: P7). Every keystroke gives the whole list at once (S2), so a close of any kind loses nothing; the
// dialog follows the game and closes by itself once the question takes no answer (time up, the screen left).
import { ANSWER_TEXT_MAX, type Question } from "@simeonts/quizzard-quiz-core/play";
import { type SoloQuiz, answerOf } from "../game/solo.ts";
import { takesAnswer } from "../game/solo-screen.ts";
import type { GameState } from "../game/state.ts";
import { h } from "../render/h.ts";
import type { PlayEnv } from "./context.ts";

/** The name of the window among the player's dialogs: one at a time, whatever the question. */
const ENTRY_DIALOG = "pyramid-answers";

/** What {@link openEntry} needs. */
export interface Entry {
  readonly env: PlayEnv;
  readonly state: GameState;
  readonly quiz: SoloQuiz;
  readonly question: Question;
  /** The question's place in the round, from 0. */
  readonly index: number;
  /** How many answers it asks for. */
  readonly asks: number;
  /** The question's field: the focus goes back to it on close. */
  readonly opener: HTMLElement;
}

/** The numbered fields, filled with what was typed before. */
function entryInputs(env: PlayEnv, state: GameState, question: Question, asks: number): readonly HTMLInputElement[] {
  const given = answerOf(state, question.id);
  const kept = given?.type === "list" ? given.items : [];
  return Array.from({ length: asks }, (_, item) => {
    const input = h("input", {
      class: "qp-entry-input",
      type: "text",
      "aria-label": env.t("solo.answerN", { n: item + 1 }),
      autocomplete: "off",
      maxlength: String(ANSWER_TEXT_MAX),
      enterkeyhint: item === asks - 1 ? "done" : "next",
      "data-entry-item": String(item),
    });
    input.value = kept[item] ?? "";
    return input;
  });
}

/** Enter goes to the next field and, from the last, closes the window; a letter still being composed is left alone. */
function chain(inputs: readonly HTMLInputElement[], close: () => void): void {
  inputs.forEach((input, item) => {
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      const next = inputs[item + 1];
      if (next) next.focus();
      else close();
    });
  });
}

/**
 * Opens the window of a question's answers; nothing where the window has no dialogs (the audience's) or the question
 * takes no answer any more. The first empty field gets the focus (the first one when all are filled).
 * @param entry - the question, the game and the field it was opened from
 */
export function openEntry({ env, state, quiz, question, index, asks, opener }: Entry): void {
  const open = env.openDialog;
  if (!open || asks <= 0 || !takesAnswer(state, question.id, quiz)) return;
  const inputs = entryInputs(env, state, question, asks);
  const give = (): void => { env.dispatch({ type: "soloAnswer", questionId: question.id, given: { type: "list", items: inputs.map((input) => input.value) } }); };
  for (const input of inputs) input.addEventListener("input", give);
  let close = (): void => undefined;
  chain(inputs, () => { close(); });
  const done = h("button", { type: "button", class: "qp-entry-done", "data-entry-done": "" }, env.t("solo.done"));
  done.addEventListener("click", () => { close(); });
  const rows = inputs.map((input, item) => h("label", { class: "qp-entry-row" }, h("span", { class: "qp-entry-n", "aria-hidden": "true" }, String(item + 1)), input));
  const prompt = question.prompt.trim();
  open(ENTRY_DIALOG, env.t("question.name", { n: index + 1 }), (closeDialog) => {
    close = closeDialog;
    return {
      content: [h("p", { class: "qp-entry-prompt" }, prompt === "" ? env.labels.emptyPrompt : prompt), h("div", { class: "qp-entry-fields" }, ...rows), done],
      opener,
      // The timer runs under the window: once the question takes nothing more, the window goes and the answers stay.
      sync: (next) => { if (!takesAnswer(next, question.id, quiz)) close(); },
    };
  });
  (inputs.find((input) => input.value.trim() === "") ?? inputs[0])?.focus();
}
