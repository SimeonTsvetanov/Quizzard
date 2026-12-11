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

/**
 * Fits a button's words now and every time its size changes; when a late font arrives (another font is another width),
 * every bar's words are fitted again. A page without `ResizeObserver` (a test's DOM) fits them once.
 * @param button - a bar button that shows its words
 */
export function keepWordsFitted(button: HTMLElement): void {
  fitWords(button);
  if (typeof ResizeObserver === "undefined") return;
  if (!observer) {
    observer = new ResizeObserver((entries) => { for (const entry of entries) if (entry.target instanceof HTMLElement) fitWords(entry.target); });
    const fonts = "fonts" in document ? document.fonts : null;
    fonts?.addEventListener("loadingdone", () => { for (const words of document.querySelectorAll<HTMLElement>("[data-words]")) fitWords(words); });
  }
  observer.observe(button);
}
