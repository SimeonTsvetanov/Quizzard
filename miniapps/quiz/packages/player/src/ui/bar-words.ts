// A bar button's words never show cut ("N…"): where they do not fit the button at this window size, in this
// language, the button shows its mark alone and keeps the words as its name (`aria-label`, its tooltip) — Moni's rule
// of 2026-12-11 (LEARNINGS, DECISIONS). Used by ui/bar.ts for every button that shows its words.

/** The most lines a button's words may take: two keep a 44 px button 44 px high ("Покажи отговора" on a phone). */
export const WORDS_MAX_LINES = 2;

/**
 * Whether a button's words can be read whole: no word runs past the box and the text takes no more than
 * {@link WORDS_MAX_LINES} lines. A box with no width (not laid out yet) fits: nothing is decided before it is drawn.
 * @param box - the words as drawn: their box's width, the width and height their text needs
 * @param lineHeight - the height of one line of the words
 */
export function wordsFit(box: Pick<Element, "clientWidth" | "scrollWidth" | "scrollHeight">, lineHeight: number): boolean {
  if (box.clientWidth <= 0) return true;
  // Half a pixel is rounding, not a cut letter.
  if (box.scrollWidth > box.clientWidth + 0.5) return false;
  return !(lineHeight > 0) || Math.round(box.scrollHeight / lineHeight) <= WORDS_MAX_LINES;
}

/**
 * Shows a button's words when they fit it, else its mark alone (`data-mark-only`, styles/chrome.css). The words are
 * drawn for the measure and hidden again in the same frame, so nothing of it is painted.
 * @param button - a bar button that shows its words (`data-words`)
 */
export function fitWords(button: HTMLElement): void {
  const words = button.querySelector<HTMLElement>(".qp-bar-words");
  button.removeAttribute("data-mark-only");
  if (words === null || !button.hasAttribute("data-words")) return;
  button.toggleAttribute("data-mark-only", !wordsFit(words, parseFloat(getComputedStyle(words).lineHeight)));
}

let observer: ResizeObserver | null = null;

/** Fits each button whose size changed; one taken off the page is let go (code review 2026-12-12: the buttons held the game). */
function onResize(entries: readonly ResizeObserverEntry[]): void {
  for (const { target } of entries) {
    if (!target.isConnected) observer?.unobserve(target);
    else if (target instanceof HTMLElement) fitWords(target);
  }
}

/**
 * Fits a button's words now and every time its size changes (the fonts are in the page, `font-display: block`: none
 * arrives late), until {@link releaseWords} or until it leaves the page. A page without `ResizeObserver` (a test's DOM)
 * fits them once.
 * @param button - a bar button that shows its words
 */
export function keepWordsFitted(button: HTMLElement): void {
  fitWords(button);
  if (typeof ResizeObserver === "undefined") return;
  observer ??= new ResizeObserver(onResize);
  observer.observe(button);
}

/**
 * Stops fitting the words of every button inside an element: the player, its host panel or a view is taken down. The
 * observer no longer holds them, so neither their click handlers nor the game behind those stay in memory.
 * @param root - what is taken down
 */
export function releaseWords(root: ParentNode): void {
  if (observer === null) return;
  for (const button of root.querySelectorAll("[data-words]")) observer.unobserve(button);
}
