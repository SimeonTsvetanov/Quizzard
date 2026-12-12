// The sizes of a team's name and how it is drawn (views/name-fit.ts fits names with these): the smallest it may be drawn
// at, whether it is cut, drawn at a fit or at its normal size, and whole on hover.

/** The names of a list's rows: names too long take more lines there, the whole list's (`data-wrap`, styles/views.css). */
export const ROW_NAMES = ".qp-score-name,.qp-board-name,.qp-break-name,.qp-rest-name,.qp-tie-name,.qp-shoot-name";


/** The smallest a name is drawn at, against its normal size: smaller than its neighbours, still read from the room. */
export const NAME_FIT_MIN = 0.55;
/** How much smaller a name is drawn at each step of a fit. */
export const NAME_FIT_STEP = 0.05;
/** A field is never drawn below 16 px: a phone zooms into a smaller one when it gets the focus (design rule 6). */
export const FIELD_MIN_PX = 16;
/**
 * A list's names (the host enters points or picks a winner by them; the room reads the standings) are never drawn below
 * the stage's least readable size, about 13 real px (`--qp-touch` is 44 real px in the stage's own px; the host panel
 * is in real px): M-01c, DECISIONS 2026-12-01; for every list since the 2026-12-11 audit. A name too long even then
 * breaks inside its words (see name-fit.ts `fitTogether`). A podium's name starts at the stage's least size
 * (styles/final.css) and, shared by several teams, is drawn smaller to read whole.
 */
export const NAME_READ_PX = 13;
/** The same against `--qp-touch` (44 real px): the stage's `--qp-read` (styles/stage.css). */
export const READ_OF_TOUCH = 0.3;

/**
 * Whether a name's text reaches past its box (a hair of rounding is not a cut): past its end, or, for a name that may
 * take a few lines (a row's name on two lines, `data-wrap`; `line-clamp`: the tie screen's upright rows), past its last line.
 */
export function isCut(name: HTMLElement): boolean {
  if (name.scrollWidth > name.clientWidth) return true;
  if (name.scrollHeight <= name.clientHeight + 1) return false;
  // Two lines set close (line-height 1.05) let a letter's own overhang past the box: a quarter of a line is not a line.
  if (name.hasAttribute("data-wrap")) return name.scrollHeight - name.clientHeight > parseFloat(getComputedStyle(name).fontSize) / 4;
  return parseInt(getComputedStyle(name).getPropertyValue("-webkit-line-clamp"), 10) > 0;
}

/** The size a name is drawn at: `fit` × its normal size, which the head inside it gives back (styles/heads.css). */
export function drawAt(name: HTMLElement, size: number, fit: number): void {
  name.style.setProperty("font-size", `${(size * fit).toFixed(2)}px`);
  name.style.setProperty("--qp-name-fit", fit.toFixed(2));
}

/** Draws a name at its normal size. */
export function unfit(name: HTMLElement): void {
  name.style.removeProperty("font-size");
  name.style.removeProperty("--qp-name-fit");
}

/** A soft hyphen: where a word may break, showing a hyphen there only if it does (name-fit.ts `breakLongWords`). */
export const SOFT_HYPHEN = "\u00AD";

/** Draws a name at its normal size, on one line, whole, its words unbroken: the state every fit starts from. */
export function reset(name: HTMLElement): void {
  unfit(name);
  name.removeAttribute("data-wrap");
  for (const node of name.childNodes) if (node instanceof Text) node.data = node.data.replaceAll(SOFT_HYPHEN, "");
  showWhole(name, true);
}

/** The smallest fit of a name drawn at `size` px: {@link NAME_FIT_MIN}, a field's 16 px, a list's name's 13 real px. */
export function smallestFit(name: HTMLElement, size: number): number {
  if (name instanceof HTMLInputElement) return Math.max(NAME_FIT_MIN, FIELD_MIN_PX / size);
  if (!name.matches(ROW_NAMES)) return NAME_FIT_MIN;
  const touch = parseFloat(getComputedStyle(name).getPropertyValue("--qp-touch"));
  const least = touch > 0 ? touch * READ_OF_TOUCH : NAME_READ_PX;
  return Math.max(NAME_FIT_MIN, least / size);
}

/** A name still cut shows in full on hover (`title`); a field shows it as it is edited. */
export function showWhole(name: HTMLElement, isWhole: boolean): void {
  if (name instanceof HTMLInputElement) return;
  if (isWhole) name.removeAttribute("title");
  else name.title = name.textContent.trim();
}
