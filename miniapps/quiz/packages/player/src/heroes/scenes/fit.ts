// The fit of a view with heroes (heroes PLAN §3.4, 3.6): its heroes (or, on the board, its list and head) are drawn
// a step smaller (`--qh-fit` on the view's root, set by TS, read by the heroes' CSS) while anything of the view is
// lost, down to a smallest size; then, with nothing lost, the heroes grow (`--qh-grow`) into the room the texts leave
// (Moni 2026-12-18: the heroes are the accent). One loop for every screen with heroes, and the one test of a box that
// is too full.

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

/** A step of a view's heroes' growth (`--qh-grow`): what one try adds to their least size. */
const GROW_STEP = 0.05;

/**
 * Puts a view's heroes back at their least size (`--qh-grow` 1): the view then fits its own texts as if they were
 * never grown (Moni 2026-12-18: the heroes take the room the texts leave, never room the texts need).
 * @param root - the view's root
 */
export function growReset(root: HTMLElement): void {
  root.style.setProperty("--qh-grow", "1");
}

/**
 * Grows a view's heroes (`--qh-grow` on its root, read by the heroes' CSS) to the largest step up to `max` at which
 * `isCut()` still says nothing is lost: the room the texts leave goes to the heroes. A view already cut at the least
 * size keeps it. Being cut grows with the heroes, so a halving search finds the step in a few layouts.
 * @param root - the view's root, in the page
 * @param isCut - whether anything is lost at the size set now
 * @param max - the largest growth, against the least size
 */
export function growUp(root: HTMLElement, isCut: () => boolean, max: number): void {
  growReset(root);
  if (root.clientHeight === 0 || isCut()) return;
  const set = (steps: number): void => { root.style.setProperty("--qh-grow", (1 + steps * GROW_STEP).toFixed(2)); };
  let fits = 0;
  let cut = Math.round((max - 1) / GROW_STEP) + 1;
  while (cut - fits > 1) {
    const middle = Math.floor((fits + cut) / 2);
    set(middle);
    if (isCut()) cut = middle;
    else fits = middle;
  }
  set(fits);
}
