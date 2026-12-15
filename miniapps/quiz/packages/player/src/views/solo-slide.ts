// Answering on the slide in a game played alone (SOLO-SPEC S2, S12), for the question view (views/question.ts). In
// the window with the controls the painted options become buttons and the empty answer line (the Safe's "?") a field;
// any other window (the audience's, the host's previews) only shows what was given. A game of two or more teams, the
// shootout and the creator's slides never come here, so theirs is the slide render/ draws.
import { ANSWER_TEXT_MAX, type Given, type Question, isChoiceAnswer } from "@simeonts/quizzard-quiz-core/play";
import { type SoloQuiz, answerOf, isSoloQuestion, soloQuiz } from "../game/solo.ts";
import { takesAnswer } from "../game/solo-screen.ts";
import { type GameState, isSolo } from "../game/state.ts";
import { h, releaseAfterPointer } from "../render/h.ts";
import { icon } from "../render/icons.ts";
import type { ViewContext } from "./context.ts";
import { listLine } from "./parts.ts";
import { givenText } from "./solo-score.ts";

/** Brings the slide's answer up to date with the game: what is given, and whether it can still change. */
type Show = (state: GameState) => void;

/** What the controls are built from. */
interface Parts {
  readonly question: Question;
  readonly area: HTMLElement;
  readonly context: ViewContext;
  readonly quiz: SoloQuiz;
  readonly give: (given: Given | null) => void;
}

/** What an option stands for: a choice's option id, or `true` / `false` (the slide's order). */
type OptionValue = string | boolean;

function isPicked(given: Given | undefined, value: OptionValue): boolean {
  if (given?.type === "choice") return typeof value === "string" && given.picked.includes(value);
  return given?.type === "trueFalse" && given.value === value;
}

/** The answer after a tap: with one right option the tapped one alone (tapped again: none); with several, it is switched. */
function tapped(question: Question, given: Given | undefined, value: OptionValue): Given | null {
  if (typeof value === "boolean") return isPicked(given, value) ? null : { type: "trueFalse", value };
  const picked = given?.type === "choice" ? given.picked : [];
  const isSeveral = isChoiceAnswer(question.answer) && question.answer.correct.length > 1;
  let next: readonly string[] = [value];
  if (picked.includes(value)) next = picked.filter((id) => id !== value);
  else if (isSeveral) next = [...picked, value];
  return next.length === 0 ? null : { type: "choice", picked: next };
}

/** What each painted option of a `choice` or `trueFalse` slide stands for, in the slide's order. */
function optionValues(question: Question): readonly OptionValue[] {
  return isChoiceAnswer(question.answer) ? question.answer.options.map((option) => option.id) : [true, false];
}

/**
 * `choice` and `trueFalse`: each painted option gets `data-picked`; with the controls its content moves into a button.
 * Locked, a button is `aria-disabled` and its press does nothing: a `disabled` one would drop the focus to the page.
 */
function options({ question, area, context, quiz, give }: Parts): Show {
  const values = optionValues(question);
  let given: Given | undefined;
  let isOpen = false;
  const items = [...area.querySelectorAll<HTMLElement>(".quiz-slide-option")].map((item, index) => {
    const value = values[index] ?? "";
    if (!context.canEdit) return { item, value, button: null };
    // A space between the letter and the text names it "A Mars", not "AMars"; a flex box draws no space of its own.
    const parts = [...item.childNodes].flatMap((node, place) => (place === 0 ? [node] : [" ", node]));
    const button = h("button", { class: "qp-solo-option", "data-solo-option": String(value), type: "button" }, ...parts);
    // A tap hands the focus back to the page, so Space is "next" again; pressed from the keyboard it keeps the focus
    // (ui/commands.ts leaves Space and Enter on a button to the button).
    releaseAfterPointer(button);
    button.addEventListener("click", () => { if (isOpen) give(tapped(question, given, value)); });
    item.append(button);
    return { item, value, button };
  });
  return (state) => {
    given = answerOf(state, question.id);
    isOpen = takesAnswer(state, question.id, quiz);
    for (const { item, value, button } of items) {
      const isOn = isPicked(given, value);
      item.toggleAttribute("data-picked", isOn);
      if (!button) continue;
      button.setAttribute("aria-pressed", String(isOn));
      button.setAttribute("aria-disabled", String(!isOpen));
    }
  };
}

