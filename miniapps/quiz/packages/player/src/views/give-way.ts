// What gives way on a crowded stage (Moni 2026-12-27: "text over text is wrong"): the questions come first. A view draws
// its texts smaller down to the stage's least size (`--qp-least`, styles/stage.css); when that is not enough, the parts
// around them step back one after the other, and only a stage with nothing left to give draws a text smaller still.
// Each step is a word of the view's `data-gives`; the styles say what it does (styles/special.css, the foot's own).

/** A step: its word, and the part of the view it takes room from — a view without that part passes over it. */
interface Give {
  readonly name: string;
  readonly part: string;
}

/** A layer under a view's content, put there by an extension (`data-foot`): who has answered, in a game with phones. */
const FOOT = ":scope > [data-foot]:not([hidden])";

/**
 * The steps in their order: a special round's picture smaller, then gone (the pyramid's own screen draws its pyramid
 * smaller together with the questions); the foot smaller, then its one line; the pyramid's rule.
 */
const GIVES: readonly Give[] = [
  { name: "art-small", part: ".quiz-slide-art" },
  { name: "art-none", part: ".quiz-slide-art, .qp-pyramid-figure" },
  { name: "foot-small", part: FOOT },
  { name: "foot-line", part: FOOT },
  { name: "rule-none", part: ".qp-pyramid-rule:not([data-solo-paper])" },
];

/**
 * Fits a view, letting as few parts of it as possible give way.
 * @param root - the view's root, in the page
 * @param fit - fits the texts beside the parts that are left and returns whether they are readable; `isLast` = nothing is
 *   left to give, so the texts must fit at any size
 */
export function giveWay(root: HTMLElement, fit: (isLast: boolean) => boolean): void {
  root.removeAttribute("data-gives");
  const gives = GIVES.filter(({ part }) => root.querySelector(part) !== null).map(({ name }) => name);
  for (let given = 0; given <= gives.length; given += 1) {
    if (given > 0) root.setAttribute("data-gives", gives.slice(0, given).join(" "));
    if (fit(given === gives.length)) return;
  }
}

/**
 * Returns the stage's least readable size where a view stands, in canvas px (`--qp-least`, a formula only CSS resolves).
 * @param root - the view's root, in the page
 */
export function leastSize(root: HTMLElement): number {
  root.style.setProperty("font-size", "var(--qp-least)");
  const size = parseFloat(getComputedStyle(root).fontSize);
  root.style.removeProperty("font-size");
  return Number.isFinite(size) ? size : 0;
}

/**
 * Returns how small a text may be drawn, against the size its layout gives it, and not be under a least size; 1 for a text
 * its layout already sets smaller.
 * @param least - the least size, in the text's own px
 * @param text - the text, in the page
 */
export function shareOf(least: number, text: Element): number {
  const size = parseFloat(getComputedStyle(text).fontSize);
  // A page that lays nothing out (a test's) knows no size: nothing to keep.
  return size > 0 ? Math.min(1, least / size) : 0.5;
}
