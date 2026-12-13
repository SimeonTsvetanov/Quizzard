// The answer box of a line (view.ts draws it, mount.ts wires it) and of the phone's writing panel (pad.ts): a textarea
// that grows a line at a time. A one-line field showed about 14 letters of an answer on a 360 px phone (audit 2026-12-11
// F-15). An answer may hold line breaks (Moni 2026-12-13): Enter starts one in the writing panel, Shift+Enter in a line
// written in place, where Enter moves to the next answer (mount.ts). Where the browser cannot size a field to its text
// (`field-sizing`), its height is set here.

/** Whether the browser sizes an answer box to its text by itself (sheet.css `field-sizing: content`). */
const SIZES_ITSELF = typeof CSS !== "undefined" && CSS.supports("field-sizing", "content");

/**
 * Whether an input would put a line break into the box — also the Enter of an on-screen keyboard that sends no key event.
 * @param event - a `beforeinput` event
 */
export function isLineBreak(event: Pick<InputEvent, "inputType">): boolean {
  return /^insert(LineBreak|Paragraph)$/.test(event.inputType);
}

/** A touch screen, whose on-screen keyboard covers the list (Moni 2026-12-13). Not the width: a narrow desktop window has a real keyboard. */
const PAD_QUERY = "(pointer: coarse)";

/** The id of the one hidden "Opens the writing panel" (view.ts) that every line describes itself with on a touch screen. */
export const PAD_HINT_ID = "sheet-pad-hint";

/** Whether answers are written in the writing panel (pad.ts) instead of in their line ({@link PAD_QUERY}). */
export const usesPad = (): boolean => matchMedia(PAD_QUERY).matches;

/**
 * Makes a line's answer box open the writing panel — read-only, so a tap does not also open the keyboard over the list,
 * with a popup and a hint that says what it opens — or take the caret itself.
 * @param field - a line's answer box
 * @param isPad - whether answers are written in the panel ({@link usesPad})
 */
export function setOpensPad(field: HTMLTextAreaElement, isPad: boolean): void {
  field.readOnly = isPad;
  for (const [name, value] of [["aria-haspopup", "dialog"], ["aria-describedby", PAD_HINT_ID]] as const) {
    if (isPad) field.setAttribute(name, value);
    else field.removeAttribute(name);
  }
}

/**
 * Switches every line between the two ways of writing when the device does (a 2-in-1 folding its keyboard away), until
 * `signal` aborts.
 * @param root - the sheet's element; its lines are found at each change
 * @param onChange - what else follows the device ("Remove answers" exists only without the panel)
 */
export function followPointer(root: ParentNode, signal: AbortSignal, onChange: () => void): void {
  const query = matchMedia(PAD_QUERY);
  query.addEventListener("change", () => {
    for (const field of root.querySelectorAll<HTMLTextAreaElement>(".sheet-answer")) setOpensPad(field, query.matches);
    onChange();
  }, { signal });
}

/**
 * Fits every answer box under `root` to its text where the browser does not (after a redraw, at another width, while
 * typing), then marks each line whose answer is longer than the three lines the list shows (`data-more` on its row:
 * sheet.css ends it in "…"). The writing panel's box stops growing at its CSS `max-height` and scrolls.
 * @param root - the sheet's element, one line or the writing panel
 */
export function fitAnswers(root: ParentNode): void {
  const fields = [...root.querySelectorAll("textarea")];
  if (!SIZES_ITSELF) {
    for (const field of fields) {
      field.style.height = "auto";
      field.style.height = `${String(field.scrollHeight)}px`;
    }
  }
  // Read every box first, then write: a mark changes no box's size. A line being written in place shows all of
  // itself (no max-height), so its mark waits until the caret leaves it (mount.ts).
  const marks = fields.map((field) => ({ row: field.closest(".sheet-row"), isLong: field.scrollHeight > field.clientHeight + 1 }));
  for (const { row, isLong } of marks) row?.toggleAttribute("data-more", isLong);
}