/** A given answer as its field shows it. */
function textOf(given: Given | undefined): string {
  switch (given?.type) {
    case "open":
    case "number":
      return given.text;
    case "digit":
      return String(given.digit);
    case "choice":
    case "trueFalse":
    case "list":
    case undefined:
      return "";
  }
}

/** The last digit in a text, or "". */
function lastDigit(text: string): string {
  return text.replace(/\D/g, "").slice(-1);
}

/** The input of a typed answer: as long as an answer may be; the Safe's takes the digit last typed, wherever the caret was. */
function typedInput({ question, context, give }: Parts, kept: () => Given | undefined): HTMLInputElement {
  const { t } = context.env;
  const type = question.answer.type;
  const keys = type === "digit" ? { inputmode: "numeric", placeholder: "?" } : { inputmode: type === "number" ? "decimal" : "text", maxlength: String(ANSWER_TEXT_MAX), placeholder: t("solo.yourAnswer") };
  const input = h("input", { class: "qp-solo-field", "data-solo-field": type, "data-focus": `solo-${question.id}`, type: "text", "aria-label": t("solo.yourAnswer"), autocomplete: "off", enterkeyhint: "done", ...keys });
  input.addEventListener("input", (event) => {
    if (type !== "digit") {
      give(type === "number" ? { type, text: input.value } : { type: "open", text: input.value });
      return;
    }
    const typed = event instanceof InputEvent ? lastDigit(event.data ?? "") : "";
    // A letter typed leaves the digit kept; a deletion clears it.
    const digit = typed || lastDigit(input.value) || (input.value === "" ? "" : textOf(kept()));
    input.value = digit;
    give(digit === "" ? null : { type, digit: Number(digit) });
  });
  // Enter ends the answer: the field lets the focus go, so the next Space is "next".
  input.addEventListener("keydown", (event) => { if (event.key === "Enter") input.blur(); });
  return input;
}

/**
 * `open`, `number` and `digit`: a field in place of the empty line (of the Safe's "?"); without the controls, the text
 * given. Locked, the field is read only — it keeps the focus and its text.
 */
function field(parts: Parts): Show | null {
  const { question, area, context, quiz } = parts;
  const isDigit = question.answer.type === "digit";
  const spot = area.querySelector(isDigit ? ".quiz-digit-value" : ".quiz-slide-line");
  if (!spot) return null;
  let given: Given | undefined;
  if (!context.canEdit) {
    const shown = isDigit ? spot : h("span", { class: "qp-solo-field", "data-solo-field": question.answer.type });
    spot.replaceWith(shown);
    return (state) => { shown.textContent = textOf(answerOf(state, question.id)) || (isDigit ? "?" : ""); };
  }
  const input = typedInput(parts, () => given);
  spot.replaceWith(input);
  return (state) => {
    given = answerOf(state, question.id);
    input.readOnly = !takesAnswer(state, question.id, quiz);
    // The field typed in holds the newest text: writing it back would move the caret.
    if (document.activeElement !== input) input.value = textOf(given);
  };
}

/**
 * Makes a question's slide answerable in a solo game: options become buttons (`aria-pressed`), the empty answer a
 * field; each change is given at once (`soloAnswer`). Locked (`takesAnswer`: the time is up, or the answer is final
 * since its screen was left — Back to it shows the answer given, locked), they keep what was given and take nothing.
 * @param context - the question screen
 * @param slide - its slide (views/question.ts `slideOf`)
 * @returns what brings the answer up to date with each game (the view's `sync`); `null` outside a solo game, for a
 * question of a round not scored from marks and on the shootout's screens — the slide is then left as drawn
 */
