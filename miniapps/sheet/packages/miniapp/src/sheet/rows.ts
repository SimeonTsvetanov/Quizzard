// The answer lines of the open round (view.ts puts them in the round's card): one row per question — its number, its
// answer box, the ✓ / ✗ marks, what the line brings and the red "remove" button of "Remove answers". Plain DOM; text
// goes in as text.
import { LIMITS, addLine, formatPoints, shownPoints, type Mark, type Question, type Round } from "../core/game.ts";
import { h } from "../dom/h.ts";
import { icon } from "../dom/icons.ts";
import { usesPad } from "./answer-field.ts";
import type { Sheet } from "./state.ts";

/** Writes points in the screen's language. */
export const points = (sheet: Sheet, value: number): string => formatPoints(value, sheet.lang);

/**
 * Returns a row's answer box.
 * @param row - a line of the round, or nothing
 */
export const answerOf = (row: Element | null | undefined): HTMLTextAreaElement | null | undefined => row?.querySelector<HTMLTextAreaElement>(".sheet-answer");

/** Sets everything of a row that depends on its place in the round. */
export function labelRow(sheet: Sheet, row: HTMLElement, index: number): void {
  const n = index + 1;
  const set = (selector: string, name: string, value: string): void => { row.querySelector(selector)?.setAttribute(name, value); };
  const number = row.querySelector(".sheet-number");
  if (number) number.textContent = String(n);
  set(".sheet-number", "aria-label", sheet.t("moveLine", { n }));
  set(".sheet-answer", "aria-label", sheet.t("answerLabel", { n }));
  set(".sheet-marks", "aria-label", sheet.t("markGroup", { n }));
  set(".sheet-points", "aria-label", sheet.t("pointsLabel", { n }));
  set(".sheet-remove", "aria-label", sheet.t("removeLine", { n }));
}

/** Shows a question's mark on its row. */
export function showMark(row: HTMLElement, mark: Mark): void {
  row.dataset["mark"] = mark;
  row.querySelector('[data-mark-button="right"]')?.setAttribute("aria-pressed", String(mark === "right"));
  row.querySelector('[data-mark-button="wrong"]')?.setAttribute("aria-pressed", String(mark === "wrong"));
}

/**
 * Shows what a line brings at its end: 0 when it is wrong, else what a right answer gives there.
 * A field being typed in is left alone.
 */
export function showWorth(sheet: Sheet, row: HTMLElement, round: Round, question: Question): void {
  const field = row.querySelector<HTMLInputElement>(".sheet-points");
  if (field === null) return;
  row.toggleAttribute("data-own-points", question.points !== null && question.mark !== "wrong");
  if (field !== document.activeElement) field.value = points(sheet, shownPoints(round, question));
}

function markButton(sheet: Sheet, mark: "right" | "wrong"): HTMLButtonElement {
  const name = sheet.t(mark);
  const button = h("button", { type: "button", class: `sheet-mark sheet-mark--${mark}`, "data-mark-button": mark, "aria-pressed": "false", "aria-label": name, title: name });
  button.append(icon(mark === "right" ? "check" : "x"));
  return button;
}

/** The red "remove this line" button; shown only while "Remove answers" is on (sheet.css). */
function removeButton(): HTMLButtonElement {
  const button = h("button", { type: "button", class: "sheet-remove", "data-remove-line": "" });
  button.append(icon("minus"));
  return button;
}

/** Builds the row of one question. */
export function rowElement(sheet: Sheet, round: Round, question: Question, index: number): HTMLLIElement {
  // A text box that takes no line breaks and grows a line at a time (sheet.css, answer-field.ts): a one-line field on
  // a 360 px phone showed about 14 letters of an answer (audit 2026-12-11 F-15). On a touch screen it only opens the
  // writing panel (pad.ts): read-only, so the tap does not also open the keyboard over the list.
  const answer = h("textarea", {
    class: "sheet-answer", rows: "1", maxlength: String(LIMITS.answer), enterkeyhint: "next", autocomplete: "off",
    autocapitalize: "sentences", spellcheck: "false", placeholder: sheet.t("answerPlaceholder"),
    ...(usesPad() ? { readonly: "", "aria-haspopup": "dialog" } : {}),
  });
  answer.value = question.text;
  const worth = h("input", { class: "sheet-points", type: "text", inputmode: "decimal", autocomplete: "off", maxlength: "7", enterkeyhint: "done", "data-worth": "" });
  const row = h("li", { class: "sheet-row" },
    // The handle that moves the line (move.ts): a real button, so a keyboard and a single tap can move it too.
    h("button", { type: "button", class: "sheet-number", "aria-pressed": "false" }),
    answer,
    h("div", { class: "sheet-marks", role: "group" }, markButton(sheet, "right"), markButton(sheet, "wrong")),
    worth,
    removeButton());
  labelRow(sheet, row, index);
  showMark(row, question.mark);
  showWorth(sheet, row, round, question);
  return row;
}

/** After a change to the round: every row's number, labels and points follow the model. */
export function syncRows(sheet: Sheet, round: Round): void {
  const list = sheet.host.querySelector<HTMLElement>("[data-questions]");
  if (list === null) return;
  [...list.children].forEach((row, index) => {
    const question = round.questions[index];
    if (!(row instanceof HTMLElement) || question === undefined) return;
    labelRow(sheet, row, index);
    showMark(row, question.mark);
    showWorth(sheet, row, round, question);
  });
}

/**
 * Adds a line at the end of the round, in the model and on screen ("+", or Enter / "Next" on the last line).
 * @returns its row, or null when the round is full
 */
export function addRow(sheet: Sheet, round: Round): HTMLElement | null {
  const list = sheet.host.querySelector<HTMLElement>("[data-questions]");
  const line = addLine(round);
  if (list === null || line === null) return null;
  const row = rowElement(sheet, round, line, round.questions.length - 1);
  list.append(row);
  return row;
}
