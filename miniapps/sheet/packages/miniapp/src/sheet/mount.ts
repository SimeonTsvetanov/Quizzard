// Mounts the answer sheet and handles what people do on it: writing answers, marking them, changing
// what a round or one question gives, bonus points, moving between rounds, a new round, "Delete round"
// and "Clear game" (in the host's header). Level 1: one delegated listener per event type; typing
// never rebuilds the screen, so the caret and the keyboard stay where they are.
// Parts: state.ts (model + saving), view.ts + rows.ts (drawing), lines.ts (one line), answer-field.ts (the answer box),
// pad.ts + pad-history.ts (the phone's writing panel and its Back), move.ts + move-line.ts (moving a line by its number),
// rounds.ts (whole rounds and games).
import type { MiniAppContext, Unmount } from "../contract.ts";
import { LIMITS, isBlankGame, parseGame, parsePoints, typePoints } from "../core/game.ts";
import { icon } from "../dom/icons.ts";
import { h } from "../dom/h.ts";
import { createTranslator, loadLanguage } from "../i18n/translate.ts";
import { fitAnswers, followPointer, isLineBreak, usesPad } from "./answer-field.ts";
import { announceMissing, followLanguage } from "./language.ts";
import { appendLine, markLine, nextAnswer, questionOf, removeLine, removePadLine, writeAnswer } from "./lines.ts";
import { wireMove } from "./move.ts";
import { closePad, openPad } from "./pad.ts";
import { wirePadHistory } from "./pad-history.ts";
import { clearGame, deleteRound, newRound, openRound } from "./rounds.ts";
import { points, syncRows } from "./rows.ts";
import { HIDDEN_KEY, SAVE_KEY, saveHidden, saveNow, type Sheet } from "./state.ts";
import { changed, currentRound, refresh, render, showHidden, showTabArrows } from "./view.ts";

