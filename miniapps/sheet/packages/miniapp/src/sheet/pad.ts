// The phone's writing panel (Moni 2026-12-13): on a touch screen (answer-field.ts `usesPad`) a tap on an answer opens a
// big text box docked right above the on-screen keyboard, over the dimmed sheet; mount.ts writes every key into the
// line behind as well. A native modal <dialog>: focus trap, Esc and the backdrop come with it. It sits on the keyboard
// through the shell's `--keyboard-inset` (app/src/ui/keyboard-inset.ts: 0 on Android, which resizes the page itself;
// the covered height on iOS). Back closes it: it has a history entry of the tool's own, as the quiz creator's screens
// do, so the phone's Back steps off it and the tool stays. The history half (one move at a time): pad-history.ts.
// Enter starts a new line of the answer, "Next" goes on, the bin in its head removes the line after a confirm (Moni
// 2026-12-13; lines.ts removePadLine).
import { LIMITS } from "../core/game.ts";
import { h } from "../dom/h.ts";
import { icon } from "../dom/icons.ts";
import { fitAnswers } from "./answer-field.ts";
import { forgetEntry, isPadStepping, pushEntry } from "./pad-history.ts";
import type { Sheet } from "./state.ts";
import { answerOf } from "./rows.ts";

/** The panel closed (Done, the backdrop, Esc, Back, a redraw): its entry goes, the focus goes back to its line. */
function onClosed(sheet: Sheet): void {
  forgetEntry(sheet);
  answerOf(sheet.padRow)?.focus({ preventScroll: true }); // read-only there: the panel does not open again
  sheet.padRow = null;
}

/**
 * Closes the writing panel, at once: the `close` event comes a task later, when a tap may have opened it again.
 * @param sheet - the mounted sheet; nothing happens while its panel is closed
 */
export function closePad(sheet: Sheet): void {
  if (sheet.pad?.open !== true) return;
  sheet.pad.close();
  onClosed(sheet);
}

function buildPad(sheet: Sheet): HTMLDialogElement {
  const { t, signal } = sheet;
  // The bin is named after its line on each opening and on "Next" (openPad).
  const bin = h("button", { type: "button", class: "sheet-pad-remove", "data-pad-remove": "" });
  bin.append(icon("trash"));
  const dialog = h("dialog", { class: "sheet-pad", "aria-labelledby": "sheet-pad-title" },
    h("div", { class: "sheet-pad-box" },
      h("div", { class: "sheet-pad-head" }, h("h2", { class: "sheet-pad-title", id: "sheet-pad-title" }), bin),
      // The focus stays in the box on "Next", so the new title is not read: this says it (not at the opening, where the
      // dialog's name is read). Inside the dialog: everything outside a modal is inert.
      h("p", { class: "visually-hidden", role: "status", "data-pad-status": "" }),
      h("textarea", {
        class: "sheet-pad-text", rows: "3", maxlength: String(LIMITS.answer), enterkeyhint: "enter", autocomplete: "off",
        autocapitalize: "sentences", spellcheck: "false", placeholder: t("answerPlaceholder"), "aria-labelledby": "sheet-pad-title",
      }),
      h("div", { class: "sheet-pad-actions" },
        h("button", { type: "button", class: "sheet-pad-button", "data-pad-next": "" }, t("next")),
        h("button", { type: "button", class: "sheet-pad-button sheet-pad-button--done", "data-pad-done": "" }, t("done")))));
  // Esc and the device's own closing: Done, the backdrop, Back and a redraw close it through closePad (padRow is null then).
  dialog.addEventListener("close", () => { if (!dialog.open && sheet.padRow !== null) onClosed(sheet); }, { signal });
  // "Next" leaves the caret in the box: a tap that took the focus would close the keyboard and open it again.
  dialog.addEventListener("pointerdown", (event) => {
    if (event.target instanceof Element && event.target.closest("[data-pad-next]")) event.preventDefault();
  }, { signal });
  sheet.host.append(dialog);
  return dialog;
}

/**
 * Opens the writing panel on a line, or moves the open panel to another line ("Next"). Call it from the tap itself: iOS
 * opens the keyboard only for a focus given inside a tap's handler.
 * @param row - the line to write; its answer is shown in the panel, caret at the end
 */
export function openPad(sheet: Sheet, row: HTMLElement): void {
  const dialog = sheet.pad?.isConnected === true ? sheet.pad : buildPad(sheet);
  sheet.pad = dialog;
  const n = [...(row.parentElement?.children ?? [])].indexOf(row) + 1;
  const title = `${sheet.t("round", { n: sheet.open + 1 })} · ${sheet.t("answerLabel", { n })}`;
  const status = dialog.querySelector("[data-pad-status]");
  if (status) status.textContent = dialog.open ? title : "";
  if (!dialog.open) {
    dialog.showModal();
    if (!isPadStepping()) pushEntry(sheet); // else it gets its entry when the step back of the last panel has landed
  }
  sheet.padRow = row;
  const heading = dialog.querySelector(".sheet-pad-title");
  if (heading) heading.textContent = title;
  const bin = dialog.querySelector("[data-pad-remove]");
  bin?.setAttribute("aria-label", sheet.t("removeLine", { n }));
  bin?.setAttribute("title", sheet.t("removeLine", { n }));
  const text = dialog.querySelector("textarea");
  if (text === null) return;
  text.value = answerOf(row)?.value ?? "";
  fitAnswers(dialog);
  text.focus();
  text.setSelectionRange(text.value.length, text.value.length);
  row.scrollIntoView({ block: "nearest" });
}
