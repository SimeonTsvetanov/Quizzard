// What people do to one answer line (mount.ts wires it): writing it — in the line itself on a desktop, in the writing
// panel on a touch screen (pad.ts) — moving on with Enter (in the line) or "Next" (in the panel), adding a line, marking
// it, removing it ("Remove answers" on a desktop, the panel's bin on a touch screen).
import { LIMITS, addLine, cleanAnswer, type Question, type Round } from "../core/game.ts";
import { fitAnswers, usesPad } from "./answer-field.ts";
import { closePad, openPad } from "./pad.ts";
import { undoable } from "./rounds.ts";
import { addRow, answerOf, showMark, syncRows } from "./rows.ts";
import { saveNow, type Sheet } from "./state.ts";
import { changed, currentRound, render } from "./view.ts";

/** A question an event is about. */
export interface QuestionTarget {
  readonly round: Round;
  readonly row: HTMLElement;
  readonly question: Question;
  readonly index: number;
}

/**
 * Finds the question of an element of its line, or of the writing panel (the line the panel writes).
 * @returns null when the element belongs to no line of the open round
 */
export function questionOf(sheet: Sheet, element: Element): QuestionTarget | null {
  const row = element.closest(".sheet-pad") === null ? element.closest<HTMLElement>(".sheet-row") : sheet.padRow;
  const round = currentRound(sheet);
  const list = row?.parentElement;
  if (row == null || round === undefined || list == null) return null;
  const index = [...list.children].indexOf(row);
  const question = round.questions[index];
  return question === undefined ? null : { round, row, question, index };
}

/** The caret goes to a line's answer: into the line on a desktop, into the writing panel on a touch screen. */
export function editAnswer(sheet: Sheet, row: HTMLElement): void {
  if (usesPad()) {
    openPad(sheet, row);
    return;
  }
  answerOf(row)?.focus({ preventScroll: true });
  row.scrollIntoView({ block: "nearest" });
}

/** Adds a line at the end of the round and puts the caret in it ("+" or Enter on the last line). */
export function appendLine(sheet: Sheet, round: Round): void {
  const row = addRow(sheet, round);
  if (row === null) return;
  editAnswer(sheet, row);
  changed(sheet);
}

/**
 * Enter in a line written in place, or "Next" in the writing panel: the next line's answer; on the last line a new line is added
 * ("+"); the last line of a full round closes the panel.
 */
export function nextAnswer(sheet: Sheet, target: QuestionTarget): void {
  const next = target.row.nextElementSibling;
  if (next instanceof HTMLElement) editAnswer(sheet, next);
  else if (target.round.questions.length < LIMITS.questions) appendLine(sheet, target.round);
  else closePad(sheet);
}

/**
 * Typing an answer, in its line or in the writing panel: the model, the line and the panel follow every key.
 * @param field - the line's answer box or the panel's
 */
export function writeAnswer(sheet: Sheet, field: HTMLTextAreaElement): void {
  const target = questionOf(sheet, field);
  if (target === null) return;
  const answer = answerOf(target.row);
  if (answer != null && answer !== field) {
    answer.value = field.value; // the line behind the panel
    fitAnswers(field.parentElement ?? field);
  }
  fitAnswers(target.row);
  target.question.text = cleanAnswer(field.value); // a pasted list keeps its lines (Moni 2026-12-13)
  changed(sheet); // typing an answer changes no other row: nothing to relabel (performance audit 2026-11-23)
}

/** A tap on ✓ or ✗; a second tap on the same one takes the mark back. */
export function markLine(sheet: Sheet, button: HTMLElement): void {
  const target = questionOf(sheet, button);
  const mark = button.dataset["markButton"];
  if (target === null || (mark !== "right" && mark !== "wrong")) return;
  target.question.mark = target.question.mark === mark ? "none" : mark;
  showMark(target.row, target.question.mark);
  syncRows(sheet, target.round);
  changed(sheet);
}

/**
 * Takes a line out of its round and redraws (the panel closes with the old list); the last line of a round is emptied
 * instead. Undo brings it back with its text, mark and points.
 * @param index - the line's place in the open round
 */
function dropLine(sheet: Sheet, round: Round, index: number): void {
  const before = structuredClone(sheet.game);
  round.questions.splice(index, 1);
  if (round.questions.length === 0) addLine(round);
  render(sheet);
  saveNow(sheet);
  undoable(sheet, sheet.t("lineRemoved", { n: index + 1 }), before, sheet.open);
}

/** Removes one line ("Remove answers" is on, a desktop). */
export function removeLine(sheet: Sheet, button: Element): void {
  const target = questionOf(sheet, button);
  if (target === null) return;
  dropLine(sheet, target.round, target.index);
  // The focus stays in the list: the line that moved up, else the switch that ends removing.
  const next = sheet.host.querySelectorAll<HTMLElement>("[data-remove-line]")[Math.min(target.index, target.round.questions.length - 1)];
  (next ?? sheet.host.querySelector<HTMLElement>("[data-remove-toggle]"))?.focus({ preventScroll: true });
}

/**
 * The writing panel's bin (a touch screen, Moni 2026-12-13): asks first — his explicit wish, so not Undo alone — then
 * removes the panel's line and closes the panel; the focus goes to the line that moved up, else to "Add an answer".
 * Cancel leaves the panel as it was, the caret back in its box. One question at a time: a second tap asks nothing more.
 */
export async function removePadLine(sheet: Sheet): Promise<void> {
  const target = sheet.padRow === null || sheet.isAsking ? null : questionOf(sheet, sheet.padRow);
  if (target === null) return;
  const { t } = sheet;
  const n = target.index + 1;
  sheet.isAsking = true;
  const isConfirmed = await sheet.context.shell.confirm({ title: t("removeLineTitle", { n }), text: t("removeLineText"), confirm: t("removeConfirm"), cancel: t("cancel"), danger: true });
  sheet.isAsking = false;
  // The answer comes once the alert's history entry is gone; by then a redraw may have taken the line (Undo, a language).
  const index = target.round.questions.indexOf(target.question);
  if (sheet.signal.aborted) return;
  if (!isConfirmed || index === -1 || target.round !== currentRound(sheet)) {
    if (sheet.pad?.open === true) sheet.pad.querySelector("textarea")?.focus();
    return;
  }
  dropLine(sheet, target.round, index);
  const row = sheet.host.querySelectorAll(".sheet-row")[index];
  (answerOf(row) ?? sheet.host.querySelector<HTMLElement>("[data-add-line]"))?.focus({ preventScroll: true });
}
