// A line of text edited in place (the quiz's name, a round's, an option of an answer): one line while it fits, growing to
// as many lines as the text needs — a long one is never hidden in a one-line box (UX review S7). It is a `<textarea>`
// that takes no line breaks: Enter ends the text (it is saved as it is typed), a pasted line break becomes a space.
import { h } from "./h.ts";

/** A device with a touch screen and no mouse or touchpad: Enter there is the on-screen keyboard's "Done". */
const TOUCH_ONLY = "(pointer: coarse) and (not (any-pointer: fine))";

/** Whether the person has only a touch screen: focusing a field would open its keyboard over half the page. */
export function isTouchOnly(): boolean {
  return matchMedia(TOUCH_ONLY).matches;
}

/** Inputs of {@link nameField}. */
export interface NameFieldOptions {
  readonly value: string;
  /** Longest name, in characters. */
  readonly max: number;
  readonly label: string;
  readonly placeholder?: string;
  /** More attributes, e.g. `data-*` hooks. */
  readonly props?: Readonly<Record<string, string>>;
  /** Its look; a name's when left out. */
  readonly look?: string;
  /** What Enter does instead of ending the text, e.g. going on to the next field; not asked for Ctrl or ⌘ + Enter, which is the form's. */
  readonly onEnter?: () => void;
  readonly onInput: (value: string) => void;
}

/**
 * A name takes no line breaks: a pasted break becomes a space; `fit` runs before the listener. Enter keeps the focus in
 * the field where there is a keyboard — leaving it put the focus on the page itself, and the next Tab started from the
 * top (audit 2026-12-11, A-03) — and on a touch screen alone it closes the on-screen keyboard, as its "Done" says.
 */
function takeOneLine(field: HTMLTextAreaElement, { onInput, onEnter }: Pick<NameFieldOptions, "onInput" | "onEnter">, fit: () => void): void {
  field.addEventListener("input", () => {
    if (/[\r\n]/.test(field.value)) field.value = field.value.replace(/\s*[\r\n]+\s*/g, " ");
    fit();
    onInput(field.value);
  });
  field.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing) return;
    if (onEnter && (event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    if (onEnter) onEnter();
    else if (isTouchOnly()) field.blur();
  });
}

/**
 * Draws a name field that grows with its text.
 * @param options - the name, its limit, its label and the listener
 */
export function nameField(options: NameFieldOptions): HTMLTextAreaElement {
  const field = h("textarea", { class: options.look ?? "quiz-title-input", rows: "1", maxlength: String(options.max), autocomplete: "off", enterkeyhint: "done", "aria-label": options.label, ...(options.placeholder === undefined ? {} : { placeholder: options.placeholder }), ...options.props });
  field.value = options.value;
  // The browser sizes the field to its text by itself (base.css `field-sizing`), also when the text's size changes.
  if (typeof CSS !== "undefined" && CSS.supports("field-sizing", "content")) {
    takeOneLine(field, options, () => undefined);
    return field;
  }
  const fit = (): void => {
    if (!field.isConnected) return;
    field.style.height = "auto";
    field.style.height = `${String(field.scrollHeight)}px`;
  };
  takeOneLine(field, options, fit);
  // Its height follows its width too (a turn of the phone, the pane next to it): measured once it is
  // on the page and again only when the width changed — never in answer to its own new height.
  let width = -1;
  new ResizeObserver(() => {
    if (field.clientWidth === width) return;
    width = field.clientWidth;
    // In the next frame: a size changed inside the observer's own callback is reported by the browser as an error.
    requestAnimationFrame(fit);
  }).observe(field);
  // The display font may land after the field was measured in the fallback one — whenever a font
  // finishes loading its lines are counted again, for as long as the field is on the page.
  const fonts = document.fonts as FontFaceSet | undefined;
  const refit = (): void => {
    if (field.isConnected || width === -1) fit();
    else fonts?.removeEventListener("loadingdone", refit);
  };
  fonts?.addEventListener("loadingdone", refit);
  void fonts?.ready.then(fit);
  return field;
}
