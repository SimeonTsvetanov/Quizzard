// The answer box of a line (view.ts draws it, mount.ts wires it) and of the phone's writing panel (pad.ts): a textarea
// that grows a line at a time and takes no line breaks — Enter moves to the next answer. A one-line field showed about
// 14 letters of an answer on a 360 px phone (audit 2026-12-11 F-15). Where the browser cannot size a field to its text
// (`field-sizing`), its height is set here.

/** Whether the browser sizes an answer box to its text by itself (sheet.css `field-sizing: content`). */
const SIZES_ITSELF = typeof CSS !== "undefined" && CSS.supports("field-sizing", "content");

/**
 * Returns an answer on one line: a pasted line break, with the spaces around it, becomes one space.
 * @param text - the box's text
 */
export function oneLine(text: string): string {
  return text.replace(/[^\S\r\n]*[\r\n]+\s*/g, " ");
}

/**
 * Whether an input would put a line break into the box — the Enter of an on-screen keyboard that sends no key event.
 * @param event - a `beforeinput` event
 */
export function isLineBreak(event: Pick<InputEvent, "inputType">): boolean {
  return /^insert(LineBreak|Paragraph)$/.test(event.inputType);
}

/**
 * Whether answers are written in the writing panel (pad.ts) instead of in their line: a touch screen, whose on-screen
 * keyboard covers the list (Moni 2026-12-13). Not the width: a narrow desktop window has a real keyboard.
 */
export const usesPad = (): boolean => matchMedia("(pointer: coarse)").matches;

/**
 * Fits every answer box under `root` to its text where the browser does not (after a redraw, at another width, while
 * typing); where it does, nothing happens. The writing panel's box stops growing at its CSS `max-height` and scrolls.
 * @param root - the sheet's element, one line or the writing panel
 */
export function fitAnswers(root: ParentNode): void {
  if (SIZES_ITSELF) return;
  for (const field of root.querySelectorAll("textarea")) {
    field.style.height = "auto";
    field.style.height = `${String(field.scrollHeight)}px`;
  }
}
