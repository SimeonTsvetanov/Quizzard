// Leaving a game (D-10): ✕ and the page's Back ask before they leave a game in progress — Back closes the player's open
// dialog first. The moves inside a game that lose something are guarded in guards.ts.
import type { GameState } from "../game/state.ts";
import { confirmDialog } from "./confirm.ts";
import type { GuardOptions } from "./guards.ts";

/**
 * D-10: whether to leave the game — in the middle of one it asks first (Cancel has the focus), and the text says whether
 * Play continues the game or, for a sample quiz, starts it again. On the first screen and on the final result: yes at once.
 * @param options - where, the words and the game
 * @param isLost - the game is not kept once left (a sample quiz)
 * @returns `true` to leave
 */
export function confirmLeave({ root, env, getState }: Pick<GuardOptions, "root" | "env" | "getState">, isLost: boolean): Promise<boolean> {
  if (!isUnderWay(getState())) return Promise.resolve(true);
  return confirmDialog({ root, title: env.t("confirm.exitTitle"), text: env.t(isLost ? "confirm.exitLost" : "confirm.exitKept"), confirm: env.t("confirm.exit"), cancel: env.t("confirm.cancel"), isMild: !isLost });
}

/**
 * D-10: ✕ leaves the game once {@link confirmLeave} says so.
 * @param options - where, the words and the game
 * @param leave - leaves the player
 * @param isLost - the game is not kept once left (a sample quiz)
 */
export function askToLeave(options: Pick<GuardOptions, "root" | "env" | "getState">, leave: () => void, isLost: boolean): void {
  if (isUnderWay(options.getState())) void confirmLeave(options, isLost).then((isConfirmed) => { if (isConfirmed) leave(); });
  else leave(); // at once: nothing waits for a dialog
}

/** Whether a game is under way: past its first screen and not yet on the final result. */
function isUnderWay({ index, screens }: GameState): boolean {
  return index > 0 && index < screens.length - 1;
}

/**
 * D-10, the browser's or the phone's Back in a game (the app's history, not the exported page's): like the shell's layers,
 * it closes the player's open dialog first (the menu, the scores, a question) and stays; else it asks like ✕.
 * @param options - where, the words and the game
 * @param closeOverlay - closes the menu or the scores when one is open; `true` when it did
 * @param isLost - the game is not kept once left (a sample quiz)
 * @returns `true` to leave
 */
export function leaveByBack(options: Pick<GuardOptions, "root" | "env" | "getState">, closeOverlay: () => boolean, isLost: boolean): Promise<boolean> {
  if (closeOverlay()) return Promise.resolve(false);
  const open = options.root.querySelector<HTMLDialogElement>("dialog[open]");
  if (open !== null) {
    open.close();
    return Promise.resolve(false);
  }
  return confirmLeave(options, isLost);
}
