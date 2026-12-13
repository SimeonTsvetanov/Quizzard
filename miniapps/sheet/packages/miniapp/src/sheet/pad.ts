// The phone's writing panel (Moni 2026-12-13): on a touch screen (answer-field.ts `usesPad`) a tap on an answer opens a
// big text box docked right above the on-screen keyboard, over the dimmed sheet; mount.ts writes every key into the
// line behind as well. A native modal <dialog>: focus trap, Esc and the backdrop come with it. It sits on the keyboard
// through the shell's `--keyboard-inset` (app/src/ui/keyboard-inset.ts: 0 on Android, which resizes the page itself;
// the covered height on iOS). Back closes it: it has a history entry of the tool's own, as the quiz creator's screens
// do, so the phone's Back steps off it and the tool stays.
import { LIMITS } from "../core/game.ts";
import { h } from "../dom/h.ts";
import { fitAnswers } from "./answer-field.ts";
import type { Sheet } from "./state.ts";
import { answerOf } from "./rows.ts";

/** The shell's count of a tool's own history entries under the current one (app/src/router/history.ts `SUB_KEY`). */
const SUB_KEY = "quizzardSub";

/** How many of the tool's own entries lie below the current history entry. */
function entryDepth(): number {
  const state: unknown = history.state;
  const depth: unknown = typeof state === "object" && state !== null ? Reflect.get(state, SUB_KEY) : 0;
  return typeof depth === "number" ? depth : 0;
}

/** A history entry over the current one with the same address: the shell keeps the tool, Back closes the panel. */
function pushEntry(sheet: Sheet): void {
  const state: unknown = history.state;
  sheet.padEntry = entryDepth() + 1;
  history.pushState({ ...(typeof state === "object" && state !== null ? state : {}), [SUB_KEY]: sheet.padEntry }, "", location.href);
}

/** The panel closed (Done, the backdrop, Esc, Back, a redraw): its entry goes, the focus goes back to its line. */
function onClosed(sheet: Sheet): void {
  if (sheet.padEntry > 0 && entryDepth() === sheet.padEntry) history.back();
  sheet.padEntry = 0;
  answerOf(sheet.padRow)?.focus({ preventScroll: true }); // read-only there: the panel does not open again
  sheet.padRow = null;
}

function buildPad(sheet: Sheet): HTMLDialogElement {
  const { t, signal } = sheet;
  const dialog = h("dialog", { class: "sheet-pad", "aria-labelledby": "sheet-pad-title" },
    h("div", { class: "sheet-pad-box" },
      h("h2", { class: "sheet-pad-title", id: "sheet-pad-title" }),
      h("textarea", {
        class: "sheet-pad-text", rows: "3", maxlength: String(LIMITS.answer), enterkeyhint: "next", autocomplete: "off",
        autocapitalize: "sentences", spellcheck: "false", placeholder: t("answerPlaceholder"), "aria-labelledby": "sheet-pad-title",
      }),
      h("div", { class: "sheet-pad-actions" },
        h("button", { type: "button", class: "sheet-pad-button", "data-pad-next": "" }, t("next")),
        h("button", { type: "button", class: "sheet-pad-button sheet-pad-button--done", "data-pad-done": "" }, t("done")))));
  dialog.addEventListener("close", () => { onClosed(sheet); }, { signal });
  // "Next" leaves the caret in the box: a tap that took the focus would close the keyboard and open it again.
  dialog.addEventListener("pointerdown", (event) => {
    if (event.target instanceof Element && event.target.closest("[data-pad-next]")) event.preventDefault();
  }, { signal });
  sheet.host.append(dialog);
  return dialog;
}

/**
 * Opens the writing panel on a line, or moves the open panel to another line ("Next", Enter). Call it from the tap
 * itself: iOS opens the keyboard only for a focus given inside a tap's handler.
 * @param row - the line to write; its answer is shown in the panel, caret at the end
 */
export function openPad(sheet: Sheet, row: HTMLElement): void {
  const dialog = sheet.pad?.isConnected === true ? sheet.pad : buildPad(sheet);
  sheet.pad = dialog;
  if (!dialog.open) {
    dialog.showModal();
    pushEntry(sheet);
  }
  sheet.padRow = row;
  const title = dialog.querySelector(".sheet-pad-title");
  const n = [...(row.parentElement?.children ?? [])].indexOf(row) + 1;
  if (title) title.textContent = `${sheet.t("round", { n: sheet.open + 1 })} · ${sheet.t("answerLabel", { n })}`;
  const text = dialog.querySelector("textarea");
  if (text === null) return;
  text.value = answerOf(row)?.value ?? "";
  fitAnswers(dialog);
  text.focus();
  text.setSelectionRange(text.value.length, text.value.length);
  row.scrollIntoView({ block: "nearest" });
}

/**
 * Lets Back close the panel and keep the tool, until the unmount. First steps off a panel entry left from before a
 * reload: nothing is open over it, so one Back would seem to do nothing.
 */
export function wirePad(sheet: Sheet): void {
  if (entryDepth() > 0) history.back();
  window.addEventListener("popstate", () => {
    if (sheet.pad?.open !== true || entryDepth() >= sheet.padEntry) return;
    sheet.padEntry = 0; // Back has taken the entry already
    sheet.pad.close();
  }, { signal: sheet.signal });
}
