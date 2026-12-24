// The controls the AI forms are made of (form.ts, round-form.ts): a label above its control, a list, a tick with its ⓘ,
// a group of ticks, the kinds of answer, and the fields every form has — what about, for whom, how hard.
import "./texts.ts";
import { MAX_SECONDS, MIN_SECONDS, clamp } from "@simeonts/quizzard-quiz-core";
import type { AnswerChoice, AudienceChoice, DifficultyChoice, QuizWishes } from "@simeonts/quizzard-quiz-core/draft";
import type { App } from "../../app/state.ts";
import { h } from "../../dom/h.ts";
import { parseNumber } from "../../format.ts";
import { icon } from "../../dom/icons.ts";
import { ANSWERS, AUDIENCES, DIFFICULTIES, type KeptWishes } from "../../storage/ai-prefs.ts";
import type { StatusLine } from "./status.ts";

/** A label above its control. */
export function field(label: string, control: HTMLElement, wide = false): HTMLElement {
  return h("label", { class: `quiz-ai-control${wide ? " quiz-ai-control--wide" : ""}` }, h("span", { class: "quiz-ai-label" }, label), control);
}

/** A list to pick one from; `value` is selected (the quiz's language has its own: screens/quiz-language.ts). */
export function select(options: readonly (readonly [string, string])[], value: string, hook: string): HTMLSelectElement {
  const element = h("select", { class: "quiz-input quiz-ai-select", [hook]: "" }, ...options.map(([key, words]) => h("option", { value: key }, words)));
  element.value = value;
  return element;
}

/** A tick with its words; the ⓘ beside it (when there is a text for it) opens a line that says what it is. */
export function tick(app: App, label: string, isOn: boolean, hook: string, about?: { readonly text: string; readonly name: string }): { readonly row: HTMLElement; readonly box: HTMLInputElement } {
  const box = h("input", { type: "checkbox", class: "quiz-ai-box", [hook]: "" });
  box.checked = isOn;
  const row = h("div", { class: "quiz-ai-tick" }, h("label", { class: "quiz-ai-tick-label" }, box, h("span", {}, label)));
  if (about === undefined) return { row, box };
  const id = `quiz-ai-about-${hook}`;
  const text = h("p", { class: "quiz-ai-about", id, hidden: "" }, about.text);
  const info = h("button", { type: "button", class: "quiz-icon-button quiz-ai-info", "aria-expanded": "false", "aria-controls": id, "aria-label": about.name, title: about.name }, icon("info", 20));
  info.addEventListener("click", () => {
    text.hidden = !text.hidden;
    info.setAttribute("aria-expanded", String(!text.hidden));
  });
  row.append(info, text);
  return { row, box };
}

/** A group of ticks under its heading. */
export function group(legend: string, ...rows: HTMLElement[]): HTMLFieldSetElement {
  return h("fieldset", { class: "quiz-ai-group" }, h("legend", { class: "quiz-ai-label" }, legend), ...rows);
}

/** Numbers as list options, with their words. */
export const numbers = (values: readonly number[], words: (n: number) => string = String): readonly (readonly [string, string])[] => values.map((n) => [String(n), words(n)] as const);

/** How a time reads in the list: seconds, or minutes from one minute on. */
export function secondsWords(app: App, n: number): string {
  return n >= 60 ? app.t("ai.minutesValue", { n: (n / 60).toLocaleString(app.lang, { maximumFractionDigits: 1 }) }) : app.t("ai.secondsValue", { n });
}

/** The value of the list's "Custom…" option. */
const CUSTOM = "custom";

/** A time list with "Custom…" and the field it opens; `seconds` gives the time chosen or typed. */
export interface TimeChoice {
  /** The list, and under it the field (shown only for "Custom…"). */
  readonly element: HTMLElement;
  /** The list itself: what a label points at. */
  readonly list: HTMLSelectElement;
  seconds(): number;
}

/** How a {@link timeChoice} reads what is typed: seconds per question, or minutes of a whole round in half minutes. */
export type TimeUnit = "seconds" | "minutes";

/**
 * A time list with "Custom…" at its end, which opens a field for any time in the quiz's limits (Moni 2026-12-18: two
 * minutes was too short a ceiling). A kept time that is not on the list starts on "Custom…" with that time typed. What is
 * typed outside the limits is brought inside them when the field is left, and the field shows the time kept.
 * @param app - gives the translator and the language
 * @param choices - the listed times, in seconds
 * @param value - the time shown first, in seconds
 * @param hook - the list's test hook; the field gets `<hook>-custom`
 * @param unit - seconds (5–600) or minutes (0.5–10, in half minutes)
 */
