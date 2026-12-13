// Moving a line to another place (move.ts wires it): the move itself, which the arrow keys and a drop end with, and the
// way without dragging (WCAG 2.5.7) — tap a number to pick its line up, then another line's number to put it there.
import { moveQuestion } from "../core/game.ts";
import { syncRows } from "./rows.ts";
import type { Sheet } from "./state.ts";
import { changed, currentRound } from "./view.ts";

/** The line picked up by a tap, waiting for the tap on its new place. */
export interface Picking {
  readonly sheet: Sheet;
  picked: HTMLElement | null;
}

/**
 * Returns the line handle (its number) an event happened on.
 * @param target - the event's target
 */
export const handleOf = (target: EventTarget | null): HTMLButtonElement | null =>
  target instanceof Element ? target.closest<HTMLButtonElement>("button.sheet-number") : null;

/** Returns a line's place in its round (0-based). */
export const placeOf = (row: Element): number => [...(row.parentElement?.children ?? [])].indexOf(row);

/**
 * Moves a line to another place: the model, the list on screen, every number, the status that says so, the save.
 * @param to - the new place (0-based); outside the round, or its own place, changes nothing
 */
export function moveLine(sheet: Sheet, row: HTMLElement, to: number): void {
  const round = currentRound(sheet);
  const list = row.parentElement;
  const from = placeOf(row);
  if (round === undefined || list === null || to < 0 || to >= round.questions.length || to === from) return;
  moveQuestion(round, from, to);
  list.insertBefore(row, list.children[to > from ? to + 1 : to] ?? null);
  syncRows(sheet, round);
  row.querySelector<HTMLElement>(".sheet-number")?.focus({ preventScroll: true }); // the focus stays on its handle
  row.scrollIntoView({ block: "nearest" });
  const status = sheet.host.querySelector("[data-status]");
  if (status) status.textContent = sheet.t("moved", { n: to + 1 });
  changed(sheet);
}

/** Shows which line is picked up by a tap (its number pressed); null puts it down. */
export function pick(picking: Picking, row: HTMLElement | null): void {
  picking.picked?.removeAttribute("data-picked");
  picking.picked?.querySelector(".sheet-number")?.setAttribute("aria-pressed", "false");
  picking.picked = row;
  row?.setAttribute("data-picked", "");
  row?.querySelector(".sheet-number")?.setAttribute("aria-pressed", "true");
}

/** A tap on a number: picks its line up, puts the picked one there, or (on itself) puts it down. */
export function onTap(picking: Picking, handle: HTMLElement): void {
  const row = handle.closest<HTMLElement>(".sheet-row");
  const picked = picking.picked?.isConnected === true ? picking.picked : null; // a redraw dropped it
  pick(picking, picked === null ? row : null);
  if (picked !== null && row !== null && row !== picked) moveLine(picking.sheet, picked, placeOf(row));
}
