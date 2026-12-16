// The player's own "are you sure": a small modal `<dialog>` inside the player's root (so it shows in
// full screen and in the exported page, where there is no app around it). Cancel comes first and
// has the focus; Escape and a click outside are Cancel; one red button does what the title says.
import { h } from "../render/h.ts";

/** Inputs of {@link confirmDialog}. */
export interface ConfirmOptions {
  readonly root: HTMLElement;
  /** The question with the action in it: "Remove Team 2?". */
  readonly title: string;
  /** What will be lost, in numbers. */
  readonly text: string;
  /** The verb again: "Remove". */
  readonly confirm: string;
  readonly cancel: string;
  /** Nothing is lost by the action (leaving a game that is kept): its button is not red. */
  readonly isMild?: boolean;
}

/** Inputs of {@link choiceDialog}: a second way on, between Cancel and the red button. */
export interface ChoiceOptions extends ConfirmOptions {
  /** The milder way on ("Same teams"): not red. */
  readonly other: string;
}

/** What {@link choiceDialog} came to. */
export type Choice = "cancel" | "other" | "confirm";

/**
 * Asks before something is lost.
 * @param options - where, the words and the two buttons
 * @returns `true` only when the red button was pressed
 */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return asked(options, null).then((choice) => choice === "confirm");
}

/**
 * Asks between two ways on: Cancel (with the focus), the milder `other`, and the red button.
 * @param options - where, the words and the three buttons
 * @returns which button closed it; Escape and a click outside are `"cancel"`
 */
export function choiceDialog(options: ChoiceOptions): Promise<Choice> {
  return asked(options, options.other);
}

function asked({ root, title, text, confirm, cancel, isMild = false }: ConfirmOptions, other: string | null): Promise<Choice> {
  return new Promise((resolve) => {
    let choice: Choice = "cancel";
    const opener = document.activeElement;
    const button = (label: string, kind: Choice | "ok", isDanger: boolean): HTMLElement => {
      const element = h("button", { type: "button", class: "qp-confirm-button", "data-confirm": kind, ...(isDanger ? { "data-danger": "" } : {}) }, label);
      element.addEventListener("click", () => {
        choice = kind === "ok" ? "confirm" : kind;
        dialog.close();
      });
      return element;
    };
    const no = button(cancel, "cancel", false);
    const dialog = h("dialog", { class: "qp-dialog qp-confirm", role: "alertdialog", "aria-labelledby": "qp-confirm-title", "aria-describedby": "qp-confirm-text", "data-dialog": "confirm" },
      h("h2", { class: "qp-dialog-title", id: "qp-confirm-title" }, title),
      h("p", { class: "qp-confirm-text", id: "qp-confirm-text" }, text),
      h("div", { class: "qp-confirm-actions" }, no, ...(other === null ? [] : [button(other, "other", false)]), button(confirm, "ok", !isMild)));
    dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
      resolve(choice);
    });
    root.append(dialog);
    dialog.showModal();
    no.focus();
  });
}
