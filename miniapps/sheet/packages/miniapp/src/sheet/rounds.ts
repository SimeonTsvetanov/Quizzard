// Whole rounds and the whole game of the answer sheet (mount.ts wires them): moving between rounds, a new round,
// "Delete round" and "Clear game", each with Undo.
import { LIMITS, blankGame, blankRound, isBlankRound, type Game } from "../core/game.ts";
import { saveNow, saveSoon, type Sheet } from "./state.ts";
import { answerOf } from "./rows.ts";
import { currentRound, render } from "./view.ts";

/** Puts the focus on the open round's tab (after a redraw took the focused element away). */
function focusTab(sheet: Sheet): void {
  sheet.host.querySelector<HTMLElement>('[data-tab][aria-current="true"]')?.focus({ preventScroll: true });
}

/**
 * Shows another round.
 * @param index - the round; clamped to the rounds there are
 * @param focusAnswer - the caret goes to its first answer, else the focus to its tab
 */
export function openRound(sheet: Sheet, index: number, focusAnswer: boolean): void {
  if (sheet.saveTimer !== undefined) saveNow(sheet);
  sheet.isRemoving = false; // removing is a short errand in one round, not a mode that follows you
  sheet.open = Math.max(0, Math.min(index, sheet.game.rounds.length - 1));
  render(sheet);
  if (focusAnswer) answerOf(sheet.host.querySelector(".sheet-row"))?.focus({ preventScroll: true });
  else focusTab(sheet); // the screen was redrawn: focus stays on the round's tab, not on <body>
}

/** Adds a round at the end and opens it, its first answer ready to type; at the most rounds a note says so. */
export function newRound(sheet: Sheet): void {
  if (sheet.game.rounds.length >= LIMITS.rounds) {
    sheet.context.shell.toast(sheet.t("roundsFull", { max: LIMITS.rounds }));
    return;
  }
  sheet.game.rounds.push(blankRound()); // every round starts at 1 point per right answer
  openRound(sheet, sheet.game.rounds.length - 1, true);
  saveSoon(sheet);
}

/** Replaces the whole game (clear, delete, undo) and shows it. */
function replaceGame(sheet: Sheet, game: Game, open: number): void {
  sheet.game = game;
  sheet.open = Math.max(0, Math.min(open, game.rounds.length - 1));
  render(sheet);
  focusTab(sheet);
  saveNow(sheet);
}

/**
 * Says what was just changed with an Undo that brings back the game as it was.
 * @param before - the game before the change
 * @param openBefore - the round that was open
 */
export function undoable(sheet: Sheet, message: string, before: Game, openBefore: number): void {
  sheet.context.shell.toast(message, { action: { label: sheet.t("undo"), run: () => { replaceGame(sheet, before, openBefore); } } });
}

/** Deletes the open round. A round with something in it asks first (Moni, 2026-11-23); Undo follows either way. */
export async function deleteRound(sheet: Sheet): Promise<void> {
  const index = sheet.open;
  const round = currentRound(sheet);
  if (round && !isBlankRound(round)) {
    const isConfirmed = await sheet.context.shell.confirm({ title: sheet.t("deleteRoundTitle", { n: index + 1 }), text: sheet.t("deleteRoundText"), confirm: sheet.t("deleteRound"), cancel: sheet.t("cancel"), danger: true });
    if (!isConfirmed || sheet.signal.aborted) return;
  }
  const before = structuredClone(sheet.game);
  const after = structuredClone(sheet.game);
  after.rounds.splice(index, 1);
  if (after.rounds.length === 0) after.rounds.push(blankRound()); // the only round: it starts again empty
  replaceGame(sheet, after, index);
  undoable(sheet, sheet.t("roundDeleted", { n: index + 1 }), before, index);
}

/** Clears the whole game after a confirm, with Undo. */
export async function clearGame(sheet: Sheet): Promise<void> {
  const isConfirmed = await sheet.context.shell.confirm({ title: sheet.t("clearTitle"), text: sheet.t("clearText"), confirm: sheet.t("clearConfirm"), cancel: sheet.t("cancel"), danger: true });
  if (!isConfirmed || sheet.signal.aborted) return;
  const before = structuredClone(sheet.game);
  const openBefore = sheet.open;
  replaceGame(sheet, blankGame(), 0);
  undoable(sheet, sheet.t("cleared"), before, openBefore);
}
