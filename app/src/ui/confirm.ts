import { t } from "../i18n/index.ts";
import { h } from "./dom.ts";
import { closeDelay } from "./dialog.ts";
import { relocateToasts } from "./toast.ts";
import { openLayer } from "../router/layers.ts";
import { historySettled } from "../router/steps.ts";

/** Options of {@link confirmAction}; every text is rendered as text, never as HTML. */
export interface ConfirmOptions {
  readonly title: string; // the question with the action: "Delete all data?" — never "Are you sure?"
  readonly message?: string; // the consequence: "This can't be undone." (a mini-app may leave it out)
  readonly confirm: string; // the verb again: "Delete" — never "OK" / "Yes"
  readonly cancel?: string; // default "Cancel"
  readonly danger?: boolean; // red confirm button (default true: confirms guard losing something)
}

/**
 * Modal confirmation for every action that deletes, replaces or discards something
 * (design → ui-patterns §4). Centered alert over a blurred backdrop; Cancel has the
 * focus (safe default); Esc, Back and a click outside = Cancel. Resolves true only on confirm, once the alert's
 * history entry is gone.
 */
export function confirmAction(o: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const cancel = h("button", { class: "button", type: "button", value: "cancel" }, o.cancel ?? t("shell.cancel"));
    const ok = h("button", { class: `button ${o.danger === false ? "button--primary" : "button--danger"}`, type: "button", value: "ok" }, o.confirm);
    const dialog = h("dialog", { class: "alert", role: "alertdialog", "aria-labelledby": "alert-title" },
      h("h2", { id: "alert-title", class: "alert-title" }, o.title));
    if (o.message !== undefined) {
      dialog.setAttribute("aria-describedby", "alert-text");
      dialog.append(h("p", { id: "alert-text", class: "alert-text" }, o.message));
    }
    dialog.append(h("div", { class: "alert-actions" }, cancel, ok));
    let result = false;
    cancel.addEventListener("click", () => { dialog.close(); });
    ok.addEventListener("click", () => { result = true; dialog.close(); });
    dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); }); // backdrop
    document.body.append(dialog);
    dialog.showModal();
    openLayer(dialog); // Back = Cancel
    // After the layer's own close listener: the answer waits until its history entry is gone, so what the caller does
    // next (a tool's next screen is a new entry) never meets the step back on its way.
    dialog.addEventListener("close", () => {
      void historySettled().then(() => { resolve(result); });
      setTimeout(() => { dialog.remove(); }, closeDelay());
    });
    relocateToasts(); // a visible toast stays perceivable above the alert
    cancel.focus();
  });
}