export function timeChoice(app: App, choices: readonly number[], value: number, hook: string, unit: TimeUnit = "seconds"): TimeChoice {
  const { t } = app;
  const step = unit === "minutes" ? 30 : 1;
  const least = unit === "minutes" ? step : MIN_SECONDS;
  const fit = (seconds: number): number => clamp(Math.round(seconds / step) * step, least, MAX_SECONDS);
  const words = (seconds: number): string => (unit === "minutes" ? (seconds / 60).toLocaleString(app.lang, { maximumFractionDigits: 1 }) : String(seconds));
  const isListed = choices.includes(value);
  const list = select([...numbers(choices, (n) => secondsWords(app, n)), [CUSTOM, t("ai.timeCustom")]], isListed ? String(value) : CUSTOM, hook);
  const limits = unit === "minutes" ? t("ai.timeCustomMinutes", { min: words(least), max: words(MAX_SECONDS) }) : t("ai.timeCustomSeconds", { min: MIN_SECONDS, max: MAX_SECONDS });
  const input = h("input", { type: "text", inputmode: unit === "minutes" ? "decimal" : "numeric", class: "quiz-input quiz-number quiz-ai-time-input", maxlength: "4", autocomplete: "off", enterkeyhint: "done", "aria-label": limits, [`${hook}-custom`]: "" });
  let kept = fit(value);
  input.value = words(kept);
  const typed = h("span", { class: "quiz-ai-time-custom" }, input, h("span", { class: "quiz-unit", "aria-hidden": "true" }, t(unit === "minutes" ? "unit.minutesShort" : "unit.secondsShort")), h("span", { class: "quiz-hint quiz-ai-time-limits", "aria-hidden": "true" }, limits));
  const show = (): void => { typed.hidden = list.value !== CUSTOM; };
  list.addEventListener("change", () => {
    // Opening the field starts it on the time the list showed, so nothing jumps.
    if (list.value === CUSTOM) input.value = words(kept);
    else kept = Number(list.value);
    show();
  });
  input.addEventListener("change", () => {
    const number = parseNumber(input.value);
    if (number !== null) kept = fit(unit === "minutes" ? number * 60 : number);
    input.value = words(kept);
  });
  show();
  return { element: h("span", { class: "quiz-ai-time" }, list, typed), list, seconds: () => (list.value === CUSTOM ? kept : Number(list.value)) };
}

/** The kinds of answer, named as the editor names them: at least one stays ticked, and the form says why when the last is unticked. */
export function answerTicks(app: App, chosen: readonly AnswerChoice[], note: StatusLine): { readonly element: HTMLElement; readonly value: () => AnswerChoice[] } {
  const ticks = ANSWERS.map((answer) => ({ answer, ...tick(app, app.t(`answer.${answer}`), chosen.includes(answer), `data-ai-answer-${answer}`) }));
  for (const one of ticks) {
    one.box.addEventListener("change", () => {
      if (ticks.some((other) => other.box.checked)) return;
      one.box.checked = true;
      note.say(app.t("ai.keepOneAnswer"));
    });
  }
  return { element: h("div", { class: "quiz-ai-ticks-row" }, note.under(group(app.t("ai.answers"), ...ticks.map((one) => one.row)))), value: () => ticks.filter((one) => one.box.checked).map((one) => one.answer) };
}

/** The lists every form has: what about and for whom (the door shows both its own way, first), how hard. */
export function aboutFields(app: App, start: KeptWishes): { readonly topic: HTMLElement; readonly topicInput: HTMLInputElement; readonly audience: HTMLSelectElement; readonly audienceField: HTMLElement; readonly fields: HTMLElement[]; readonly read: () => Pick<QuizWishes, "topic" | "audience" | "difficulty"> } {
  const { t } = app;
  const topicInput = h("input", { type: "text", class: "quiz-input", maxlength: "200", autocomplete: "off", enterkeyhint: "done", placeholder: t("ai.topicPlaceholder"), "data-ai-topic": "" });
  topicInput.value = start.topic;
  const audience = select(AUDIENCES.map((one) => [one, t(`ai.audiences.${one}`)] as const), start.audience, "data-ai-audience");
  const difficulty = select(DIFFICULTIES.map((one) => [one, t(`ai.difficulties.${one}`)] as const), start.difficulty, "data-ai-difficulty");
  return {
    topic: field(t("ai.topic"), topicInput, true),
    topicInput,
    audience,
    audienceField: field(t("ai.audience"), audience),
    fields: [field(t("ai.difficulty"), difficulty)],
    read: () => ({ topic: topicInput.value, audience: audience.value as AudienceChoice, difficulty: difficulty.value as DifficultyChoice }),
  };
}

/** The allowed number nearest to the wanted one. */
export const nearest = (values: readonly number[], wanted: number): number => values.reduce((best, one) => (Math.abs(one - wanted) < Math.abs(best - wanted) ? one : best), values[0] ?? wanted);
