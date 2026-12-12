// The score entry's number field with − and + (C-06 / D-11 of the 2026-12-11 audit): it never changes a typed value
// silently. What it keeps is said next to the field — rounded to a half (a Safe's digits to a whole), or down to the most
// a round can give — and what is not a number of points is refused with what to type instead. An empty field left
// means 0. Enter goes on to the next team's field ("Next" on a phone's keyboard).
import { h } from "../render/h.ts";
import { showFieldNote } from "../ui/field-note.ts";
import { roundButton } from "./parts.ts";

/** What a field says next to itself. */
export interface StepperWords {
  /** "Counted as 2.5": the value kept is not the one typed. */
  readonly counted: (value: number) => string;
  /** "Type a number from 0 to 5": what was typed is not a number of points. */
  readonly bad: string;
  /** Points past what the round's questions give, which the host may still give (a standard round); left out = none. */
  readonly over?: { readonly from: number; readonly text: string };
}

/** Inputs of {@link stepper}. */
export interface StepperOptions {
  /** The field's accessible name. */
  readonly label: string;
  readonly less: string;
  readonly more: string;
  readonly value: number;
  readonly max: number;
  /** Whole numbers only (a Safe's digits); else halves, as the game keeps points. */
  readonly isWhole?: boolean;
  readonly words: StepperWords;
  /** Marks the field so focus returns to it after a redraw. */
  readonly focusKey: string;
  onChange(value: number): void;
}

/** A stepper and how to show another value in it. */
export interface Stepper {
  readonly element: HTMLElement;
  /** Shows a value; a field being typed in is left alone. */
  set(value: number): void;
}

/**
 * Reads what a host typed into a points field: digits with at most one decimal mark, a dot or a comma ("2", "2.5",
 * "2,5", ".5", "2." while typing) — no sign, exponent, hexadecimal, other scripts' digits or spaces inside.
 * @param text - the field's text
 * @returns the number; `null` when it is not one; `undefined` for an empty field
 */
export function readPoints(text: string): number | null | undefined {
  const typed = text.trim();
  if (typed === "") return undefined;
  return /^(?=[.,]?\d)\d*[.,]?\d*$/.test(typed) ? Number(typed.replace(",", ".")) : null;
}

/**
 * Tells whether a field holds a decimal mark alone, the first key of ".5".
 * @param text - the field's text
 */
export function isMarkAlone(text: string): boolean {
  return /^[.,]$/.test(text.trim());
}

/**
 * What a field keeps of a typed number: halves (or whole numbers), from 0 up to the most it takes.
 * @param value - a number read by {@link readPoints}
 * @param max - the most the field takes
 * @param isWhole - whole numbers only
 */
export function keptPoints(value: number, max: number, isWhole = false): number {
  const steps = isWhole ? 1 : 2;
  return Math.min(max, Math.max(0, Math.round(value * steps) / steps));
}

/** The note for a value kept: "Counted as …" when it is not what was typed, the over-the-round line, or none. */
function noteFor(words: StepperWords, typed: number, kept: number): string {
  if (kept !== typed) return words.counted(kept);
  return words.over !== undefined && kept > words.over.from ? words.over.text : "";
}

/** Enter goes to the next team's field of the same list; from the last one it leaves the field (the keyboard closes). */
function onEnter(field: HTMLInputElement): void {
  field.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    const fields = [...(field.closest("ol") ?? document).querySelectorAll<HTMLInputElement>(".qp-stepper-field")];
    const after = fields[fields.indexOf(field) + 1];
    if (after) after.focus();
    else field.blur();
  });
}

/**
 * A number field with − and + (score entry). Typing accepts a dot or a comma.
 * @param options - names, the value, its words and the listener
 */
export function stepper(options: StepperOptions): Stepper {
  const { max, words, isWhole } = options;
  const field = h("input", { type: "text", inputmode: "decimal", enterkeyhint: "next", class: "qp-stepper-field", "aria-label": options.label, autocomplete: "off", "data-focus": options.focusKey });
  let value = options.value;
  field.value = String(value);
  const change = (next: number): void => {
    value = keptPoints(next, max, isWhole);
    options.onChange(value);
  };
  const say = (text: string, isBad = false): void => {
    // `aria-invalid` with no value is read as "false" by some browsers: always "true" or gone.
    if (isBad) field.setAttribute("aria-invalid", "true"); else field.removeAttribute("aria-invalid");
    showFieldNote(field, text);
  };
  field.addEventListener("input", () => {
    // A decimal mark alone is the start of ".5": still typing, neither a value nor a mistake (code review 2026-12-12).
    if (isMarkAlone(field.value)) {
      say("");
      return;
    }
    const typed = readPoints(field.value);
    if (typed === null) say(words.bad, true);
    if (typed === null || typed === undefined) return;
    change(typed);
    say(noteFor(words, typed, value));
  });
  field.addEventListener("focus", () => { field.select(); });
  field.addEventListener("blur", () => {
    if (readPoints(field.value) === undefined) change(0);
    field.value = String(value);
  });
  onEnter(field);
  const less = roundButton("minus", options.less, { "data-focus": `${options.focusKey}:less` });
  const more = roundButton("plus", options.more, { "data-focus": `${options.focusKey}:more` });
  const by = (amount: number): void => {
    change(value + amount);
    field.value = String(value);
    say(noteFor(words, value, value));
  };
  less.addEventListener("click", () => { by(-1); });
  more.addEventListener("click", () => { by(1); });
  return {
    element: h("span", { class: "qp-stepper" }, less, field, more),
    set(next) {
      value = next;
      if (document.activeElement !== field) field.value = String(next);
    },
  };
}
