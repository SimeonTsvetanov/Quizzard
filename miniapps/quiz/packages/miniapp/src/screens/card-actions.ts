// What stands on every card — a round's and a question's alike (WORKSPACE.md §5): the handle that drags it and "⋯", whose
// list has everything else (row-menu.ts). The handle is a real button: a press and a pull drags the card (reorder.ts), its
// ↑ and ↓ move it one place. The two are one Tab stop, a toolbar whose ← and → go from one to the other (dom/toolbar.ts).
import type { App } from "../app/state.ts";
import type * as CardMenus from "./card-menu.ts";
import { iconButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { makeToolbar } from "../dom/toolbar.ts";

/** The words of a card's actions, already translated for this card. */
export interface ActionLabels {
  /** The row's own name, read as the focus enters it ("Actions for History"). */
  readonly group: string;
  readonly drag: string;
  readonly more: string;
}

/** Inputs of {@link actionRow}. */
export interface ActionRowOptions {
  readonly labels: ActionLabels;
  /** Opens the card's list; gets the "⋯" that was pressed. */
  readonly onMore: (button: HTMLElement) => void;
  /** `false` = the card keeps its place: no handle. */
  readonly canReorder: boolean;
}

/**
 * Opens a card's "More" list: the list's code is loaded with the first press.
 * @param app - the mounted creator
 * @param build - asks the loaded module for the list
 */
export function openMore(app: App, build: (menus: typeof CardMenus) => void): void {
  void import("./card-menu.ts").then((menus) => { if (!app.signal.aborted) build(menus); }).catch(() => {
    if (!app.signal.aborted) app.context.shell.toast(app.t("menu.failed"), { tone: "error" });
  });
}

/**
 * Draws a card's actions.
 * @param options - the words and what "⋯" opens
 */
export function actionRow({ labels, canReorder, onMore }: ActionRowOptions): HTMLElement {
  const drag = canReorder ? [iconButton("grip", labels.drag, { class: "quiz-drag", "data-drag": "" })] : [];
  const more = iconButton("more", labels.more, { "data-more": "", "aria-haspopup": "dialog" });
  more.addEventListener("click", () => { onMore(more); });
  const row = h("div", { class: "quiz-card-row", "data-card-actions": "" }, ...drag, more);
  makeToolbar(row, labels.group);
  return row;
}
