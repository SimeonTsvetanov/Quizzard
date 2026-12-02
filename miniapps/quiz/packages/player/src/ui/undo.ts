// "Scores cleared · Undo": a strip over the control bar for the one thing in the player that is done
// at once and may be regretted. It stays five seconds — longer while the pointer or the focus is on
// it — and goes at once when the host taps anywhere else, like the app's own notes
// (Moni 2026-11-25: the notes stood far too long). Announced politely. One offer at a time. It never stands
// over a control: where it would (after a skip, "Play the tiebreak questions" on an upright phone, check of
// 0.45.1), it goes to the top of the window instead.
import { h } from "../render/h.ts";

/** How long an offer stays. */
export const UNDO_MS = 5000;
/** A tap this soon after the offer appeared is the end of the gesture that caused it: it does not take the offer away. */
const GRACE_MS = 400;
/** What a person presses or types in. */
const CONTROLS = "button, input, select, textarea, a[href], [tabindex]:not([tabindex='-1'])";

/** `true` when `strip` covers a control of the player it stands in (one that is drawn and enabled). */
function coversControl(strip: HTMLElement): boolean {
  const box = strip.getBoundingClientRect();
  const controls = strip.parentElement?.querySelectorAll<HTMLElement>(CONTROLS) ?? [];
  return [...controls].some((control) => {
    if (strip.contains(control) || control.matches(":disabled") || !control.checkVisibility({ visibilityProperty: true })) return false;
    const other = control.getBoundingClientRect();
    return other.width > 0 && box.left < other.right && other.left < box.right && box.top < other.bottom && other.top < box.bottom;
  });
}

/** Stands the strip over the control bar, or at the top when it would cover a control there (and covers none at the top). */
function place(strip: HTMLElement): void {
  if (strip.hidden) return;
  strip.removeAttribute("data-at");
  if (!coversControl(strip)) return;
  strip.setAttribute("data-at", "top");
  if (coversControl(strip)) strip.removeAttribute("data-at");
}

/** The strip and how to use it. */
export interface UndoStrip {
  readonly element: HTMLElement;
  /** Shows a message with the Undo button; `run` is called once if it is pressed in time. */
  /** `label` = the button's word for this offer, when it is not an Undo. */
  offer(message: string, run: () => void, label?: string): void;
  /** Takes the offer away (the player closes). */
  clear(): void;
}

/**
 * Creates the strip.
 * @param undoLabel - the button's word
 */
export function createUndoStrip(undoLabel: string): UndoStrip {
  const words = h("span", { class: "qp-undo-words" });
  const button = h("button", { type: "button", class: "qp-undo-button", "data-undo": "" }, undoLabel);
  const element = h("div", { class: "qp-undo", role: "status", "data-undo-strip": "" }, words, button);
  element.hidden = true;
  let timer = 0;
  let shownAt = 0;
  let pending: (() => void) | null = null;
  let outside = new AbortController();
  const clear = (): void => {
    window.clearTimeout(timer);
    outside.abort();
    pending = null;
    element.hidden = true;
  };
  /** A tap anywhere but on the strip takes the offer away (a key does not: S to look at the scores, then Undo, still works). */
  const listenOutside = (): void => {
    outside.abort();
    outside = new AbortController();
    const away = (event: Event): void => {
      if (performance.now() - shownAt < GRACE_MS || (event.target instanceof Node && element.contains(event.target))) return;
      clear();
    };
    document.addEventListener("pointerdown", away, { capture: true, signal: outside.signal });
    // The screen under it may still be coming in: placed again when an entrance ends, and when the window changes.
    element.parentElement?.addEventListener("animationend", () => { place(element); }, { signal: outside.signal });
    window.addEventListener("resize", () => { place(element); }, { signal: outside.signal });
    requestAnimationFrame(() => { place(element); });
  };
  const wait = (): void => {
    window.clearTimeout(timer);
    timer = window.setTimeout(clear, UNDO_MS);
  };
  button.addEventListener("click", () => {
    const run = pending;
    clear();
    run?.();
  });
  // Reaching for it never loses it (WCAG 2.2.1).
  for (const name of ["pointerenter", "focusin"]) element.addEventListener(name, () => { window.clearTimeout(timer); });
  for (const name of ["pointerleave", "focusout"]) element.addEventListener(name, () => { if (pending) wait(); });
  return {
    element,
    offer(message, run, label) {
      words.textContent = message;
      button.textContent = label ?? undoLabel;
      pending = run;
      element.hidden = false;
      shownAt = performance.now();
      listenOutside();
      wait();
    },
    clear,
  };
}
