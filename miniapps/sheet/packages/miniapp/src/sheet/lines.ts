// What people do to one answer line (mount.ts wires it): writing it — in the line itself on a desktop, in the writing
// panel on a touch screen (pad.ts) — moving on with Enter or "Next", adding a line, marking it, removing it.
import { LIMITS, addLine, type Question, type Round } from "../core/game.ts";
import { fitAnswers, oneLine, usesPad } from "./answer-field.ts";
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
 * Enter in an answer, or "Next" in the writing panel: the next line's answer; on the last line a new line is added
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
  const line = oneLine(field.value); // a pasted list stays one answer
  if (line !== field.value) {
    // Only then: setting the value moves the caret to the end. It goes back after what was pasted: every line break
    // came with this input, which ends at the caret, so the text after it keeps its length.
    const caret = field.selectionEnd - field.value.length + line.length;
    field.value = line;
    field.setSelectionRange(caret, caret);
  }
  const answer = answerOf(target.row);
  if (answer != null && answer !== field) {
    answer.value = field.value; // the line behind the panel
    fitAnswers(field.parentElement ?? field);
  }
  fitAnswers(target.row);
  target.question.text = field.value.slice(0, LIMITS.answer);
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

/** Removes one line ("Remove answers" is on); the last line of a round is emptied instead. Undo brings it back. */
export function removeLine(sheet: Sheet, button: Element): void {
  const target = questionOf(sheet, button);
  if (target === null) return;
  const before = structuredClone(sheet.game);
  target.round.questions.splice(target.index, 1);
  if (target.round.questions.length === 0) addLine(target.round);
  render(sheet);
  saveNow(sheet);
  // The focus stays in the list: the line that moved up, else the switch that ends removing.
  const next = sheet.host.querySelectorAll<HTMLElement>("[data-remove-line]")[Math.min(target.index, target.round.questions.length - 1)];
  (next ?? sheet.host.querySelector<HTMLElement>("[data-remove-toggle]"))?.focus({ preventScroll: true });
  undoable(sheet, sheet.t("lineRemoved", { n: target.index + 1 }), before, sheet.open);
}
