// Mounts the answer sheet and handles what people do on it: writing answers, marking them, changing
// what a round or one question gives, bonus points, moving between rounds, a new round, "Delete round"
// and "Clear game" (in the host's header). Level 1: one delegated listener per event type; typing
// never rebuilds the screen, so the caret and the keyboard stay where they are.
// Parts: state.ts (model + saving), view.ts (drawing), answer-field.ts (the answer box), rounds.ts (whole rounds and games).
import type { MiniAppContext, Unmount } from "../contract.ts";
import { LIMITS, addLine, isBlankGame, parseGame, parsePoints, typePoints, type Question, type Round } from "../core/game.ts";
import { icon } from "../dom/icons.ts";
import { h } from "../dom/h.ts";
import { createTranslator, loadLanguage } from "../i18n/translate.ts";
import { fitAnswers, isLineBreak, oneLine } from "./answer-field.ts";
import { announceMissing, followLanguage } from "./language.ts";
import { clearGame, deleteRound, newRound, openRound, undoable } from "./rounds.ts";
import { SAVE_KEY, saveNow, saveSoon, type Sheet } from "./state.ts";
import { answerOf, currentRound, labelRow, points, refresh, render, rowElement, showMark, showTabArrows, showWorth } from "./view.ts";

/** A question an event is about. */
interface QuestionTarget {
  readonly round: Round;
  readonly row: HTMLElement;
  readonly question: Question;
  readonly index: number;
}

function questionOf(sheet: Sheet, element: Element): QuestionTarget | null {
  const row = element.closest<HTMLElement>(".sheet-row");
  const round = currentRound(sheet);
  const list = row?.parentElement;
  if (row === null || round === undefined || list == null) return null;
  const index = [...list.children].indexOf(row);
  const question = round.questions[index];
  return question === undefined ? null : { round, row, question, index };
}

