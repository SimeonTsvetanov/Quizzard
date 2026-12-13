// The mounted answer sheet's state and its saving: the model in memory, written to the mini-app's own
// storage area a moment after the last change.
import type { Lang, MiniAppContext } from "../contract.ts";
import { toSaved, type Game } from "../core/game.ts";
import type { Translate } from "../i18n/translate.ts";

/** Prefs key of the sheet inside the mini-app's storage area. */
export const SAVE_KEY = "game";
/**
 * Prefs key of the eye (`true` = the answers are blurred; no key = shown). A choice of this device, not of the game:
 * "Clear game" keeps it, Settings' "Clear Answer sheet data" removes it, export and import carry it with the game.
 */
export const HIDDEN_KEY = "hidden";
/** Typing is saved this long after the last key. */
const SAVE_DELAY_MS = 300;

/** Everything one mounted sheet needs. */
export interface Sheet {
  readonly host: HTMLElement;
  readonly context: MiniAppContext;
  readonly signal: AbortSignal;
  lang: Lang;
  t: Translate;
  game: Game;
  /** Index of the round on screen. */
  open: number;
  /** "Remove answers" is on: every line shows a remove button instead of its marks and points. */
  isRemoving: boolean;
  /** The eye is on: the text of every answer is blurred, so a neighbour cannot read the phone (Moni 2026-12-13). */
  isHidden: boolean;
  /** The phone's writing panel (pad.ts); built at its first opening and again after a redraw. */
  pad: HTMLDialogElement | null;
  /** The line the open panel writes; null while it is closed. */
  padRow: HTMLElement | null;
  /** The open panel's history entry (its `quizzardSub`, so Back closes it); 0 = none. */
  padEntry: number;
  /** The panel's bin is asking whether to remove its line: another tap on it asks nothing more (lines.ts). */
  isAsking: boolean;
  /** "Clear game" in the host's header; null until it is built. */
  clearButton: HTMLButtonElement | null;
  saveTimer: ReturnType<typeof setTimeout> | undefined;
  /** The "not saved" note is shown once per mount. */
  hasWarned: boolean;
}

/** Writes the sheet now (an untouched sheet removes the key) and tells the shell whether a game is on. */
export function saveNow(sheet: Sheet): void {
  clearTimeout(sheet.saveTimer);
  sheet.saveTimer = undefined;
  const { prefs } = sheet.context.storage;
  const saved = toSaved(sheet.game);
  sheet.context.shell.setBusy(saved !== null); // no update offer in the middle of a game
  if (saved === null) {
    prefs.remove(SAVE_KEY);
    return;
  }
  const isKept = prefs.set(SAVE_KEY, saved);
  if (isKept) sheet.context.storage.notifySaved();
  else if (!sheet.hasWarned) {
    sheet.hasWarned = true;
    sheet.context.shell.toast(sheet.t("notSaved"), { tone: "error" });
  }
}

/** Keeps the eye's choice on this device: a reload or the next visit never shows the answers by surprise. */
export function saveHidden(sheet: Sheet): void {
  const { prefs } = sheet.context.storage;
  if (sheet.isHidden) prefs.set(HIDDEN_KEY, true);
  else prefs.remove(HIDDEN_KEY);
}

/** Writes the sheet shortly after the last change. */
export function saveSoon(sheet: Sheet): void {
  clearTimeout(sheet.saveTimer);
  sheet.saveTimer = setTimeout(() => { saveNow(sheet); }, SAVE_DELAY_MS);
}
