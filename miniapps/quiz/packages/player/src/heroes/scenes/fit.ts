// The fit of a view with heroes (heroes PLAN §3.4, 3.6): its heroes (or, on the board, its list and head) are drawn
// a step smaller (`--qh-fit` on the view's root, set by TS, read by the heroes' CSS) while anything of the view is
// lost, down to a smallest size. One loop for every screen with heroes, and the one test of a box that is too full.

/** A hair of a box past another (rounding, a letter's own overhang) is not a cut. */
export const SLACK = 1;

/**
 * Returns whether an element's content is taller than its box, by more than {@link SLACK}; `false` for no element.
 * @param element - an element in the page, or `null` when the view has none
 */
export function overflows(element: HTMLElement | null): boolean {
  return element !== null && element.scrollHeight > element.clientHeight + SLACK;
}

/**
 * Steps a view's `--qh-fit` down from 1 while `isCut()` says something is lost.
 * @param root - the view's root, in the page (a root without height, not laid out yet, is left alone)
 * @param isCut - whether anything is lost at the size set now
 * @param min - the smallest fit
 * @param step - the step down
 */
export function fitDown(root: HTMLElement, isCut: () => boolean, min: number, step: number): void {
  if (root.clientHeight === 0) return;
  root.style.setProperty("--qh-fit", "1");
  for (let fit = 1 - step; isCut() && fit >= min - 0.001; fit -= step) root.style.setProperty("--qh-fit", fit.toFixed(2));
}
