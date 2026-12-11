// Answer type `number` in the editor (TIEBREAK-PLAN §2): the right number, read in the UI language
// with a "Read as …" line beside it, and an optional unit. The slide part is the player's.
import { NUMBER_DECIMALS, NUMBER_UNIT_MAX, type NumberAnswer, isNumberAnswer, normalizeNumber, parseNumber, setNumberUnit, setNumberValue } from "@simeonts/quizzard-quiz-core";
import { numberAnswerSlide } from "@simeonts/quizzard-quiz-player/render";
import type { Lang } from "../contract.ts";
import { textField } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { type AnswerEditorContext, type AnswerUi, answerUi } from "../ui-registry.ts";

/** Longest text the number field takes: 1e12 with three decimals, a sign and its group marks fit. */
const NUMBER_FIELD_MAX = 32;

/** The number as the field shows it: the language's decimal mark, no group marks, so it reads back as typed. */
function fieldText(value: number | undefined, lang: Lang): string {
  return value === undefined ? "" : new Intl.NumberFormat(lang, { maximumFractionDigits: NUMBER_DECIMALS, useGrouping: false }).format(value);
}

/** On leaving the field: says when the text is not a number, and shows a number rounded to the kept decimals as stored. */
function checkOnLeave(field: HTMLInputElement, problem: HTMLElement, lang: Lang, answer: NumberAnswer): void {
  const typed = parseNumber(field.value, lang);
  const isWrong = field.value.trim() !== "" && typed === null;
  problem.hidden = !isWrong;
  if (isWrong) field.setAttribute("aria-invalid", "true");
  else field.removeAttribute("aria-invalid");
  if (typed !== null && normalizeNumber(typed) !== typed) field.value = fieldText(answer.value, lang);
}

function numberEditor(context: AnswerEditorContext): HTMLElement {
  const { t, lang } = context;
  let answer: NumberAnswer = isNumberAnswer(context.answer) ? context.answer : { type: "number" };
  const readAs = h("p", { class: "quiz-hint", "data-number-read": "" });
  const problem = h("p", { class: "quiz-field-error", role: "alert", "data-number-error": "" }, t("answer.numberInvalid"));
  problem.hidden = true;
  const showRead = (): void => {
    readAs.hidden = answer.value === undefined;
    readAs.textContent = answer.value === undefined ? "" : t("answer.readAs", { value: new Intl.NumberFormat(lang, { maximumFractionDigits: NUMBER_DECIMALS, useGrouping: "min2" }).format(answer.value) });
  };
  const save = (next: NumberAnswer): void => {
    answer = next;
    showRead();
    context.change(answer);
  };
  const box = textField({
    label: t("answer.numberLabel"),
    value: fieldText(answer.value, lang),
    max: NUMBER_FIELD_MAX,
    hint: t("answer.numberHint"),
    props: { inputmode: "decimal", "data-number-answer": "" },
    // While typing, a text that is not a number yet ("1,") leaves the answer unfinished; the error waits for the blur.
    onInput: (text) => { save(setNumberValue(answer, parseNumber(text, lang))); },
  });
  const field = box.querySelector("input");
  if (field) {
    field.addEventListener("blur", () => { checkOnLeave(field, problem, lang, answer); });
  }
  box.append(readAs, problem);
  showRead();
  const unit = textField({ label: t("answer.unit"), value: answer.unit ?? "", max: NUMBER_UNIT_MAX, props: { "data-number-unit": "" }, onInput: (text) => { save(setNumberUnit(answer, text)); } });
  return h("div", { class: "quiz-group quiz-group--fields", "data-number": "" }, box, unit);
}

/** Answer type `number`: one right number and its unit — a tiebreak's "closest wins" answer. */
export const numberAnswerUi: AnswerUi = answerUi(numberAnswerSlide, { label: "answer.number", icon: "number" }, numberEditor);
