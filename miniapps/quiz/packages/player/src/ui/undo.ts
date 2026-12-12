// "Scores cleared · Undo": a strip over the control bar for the one thing in the player that is done
// at once and may be regretted. It stays five seconds — longer while the pointer or the focus is on
// it — and goes at once when the host taps anywhere else, like the app's own notes
// (Moni 2026-11-25: the notes stood far too long). Announced politely. One offer at a time. It never stands
// over a control: where it would (after a skip, "Play the tiebreak questions" on an upright phone, check of
// 0.45.1), it goes to the top of the window instead — and where it would cover a control or the slide's top line there
// too (a phone: the counter, the timer and the points; E-07 of the 2026-12-11 audit), the stage steps down below it
// while it stands. On the tie and tiebreak screens it has a place of its own at the top: their heading steps down below
// it (styles/confirm.css) and their list, which scrolls, gives the room — the names keep their size.
import { h } from "../render/h.ts";
import { markMore } from "../views/more-cue.ts";

/** How long an offer stays. */
export const UNDO_MS = 5000;
/** A tap this soon after the offer appeared is the end of the gesture that caused it: it does not take the offer away. */
const GRACE_MS = 400;
/** What a person presses or types in. */
const CONTROLS = "button, input, select, textarea, a[href], [tabindex]:not([tabindex='-1'])";

/**
 * What must stay readable at the top of a question: the slide's top line (the counter, the timer, the points). A view's
 * heading may stand under the strip for its seconds: stepping the stage down there draws the whole view smaller and
 * fits it again (a tie screen of twelve teams on a phone on its side) — more lost than the heading's five seconds.
 */
const HEADS = `${CONTROLS}, .quiz-slide-top`;

/** `true` when `strip` covers one of `what` in the player it stands in (one that is drawn and enabled). */
function covers(strip: HTMLElement, what: string): boolean {
  const box = strip.getBoundingClientRect();
  const controls = strip.parentElement?.querySelectorAll<HTMLElement>(what) ?? [];
  return [...controls].some((control) => {
    if (strip.contains(control) || control.matches(":disabled") || !control.checkVisibility({ visibilityProperty: true })) return false;
    const other = control.getBoundingClientRect();
    return other.width > 0 && box.left < other.right && other.left < box.right && box.top < other.bottom && other.top < box.bottom;
  });
}

/**
 * Stands the strip over the control bar; at the top where it would cover a control there; and where it would cover a
 * control or the slide's top line at the top too, at the top with the stage stepped down below it (`data-at="push"`,
 * styles/confirm.css). Each check measures the stage as it is without the step: placed again, it steps down again.
 */
function place(strip: HTMLElement): void {
  if (strip.hidden) return;
  strip.removeAttribute("data-at");
  if (covers(strip, CONTROLS)) {
    strip.setAttribute("data-at", "top");
    if (covers(strip, HEADS)) strip.setAttribute("data-at", "push");
  }
  relist(strip);
}

/** A heading that stepped down (or back) made a list shorter (or longer): its "more below" fade follows. */
function relist(strip: HTMLElement): void {
  if (strip.parentElement) markMore(strip.parentElement);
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
    relist(element);
  };
  /** A tap anywhere but on the strip takes the offer away (a key does not: S to look at the scores, then Undo, still works). */
  const listenOutside = (): void => {
    outside.abort();
    outside = new AbortController();
    const away = (event: Event): void => {
      if (performance.now() - shownAt < GRACE_MS || (event.target instanceof Node && element.contains(event.target))) return;
      // It leaves when the tap ends, not when the finger lands: the place it gave back (a heading or the stage stepped
      // down) moves the screen, and a press that starts on a control must end on it (P3: + on the tie screen hit Winner).
      for (const end of ["click", "pointercancel"]) document.addEventListener(end, clear, { capture: true, once: true, signal: outside.signal });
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