export function soloSlide(context: ViewContext, slide: HTMLElement | null): Show | null {
  const { state, question, env } = context;
  const area = slide?.querySelector<HTMLElement>(".quiz-slide-answer");
  if (!area || !question || !isSolo(state) || context.screen.shootout === true) return null;
  const quiz = soloQuiz(env.file.quiz, env.lang);
  if (!isSoloQuestion(state, question.id, quiz)) return null;
  const give = (given: Given | null): void => { env.dispatch({ type: "soloAnswer", questionId: question.id, given }); };
  const parts: Parts = { question, area, context, quiz, give };
  const type = question.answer.type;
  const show = type === "choice" || type === "trueFalse" ? options(parts) : field(parts);
  if (!show) return null;
  // E-14: a dimmed pick or a field that takes nothing says why — where the answer is given.
  const locked = context.canEdit ? h("p", { class: "qp-solo-given", "data-solo-locked": "" }, env.t("solo.locked")) : null;
  if (locked) area.append(locked);
  const sync: Show = (next) => {
    show(next);
    if (locked) locked.hidden = takesAnswer(next, question.id, quiz);
  };
  sync(state);
  return sync;
}

/**
 * Shows the person's own answer on an answer slide of a solo game (S8): a picked option keeps its pick (with a cross
 * when it is not a right one; the slide marks the right ones), a typed answer is a line under the right one — a Golden
 * pyramid's answers too, in one line (§8 P6); "No answer" when nothing was given. Not interactive; a game of two or
 * more teams and the shootout keep the slide as drawn.
 * @param context - an answer screen
 * @param slide - its slide
 */
export function soloReveal({ env, state, question, screen }: ViewContext, slide: HTMLElement | null): void {
  const area = slide?.querySelector(".quiz-slide-answer");
  if (!area || !question || !isSolo(state) || screen.shootout === true || !isSoloQuestion(state, question.id, soloQuiz(env.file.quiz, env.lang))) return;
  const given = answerOf(state, question.id);
  const isOptions = question.answer.type === "choice" || question.answer.type === "trueFalse";
  if (given === undefined || !isOptions) {
    // A Golden pyramid's answers in one line (§8 P6): "Your answers: Rome · Paris".
    const words = given?.type === "list" ? env.t("solo.yourAnswersAre", { text: listLine(given.items) }) : env.t("solo.yourAnswerIs", { text: givenText(env, question, given) });
    area.append(h("p", { class: "qp-solo-given", "data-solo-given": "" }, given ? words : env.t("solo.noAnswer")));
    return;
  }
  const values = optionValues(question);
  area.querySelectorAll(".quiz-slide-option").forEach((item, index) => {
    if (!isPicked(given, values[index] ?? "")) return;
    item.setAttribute("data-picked", "");
    item.append(h("span", { class: "qp-visually-hidden" }, ` (${env.t("solo.yourPick")})`));
    if (!item.hasAttribute("data-correct")) item.append(icon("x", 16));
  });
}

/**
 * Shows the code the person gave on a Safe's code slide (its answers shown together; S8, as {@link soloReveal} shows
 * one digit): "Your answer: 1 2 9 4 5" under the right code, "?" for a digit not given, "No answer" for none at all.
 * @param context - the code screen (its question is the Safe's last)
 * @param slide - its slide
 */
export function soloCode({ env, state, round, screen }: ViewContext, slide: HTMLElement | null): void {
  const area = slide?.querySelector(".quiz-slide-answer");
  const last = round?.questions.at(-1);
  if (!area || !round || !last || !isSolo(state) || screen.shootout === true || !isSoloQuestion(state, last.id, soloQuiz(env.file.quiz, env.lang))) return;
  const given = round.questions.map((question) => answerOf(state, question.id));
  const digits = given.map((one) => (one?.type === "digit" ? String(one.digit) : "?")).join(" ");
  area.append(h("p", { class: "qp-solo-given" }, given.every((one) => one === undefined) ? env.t("solo.noAnswer") : env.t("solo.yourAnswerIs", { text: digits })));
}
