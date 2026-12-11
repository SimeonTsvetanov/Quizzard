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

/** How a view is drawn smaller: its smallest fit, the step down to it and the texts that must stay readable. */
export interface FitLimits {
  /** The smallest fit the view allows. */
  readonly min: number;
  /** The step from 1 down to `min`. */
  readonly step: number;
  /**
   * A selector of the texts never drawn below the stage's least readable size (`--qp-least`, styles/stage.css: about
   * 13 real px on a phone, 2026-12-11 audit D-08): the fit stops before them, and a list that still does not fit
   * scrolls (views/more-cue.ts). Without it, only `min` limits the fit.
   */
  readonly readable?: string;
}

/** The smallest fit at which every text matched by `readable` inside `root` keeps `--qp-least`; measured at fit 1. */
function readableMin(root: HTMLElement, { min, readable }: FitLimits): number {
  if (readable === undefined) return min;
  let least = min;
  for (const text of root.querySelectorAll(readable)) {
    const style = getComputedStyle(text);
    const floor = parseFloat(style.getPropertyValue("--qp-least"));
    const size = parseFloat(style.fontSize);
    if (floor > 0 && size > 0) least = Math.max(least, floor / size);
  }
  return Math.min(1, least);
}

/**
 * Steps a view's `--qh-fit` down from 1 while `isCut()` says something is lost.
 * @param root - the view's root, in the page (a root without height, not laid out yet, is left alone)
 * @param isCut - whether anything is lost at the size set now
 * @param limits - the smallest fit, the step down and the texts that must stay readable
 */
export function fitDown(root: HTMLElement, isCut: () => boolean, limits: FitLimits): void {
  if (root.clientHeight === 0) return;
  root.style.setProperty("--qh-fit", "1");
  const least = readableMin(root, limits);
  for (let fit = 1 - limits.step; isCut() && fit >= least - 0.001; fit -= limits.step) root.style.setProperty("--qh-fit", fit.toFixed(2));
}
