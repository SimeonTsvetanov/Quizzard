// The player's dialogs (menu, scores): a native modal `<dialog>` inside the player's root, so it
// shows in full screen too, keeps the focus inside and closes with Escape.
import type { GameState } from "../game/state.ts";
import type { Translate } from "../i18n/translate.ts";
import { h } from "../render/h.ts";
import { icon } from "../render/icons.ts";

/** An open dialog. */
export interface Overlay {
  /** Which dialog it is, so its key closes it again. */
  readonly name: string;
  /** Brings its content up to date after a move. */
  readonly sync?: (state: GameState) => void;
  readonly close: () => void;
}

/** Inputs of {@link openDialog}. */
export interface DialogOptions {
  readonly root: HTMLElement;
  readonly name: string;
  readonly title: string;
  readonly t: Translate;
  readonly content: readonly HTMLElement[];
  readonly sync?: (state: GameState) => void;
  /**
   * Where the focus goes back when it closes; left out = what had the focus as it opened. A stage button opened
   * with the pointer has let the focus go already (render/h.ts `releaseAfterPointer`), so it passes itself. Gone by
   * then, its redrawn twin or the main control gets it.
   */
  readonly opener?: HTMLElement | undefined;
  /** Called once the dialog is gone, however it was closed. */
  readonly onClose: () => void;
}

/** The element that has the focus, if it is an HTML one (`<body>` counts: it takes `focus()` harmlessly). */
function activeElement(): HTMLElement | undefined {
  return document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
}

/**
 * Gives the focus back on close: to the opener, else to its redrawn twin (the same `data-focus`), else to the main
 * control (the bar's primary button) — the opener is gone when the game moved to another screen by itself while the
 * dialog was open (the time ran out), and the focus must not fall to the page's `<body>`.
 */
function giveFocusBack(root: HTMLElement, opener: HTMLElement | undefined): void {
  if (opener?.isConnected === true) {
    opener.focus();
    return;
  }
  const key = opener?.getAttribute("data-focus") ?? null;
  const twin = key === null ? undefined : [...root.querySelectorAll<HTMLElement>("[data-focus]")].find((element) => element.getAttribute("data-focus") === key);
  (twin ?? root.querySelector<HTMLElement>("[data-primary]"))?.focus();
}

/**
 * Opens a modal dialog.
 * @param options - where, its title and content, and what to do when it closes
 */
export function openDialog({ root, name, title, t, content, sync, opener = activeElement(), onClose }: DialogOptions): Overlay {
  const heading = h("h2", { class: "qp-dialog-title", id: `qp-dialog-${name}` }, title);
  const close = h("button", { type: "button", class: "qp-icon-button", "aria-label": t("control.close"), title: t("control.close"), "data-close-dialog": "" }, icon("x", 22));
  const dialog = h("dialog", { class: "qp-dialog", "aria-labelledby": heading.id, "data-dialog": name },
    h("div", { class: "qp-dialog-head" }, heading, close),
    h("div", { class: "qp-dialog-body" }, ...content));
  // Once, at once — the dialog's own `close` event comes a moment later, and a key pressed in
  // between must already find the dialog gone.
  const finish = (): void => {
    if (!dialog.isConnected) return;
    dialog.close();
    dialog.remove();
    onClose();
    giveFocusBack(root, opener);
  };
  close.addEventListener("click", finish);
  // A click on the dimmed page around the dialog closes it.
  dialog.addEventListener("click", (event) => { if (event.target === dialog) finish(); });
  dialog.addEventListener("cancel", finish); // Escape
  dialog.addEventListener("close", finish);
  root.append(dialog);
  dialog.showModal();
  return { name, close: finish, ...(sync ? { sync } : {}) };
}