/** After a change to the round: every row's number, labels and points follow the model. */
function syncRows(sheet: Sheet, round: Round): void {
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

/** Adds a line at the end of the round and puts the caret in it ("+" or Enter on the last line). */
function appendLine(sheet: Sheet, round: Round): void {
  const list = sheet.host.querySelector<HTMLElement>("[data-questions]");
  const line = addLine(round);
  if (list === null || line === null) return;
  const row = rowElement(sheet, round, line, round.questions.length - 1);
  list.append(row);
  answerOf(row)?.focus({ preventScroll: true });
  row.scrollIntoView({ block: "nearest" });
  changed(sheet);
}

function changed(sheet: Sheet): void {
  refresh(sheet);
  saveSoon(sheet);
}

function onInput(sheet: Sheet, field: HTMLInputElement | HTMLTextAreaElement): void {
  const round = currentRound(sheet);
  if (round === undefined) return;
  if (field instanceof HTMLTextAreaElement) {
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
    fitAnswers(target.row);
    target.question.text = field.value.slice(0, LIMITS.answer);
    changed(sheet); // typing an answer changes no other row: nothing to relabel (performance audit 2026-11-23)
    return;
  } else if (field.matches("[data-round-name]")) round.name = field.value.trim().slice(0, LIMITS.name);
  else if (field.matches("[data-bonus]")) {
    const value = field.value.trim() === "" ? 0 : parsePoints(field.value);
    if (value !== null) round.bonus = value; // a half-typed "-" keeps the last good value
  } else if (field.matches("[data-round-worth]")) {
    const value = parsePoints(field.value);
    if (value !== null) round.points = value;
  } else if (field.matches("[data-worth]")) {
    // The number at the end of a line is what the line brings: typing one makes the line count.
    const target = questionOf(sheet, field);
    const value = parsePoints(field.value);
    if (target === null || value === null) return;
    typePoints(round, target.question, value);
  } else return;
  syncRows(sheet, round);
  changed(sheet);
}

/** Leaving a points field: what is shown is always what counts. */
function onPointsDone(sheet: Sheet, field: HTMLInputElement): void {
  const round = currentRound(sheet);
  if (round === undefined) return;
  if (field.matches("[data-bonus]")) field.value = round.bonus === 0 ? "" : points(sheet, round.bonus);
  else if (field.matches("[data-round-worth]")) field.value = points(sheet, round.points);
  else syncRows(sheet, round);
}

function onMark(sheet: Sheet, button: HTMLElement): void {
  const target = questionOf(sheet, button);
  const mark = button.dataset["markButton"];
  if (target === null || (mark !== "right" && mark !== "wrong")) return;
  target.question.mark = target.question.mark === mark ? "none" : mark; // a second tap takes the mark back
  showMark(target.row, target.question.mark);
  syncRows(sheet, target.round);
  changed(sheet);
}

/** Enter in an answer: the caret goes to the next line's answer; on the last line a new line is added ("+"). */
function nextAnswer(sheet: Sheet, target: QuestionTarget): void {
  const next = answerOf(target.row.nextElementSibling);
  if (next == null) {
    appendLine(sheet, target.round);
    return;
  }
  next.focus();
  next.scrollIntoView({ block: "nearest" });
}

function onAnswerKey(sheet: Sheet, field: HTMLTextAreaElement, event: KeyboardEvent): void {
  const target = questionOf(sheet, field);
  if (target === null || event.isComposing) return;
  // Backspace on an untouched line removes it, like in a text editor; one line always stays.
  const isUntouched = field.value === "" && target.question.mark === "none";
  if (event.key !== "Backspace" || !isUntouched || target.round.questions.length < 2) return;
  event.preventDefault();
  target.round.questions.splice(target.index, 1);
  const neighbour = target.row.previousElementSibling ?? target.row.nextElementSibling;
  target.row.remove();
  syncRows(sheet, target.round);
  answerOf(neighbour)?.focus();
  changed(sheet);
}

/** Removes one line ("Remove answers" is on); the last line of a round is emptied instead. Undo brings it back. */
function removeLine(sheet: Sheet, button: Element): void {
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

/** Scrolls the round tabs by most of what is visible, towards the hidden ones. */
function scrollTabs(sheet: Sheet, direction: string | undefined): void {
  const strip = sheet.host.querySelector<HTMLElement>("[data-tabs]");
  if (strip === null) return;
  const step = strip.clientWidth * 0.8 * (direction === "prev" ? -1 : 1);
  strip.scrollBy({ left: step, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

function onClick(sheet: Sheet, element: Element): void {
  const mark = element.closest<HTMLElement>("[data-mark-button]");
  const tab = element.closest<HTMLElement>("[data-tab]");
  const arrow = element.closest<HTMLElement>("[data-tabs-arrow]");
  const removal = element.closest("[data-remove-line]");
  if (arrow) scrollTabs(sheet, arrow.dataset["tabsArrow"]);
  else if (removal) removeLine(sheet, removal);
  else if (element.closest("[data-remove-toggle]")) {
    sheet.isRemoving = !sheet.isRemoving;
    refresh(sheet);
  } else if (mark) onMark(sheet, mark);
  else if (tab) openRound(sheet, Number(tab.dataset["tab"]), false);
  else if (element.closest("[data-new-round]")) newRound(sheet);
  else if (element.closest("[data-add-line]")) {
    const round = currentRound(sheet);
    if (round) appendLine(sheet, round);
  }
  else if (element.closest("[data-round-delete]")) void deleteRound(sheet);
}

function wire(sheet: Sheet): void {
  const { host, signal } = sheet;
  const listening = { signal }; // one options object for every listener below: they all end with the mount
  host.addEventListener("input", (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) onInput(sheet, event.target);
  }, listening);
  // Enter in an answer — a key, or an on-screen keyboard's line break that comes with no key event — takes no line
  // break: it moves to the next answer.
  host.addEventListener("beforeinput", (event) => {
    const target = event.target instanceof HTMLTextAreaElement && isLineBreak(event) && !event.isComposing ? questionOf(sheet, event.target) : null;
    if (target === null) return;
    event.preventDefault();
    nextAnswer(sheet, target);
  }, listening);
  host.addEventListener("click", (event) => { if (event.target instanceof Element) onClick(sheet, event.target); }, listening);
  host.addEventListener("keydown", (event) => {
    const field = event.target;
    if (field instanceof HTMLTextAreaElement) onAnswerKey(sheet, field, event);
    else if (field instanceof HTMLInputElement && event.key === "Enter") field.blur(); // points, bonus, name: Enter = done
  }, listening);
  host.addEventListener("focusin", (event) => {
    const field = event.target;
    if (field instanceof HTMLInputElement && field.matches(".sheet-points")) field.select(); // typing replaces the number
  }, listening);
  host.addEventListener("focusout", (event) => {
    const field = event.target;
    if (field instanceof HTMLInputElement && field.matches(".sheet-points")) onPointsDone(sheet, field);
  }, listening);
  sheet.clearButton?.addEventListener("click", () => { void clearGame(sheet); }, listening);
  // The tab strip is redrawn with the screen, so its scrolling is caught here (scroll does not bubble).
  host.addEventListener("scroll", (event) => {
    if (event.target instanceof Element && event.target.matches("[data-tabs]")) showTabArrows(sheet);
  }, { signal, capture: true, passive: true });
  window.addEventListener("resize", () => {
    showTabArrows(sheet);
    fitAnswers(sheet.host); // another width wraps the answers onto other lines
  }, listening);
  // The last typing survives closing the tab or switching apps.
  const flush = (): void => { if (sheet.saveTimer !== undefined) saveNow(sheet); };
  window.addEventListener("pagehide", flush, listening);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); }, listening);
}

/**
 * Mounts the answer sheet into `element`, once the language on show is loaded (languages PLAN G-07).
 * @param element - an empty element of the host
 * @param context - the host's services; the sheet is stored under `game` in the mini-app's own area,
 * and "Clear game" goes into the host's header slot
 * @returns the unmount: writes a pending save, removes every listener and empties `element` and the slot; the
 * sheet in English, said once, when its language's words did not arrive
 */
export async function mountSheet(element: HTMLElement, context: MiniAppContext): Promise<Unmount> {
  const asked = context.language.get();
  const isIn = await loadLanguage(asked);
  const controller = new AbortController();
  const lang = isIn ? asked : "en";
  const game = parseGame(context.storage.prefs.get<unknown>(SAVE_KEY, null));
  const clearButton = h("button", { type: "button", class: "icon-button", "data-sheet-clear": "" });
  clearButton.append(icon("eraser"));
  context.slots.headerActions.append(clearButton);
  const sheet: Sheet = {
    host: element, context, signal: controller.signal, lang, t: createTranslator(lang),
    game, open: game.rounds.length - 1, isRemoving: false, clearButton, saveTimer: undefined, hasWarned: false,
  };
  render(sheet);
  wire(sheet);
  context.shell.setBusy(!isBlankGame(game));
  if (!isIn) announceMissing(sheet, asked);
  const stopLanguage = followLanguage(sheet, asked);
  return () => {
    if (controller.signal.aborted) return;
    if (sheet.saveTimer !== undefined) saveNow(sheet);
    controller.abort();
    stopLanguage();
    context.shell.setBusy(false);
    clearButton.remove();
    element.replaceChildren();
  };
}