function onInput(sheet: Sheet, field: HTMLInputElement | HTMLTextAreaElement): void {
  const round = currentRound(sheet);
  if (round === undefined) return;
  if (field instanceof HTMLTextAreaElement) {
    writeAnswer(sheet, field);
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

/** Scrolls the round tabs by most of what is visible, towards the hidden ones. */
function scrollTabs(sheet: Sheet, direction: string | undefined): void {
  const strip = sheet.host.querySelector<HTMLElement>("[data-tabs]");
  if (strip === null) return;
  const step = strip.clientWidth * 0.8 * (direction === "prev" ? -1 : 1);
  strip.scrollBy({ left: step, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

/** A tap inside the writing panel, or on a line that opens it (touch screens). Returns whether it was one. */
function onPadClick(sheet: Sheet, element: Element): boolean {
  const opener = element.closest(".sheet-answer[readonly]")?.closest<HTMLElement>(".sheet-row");
  const next = element.closest("[data-pad-next]");
  if (opener) openPad(sheet, opener);
  else if (element === sheet.pad || element.closest("[data-pad-done]")) closePad(sheet); // the backdrop is the dialog's own
  else if (element.closest("[data-pad-remove]")) void removePadLine(sheet);
  else if (next) {
    const target = questionOf(sheet, next);
    if (target) nextAnswer(sheet, target);
  } else return false;
  return true;
}

function onClick(sheet: Sheet, element: Element): void {
  const mark = element.closest<HTMLElement>("[data-mark-button]");
  const tab = element.closest<HTMLElement>("[data-tab]");
  const arrow = element.closest<HTMLElement>("[data-tabs-arrow]");
  const removal = element.closest("[data-remove-line]");
  if (onPadClick(sheet, element)) return;
  if (arrow) scrollTabs(sheet, arrow.dataset["tabsArrow"]);
  else if (removal) removeLine(sheet, removal);
  else if (element.closest("[data-remove-toggle]")) {
    sheet.isRemoving = !sheet.isRemoving;
    refresh(sheet);
  } else if (mark) markLine(sheet, mark);
  else if (tab) openRound(sheet, Number(tab.dataset["tab"]), false);
  else if (element.closest("[data-new-round]")) newRound(sheet);
  else if (element.closest("[data-add-line]")) {
    const round = currentRound(sheet);
    if (round) appendLine(sheet, round);
  }
  else if (element.closest("[data-round-delete]")) void deleteRound(sheet);
  else if (element.closest("[data-eye]")) {
    sheet.isHidden = !sheet.isHidden;
    saveHidden(sheet);
    showHidden(sheet);
  }
}

function wire(sheet: Sheet): void {
  const { host, signal } = sheet;
  const listening = { signal }; // one options object for every listener below: they all end with the mount
  host.addEventListener("input", (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) onInput(sheet, event.target);
  }, listening);
  // Enter in a line written in place — a key, or an on-screen keyboard's line break that comes with no key event — moves
  // to the next answer; Shift+Enter (its keydown comes just before the line break) puts one in. In the writing panel
  // Enter is always a line break, "Next" goes on (Moni 2026-12-13).
  let isShiftEnter = false;
  host.addEventListener("beforeinput", (event) => {
    const field = event.target;
    const isInLine = field instanceof HTMLTextAreaElement && field.closest(".sheet-pad") === null;
    const target = isInLine && isLineBreak(event) && !event.isComposing && !isShiftEnter ? questionOf(sheet, field) : null;
    if (target === null) return;
    event.preventDefault();
    nextAnswer(sheet, target);
  }, listening);
  host.addEventListener("click", (event) => { if (event.target instanceof Element) onClick(sheet, event.target); }, listening);
  // An emptied answer line stays (Moni 2026-12-13): Backspace only deletes letters; lines go with a bin (lines.ts).
  host.addEventListener("keydown", (event) => {
    isShiftEnter = event.key === "Enter" && event.shiftKey;
    const field = event.target;
    const row = field instanceof HTMLTextAreaElement && field.readOnly ? field.closest<HTMLElement>(".sheet-row") : null;
    if (field instanceof HTMLInputElement && event.key === "Enter") field.blur(); // points, bonus, name: Enter = done
    else if (row && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault(); // a keyboard opens the writing panel as a tap does
      openPad(sheet, row);
    }
  }, listening);
  host.addEventListener("focusin", (event) => {
    const field = event.target;
    if (field instanceof HTMLInputElement && field.matches(".sheet-points")) field.select(); // typing replaces the number
  }, listening);
  host.addEventListener("focusout", (event) => {
    const field = event.target;
    if (field instanceof HTMLInputElement && field.matches(".sheet-points")) onPointsDone(sheet, field);
    // A line written in place is three lines tall again once the caret has left it: "…" if it holds more.
    else if (field instanceof HTMLTextAreaElement && field.matches(".sheet-answer")) fitAnswers(field.parentElement ?? host);
  }, listening);
  sheet.clearButton?.addEventListener("click", () => { void clearGame(sheet); }, listening);
  followPointer(host, signal, () => {
    if (usesPad()) sheet.isRemoving = false; // "Remove answers" is not shown with the panel: removing ends with it
    refresh(sheet);
  });
  // The tab strip is redrawn with the screen, so its scrolling is caught here (scroll does not bubble).
  host.addEventListener("scroll", (event) => {
    if (event.target instanceof Element && event.target.matches("[data-tabs]")) showTabArrows(sheet);
  }, { signal, capture: true, passive: true });
  window.addEventListener("resize", () => {
    showTabArrows(sheet);
    fitAnswers(sheet.host); // another width wraps the answers onto other lines
  }, listening);
  // So does the app's font when it arrives after the first drawing: an answer of three lines may then have four ("…").
  void document.fonts.ready.then(() => { if (!signal.aborted) fitAnswers(host); });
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
    game, open: game.rounds.length - 1, isRemoving: false, isHidden: context.storage.prefs.get<unknown>(HIDDEN_KEY, false) === true,
    pad: null, padRow: null, padEntry: 0, isAsking: false, clearButton, saveTimer: undefined, hasWarned: false,
  };
  render(sheet);
  wire(sheet);
  wirePadHistory(sheet);
  wireMove(sheet);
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
