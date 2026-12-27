// How the middle and the right column are brought up to date (WORKSPACE.md §7): a pane is of one question or one round for
// as long as that is selected, and is drawn anew only when what it shows was changed from outside — an assistant, a
// downloaded file, Undo, a menu. An edit made in the pane itself is already on show. A redraw never takes a text field from
// under the person: while one of the pane's own has the focus it waits until that is left, unless it was asked to focus.
import { focusHook } from "./focus-hook.ts";

/** The middle and the right column of what is selected. */
export interface Pane {
  readonly middle: HTMLElement;
  readonly side: HTMLElement;
  /**
   * Draws the pane anew when what it shows changed.
   * @param isAsked - the caller focuses something in it next, so it does not wait for a text field to be left
   */
  readonly update: (isAsked: boolean) => void;
  /** After any edit: what the pane says about the whole quiz follows (its foot button), nothing is drawn anew. */
  readonly follow: () => void;
  /** Goes on, as the button at its foot does (Ctrl/Cmd+Enter). */
  readonly go: () => void;
  /** Stops what the pane started (a clip), before another one takes its place. */
  readonly stop: () => void;
}

/** What {@link createRefresh} keeps up to date. */
export interface RefreshOptions {
  /** The elements the pane is drawn in; their scroll is kept over a redraw. */
  readonly boxes: readonly HTMLElement[];
  readonly signal: AbortSignal;
  /** Everything the pane shows, by reference: parts of the quiz are new objects once they change. */
  readonly snapshot: () => readonly unknown[];
  readonly draw: () => void;
}

/** Keeps a pane up to date with what it shows. */
export interface Refresh {
  readonly update: (isAsked: boolean) => void;
  /** The pane's own edit is on show already: what it shows now is what was drawn. */
  readonly seen: () => void;
}

/** While a finger or the mouse is down, how often it is asked whether it still is, in ms. */
const PRESS_CHECK_MS = 50;

const isSame = (a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((value, index) => Object.is(value, b[index]));

/**
 * Tells whether the person is in a text field.
 * @param boxes - where the field would be
 */
export function isTyping(boxes: readonly HTMLElement[]): boolean {
  const at = document.activeElement;
  const isText = at instanceof HTMLTextAreaElement || (at instanceof HTMLInputElement && !["checkbox", "radio", "file"].includes(at.type));
  return isText && boxes.some((box) => box.contains(at));
}

/** The parts of the boxes that scroll. */
function scrollers(boxes: readonly HTMLElement[]): HTMLElement[] {
  return boxes.flatMap((box) => [box, ...box.querySelectorAll<HTMLElement>("[data-scroller]")]);
}

/**
 * Draws a pane and returns how it is kept up to date.
 * @param options - its elements, what it shows and how it is drawn
 */
export function createRefresh({ boxes, signal, snapshot, draw }: RefreshOptions): Refresh {
  let drawn = snapshot();
  let isWaiting = false;
  let isPressed = false;
  document.addEventListener("pointerdown", () => { isPressed = true; }, { signal, capture: true });
  for (const name of ["pointerup", "pointercancel"]) document.addEventListener(name, () => { isPressed = false; }, { signal, capture: true });
  const redraw = (): void => {
    const hooks = boxes.map((box) => ({ box, hook: focusHook(box) }));
    const tops = scrollers(boxes).map((one) => one.scrollTop);
    draw();
    drawn = snapshot();
    scrollers(boxes).forEach((one, index) => { one.scrollTop = tops[index] ?? 0; });
    for (const { box, hook } of hooks) if (hook !== null) box.querySelector<HTMLElement>(hook)?.focus({ preventScroll: true });
  };
  const update = (isAsked: boolean): void => {
    if (isSame(snapshot(), drawn)) return;
    if (isAsked || !isTyping(boxes)) {
      redraw();
      return;
    }
    if (isWaiting) return;
    isWaiting = true;
    // One task after the field is left, and after the press that left it: its click acts on what the person saw.
    const settle = (): void => {
      if (isPressed) {
        setTimeout(settle, PRESS_CHECK_MS);
        return;
      }
      isWaiting = false;
      if (!signal.aborted) update(false);
    };
    document.addEventListener("focusout", () => { setTimeout(settle, 0); }, { once: true, signal });
  };
  draw();
  return { update, seen: () => { if (!isWaiting) drawn = snapshot(); } };
}
