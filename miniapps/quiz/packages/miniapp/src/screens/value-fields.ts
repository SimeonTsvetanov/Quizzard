// The two values a round gives its questions and a question may change for itself (SPEC F5, F6):
// time as a stepper, points as a number and a free note. Used by the round's settings and by the
// question editor. A field keeps what is typed while it is typed and shows the kept value on leaving; a value
// outside the limits is brought inside them and a line under the field says so (audit 2026-12-11, A-12).
import { MAX_POINTS, MAX_SECONDS, MIN_SECONDS, POINTS_NOTE_MAX, type Points, clamp, makePoints } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { iconButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { numberText, parseNumber } from "../format.ts";

/** One tap on − or + changes the time by this many seconds. */
const SECONDS_STEP = 5;

/** A time field and the way to set it from outside (back to the round's value). */
export interface SecondsField {
  readonly element: HTMLElement;
  /** The line that says the limits when a typed value was brought inside them: put it under `element`. */
  readonly note: HTMLElement;
  set(seconds: number): void;
}

/** Lines made so far: each gets its own id. */
let noteCount = 0;

/**
 * The line that says a field's limits; empty (and out of sight, still read when it fills) until a value is put right.
 * @param input - the field it is about: it is described by the line
 */
function limitNote(input: HTMLElement): { readonly element: HTMLElement; say(text: string): void } {
  noteCount += 1;
  const id = `quiz-limit-${String(noteCount)}`;
  const element = h("p", { class: "quiz-hint quiz-limit-note", id, role: "status", "data-limit-note": "" });
  input.setAttribute("aria-describedby", id);
  return { element, say: (text) => { element.textContent = text; } };
}

/**
 * The time stepper: − [seconds] +, 5–600.
 * @param app - gives the translator
 * @param label - what the time is of, e.g. "Time per question"
 * @param value - the seconds shown first
 * @param onChange - called with every valid value
 */
export function secondsField(app: App, label: string, value: number, onChange: (seconds: number) => void): SecondsField {
  const { t } = app;
  let current = value;
  // Four digits: "3600" is read whole and brought to 600 with a word, not cut to "360" while it is typed.
  const field = h("input", { type: "text", inputmode: "numeric", class: "quiz-input quiz-number", maxlength: "4", autocomplete: "off", enterkeyhint: "done", "aria-label": t("time.seconds"), "data-seconds": "" });
  const note = limitNote(field);
  const less = iconButton("minus", t("time.less", { n: SECONDS_STEP }), { class: "quiz-step" });
  const more = iconButton("plus", t("time.more", { n: SECONDS_STEP }), { class: "quiz-step" });
  const show = (): void => {
    field.value = String(current);
    less.disabled = current <= MIN_SECONDS;
    more.disabled = current >= MAX_SECONDS;
  };
  const commit = (seconds: number): void => {
    current = clamp(Math.round(seconds), MIN_SECONDS, MAX_SECONDS);
    onChange(current);
  };
  const sayLimits = (): void => { note.say(t("time.limit", { min: MIN_SECONDS, max: MAX_SECONDS, used: current })); };
  field.addEventListener("input", () => {
    const typed = parseNumber(field.value);
    note.say("");
    if (typed !== null && typed >= MIN_SECONDS && typed <= MAX_SECONDS) commit(typed); // "1" on the way to "120" is not kept
    // No digit more can bring it back: it is the most from now on, and the line says so.
    if (typed !== null && typed > MAX_SECONDS) {
      commit(MAX_SECONDS);
      sayLimits();
    }
  });
  field.addEventListener("change", () => {
    // Leaving the field with nothing new must change nothing: a redraw here would take away the
    // card the person is just tapping.
    const parsed = parseNumber(field.value);
    const typed = clamp(Math.round(parsed ?? current), MIN_SECONDS, MAX_SECONDS);
    if (typed !== current) commit(typed);
    if (parsed !== typed && field.value.trim() !== "") sayLimits();
    show();
  });
  const step = (by: number): void => {
    commit(current + by);
    note.say("");
    show();
  };
  less.addEventListener("click", () => { step(-SECONDS_STEP); });
  more.addEventListener("click", () => { step(SECONDS_STEP); });
  show();
  const element = h("div", { class: "quiz-stepper", role: "group", "aria-label": label }, less, field, h("span", { class: "quiz-unit", "aria-hidden": "true" }, t("unit.secondsShort")), more);
  return { element, note: note.element, set: (seconds) => { current = seconds; note.say(""); show(); } };
}

/** One tap on − or + of a {@link minutesField} changes the time by this many seconds. */
const MINUTES_STEP = 30;

/**
 * Seconds as minutes for reading: "5", "1.5" ("1,5" in Bulgarian), "0.5".
 * @param seconds - the time
 * @param lang - the UI language, for the decimal sign
 */
export function minutesNumber(seconds: number, lang: string): string {
  return (seconds / 60).toLocaleString(lang, { maximumFractionDigits: 2 });
}

/**
 * The time stepper of a round that is one long screen: − [minutes] +, in steps of half a minute, 0.5–10 min
 * (Moni 2026-11-26: five-second steps are slow for a five-minute task). The value is shown, not typed.
 * @param app - gives the translator and the language
 * @param label - what the time is of
 * @param value - the seconds shown first
 * @param onChange - called with every new value, in seconds
 */
export function minutesField(app: App, label: string, value: number, onChange: (seconds: number) => void): SecondsField {
  const { t } = app;
  let current = value;
  const shown = h("output", { class: "quiz-input quiz-number", "aria-label": t("time.minutes"), "data-minutes": "" });
  const less = iconButton("minus", t("time.less", { n: MINUTES_STEP }), { class: "quiz-step", "data-minutes-less": "" });
  const more = iconButton("plus", t("time.more", { n: MINUTES_STEP }), { class: "quiz-step", "data-minutes-more": "" });
  const show = (): void => {
    shown.textContent = minutesNumber(current, app.lang);
    less.disabled = current <= MINUTES_STEP;
    more.disabled = current >= MAX_SECONDS;
  };
  const step = (by: number): void => {
    // From a time between two steps (set in seconds earlier) the first tap lands on the next half minute.
    const next = by > 0 ? Math.floor(current / MINUTES_STEP) * MINUTES_STEP + MINUTES_STEP : Math.ceil(current / MINUTES_STEP) * MINUTES_STEP - MINUTES_STEP;
    current = clamp(next, MINUTES_STEP, MAX_SECONDS);
    onChange(current);
    show();
  };
  less.addEventListener("click", () => { step(-1); });
  more.addEventListener("click", () => { step(1); });
  show();
  const element = h("div", { class: "quiz-stepper", role: "group", "aria-label": label }, less, shown, h("span", { class: "quiz-unit", "aria-hidden": "true" }, t("unit.minutesShort")), more);
  // Its buttons stop at the limits, so nothing typed is ever put right: its line stays empty.
  return { element, note: limitNote(shown).element, set: (seconds) => { current = seconds; show(); } };
}

/** The points fields and the way to set them from outside. */
export interface PointsFields {
  /** The number, its unit and the note in one line. */
  readonly element: HTMLElement;
  /** The number alone between − and +, for a place that has the free note apart ({@link PointsFields.noteInput}). */
  stepper(): HTMLElement;
  /** The free note's field. */
  readonly noteInput: HTMLInputElement;
  /** The line that says the limits when a typed number was brought inside them: put it under `element`. */
  readonly note: HTMLElement;
  set(points: Points): void;
}

/**
 * Points as a number and a free note — either or both (AC3).
 * @param app - gives the translator and the language of the number
 * @param label - what the points are of, e.g. "Points per question"
 * @param value - the points shown first
 * @param onChange - called with every change
 */
export function pointsFields(app: App, label: string, value: Points, onChange: (points: Points) => void): PointsFields {
  const { t, lang } = app;
  const number = h("input", { type: "text", inputmode: "decimal", class: "quiz-input quiz-number", maxlength: "5", autocomplete: "off", enterkeyhint: "done", "aria-label": t("points.number"), "data-points": "" });
  const note = h("input", { type: "text", class: "quiz-input", maxlength: String(POINTS_NOTE_MAX), autocomplete: "off", enterkeyhint: "done", "aria-label": t("points.note"), placeholder: t("points.notePlaceholder"), "data-points-note": "" });
  const limits = limitNote(number);
  let current = value.value;
  const show = (points: Points): void => {
    current = points.value;
    number.value = points.value === 0 && (points.note ?? "") !== "" ? "" : numberText(points.value, lang);
    note.value = points.note ?? "";
    showSteps();
  };
  const report = (): void => { onChange(makePoints(current, note.value)); };
  const less = iconButton("minus", t("points.less"), { class: "quiz-step", "data-points-less": "" });
  const more = iconButton("plus", t("points.more"), { class: "quiz-step", "data-points-more": "" });
  const showSteps = (): void => {
    less.disabled = current <= 0;
    more.disabled = current >= MAX_POINTS;
  };
  const step = (by: number): void => {
    current = clamp(current + by, 0, MAX_POINTS);
    limits.say("");
    number.value = numberText(current, lang);
    showSteps();
    report();
  };
  less.addEventListener("click", () => { step(-1); });
  more.addEventListener("click", () => { step(1); });
  const sayLimits = (): void => { limits.say(t("points.limit", { max: MAX_POINTS, used: numberText(current, lang) })); };
  number.addEventListener("input", () => {
    const typed = number.value.trim() === "" ? 0 : parseNumber(number.value);
    limits.say("");
    if (typed === null) return; // a half-typed "1," keeps the last good value
    current = clamp(typed, 0, MAX_POINTS);
    if (current !== typed) sayLimits();
    showSteps();
    report();
  });
  number.addEventListener("change", () => {
    // "-1" or "1,2,3" is no number: the last good one stays, and the line says what a number may be.
    if (number.value.trim() !== "" && parseNumber(number.value) === null) sayLimits();
    show(makePoints(current, note.value));
  });
  note.addEventListener("input", report);
  show(value);
  const element = h("div", { class: "quiz-points", role: "group", "aria-label": label }, number, h("span", { class: "quiz-unit", "aria-hidden": "true" }, t("unit.pointsShort")), note);
  return {
    element, noteInput: note, note: limits.element,
    stepper: () => h("div", { class: "quiz-stepper", role: "group", "aria-label": label }, less, number, h("span", { class: "quiz-unit", "aria-hidden": "true" }, t("unit.pointsShort")), more),
    set: (points) => { limits.say(""); show(points); },
  };
}
