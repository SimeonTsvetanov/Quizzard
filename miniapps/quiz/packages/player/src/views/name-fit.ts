// A team's name on one line is drawn smaller, step by step, until it fits its place (Moni's release 0.43.0, TB-11):
// a default hero name ("Resident (12)"; an old save's "Big Quizzard (12)", DECISIONS 2026-12-01) must read in full on
// every screen, and two numbered teams must never look alike. Only a name longer than that even at the smallest size keeps its "…" at its normal size (a name the
// host typed, up to its 40 characters; its `title` gives it whole). Its hero's head inside the name keeps its size (`--qp-name-fit`,
// styles/heads.css). Called after a view's or a break's own fit (ui/screen-slot.ts, ui/curtain.ts), so a name
// never makes anything taller; a field in the teams list is fitted again when its name changes.
import { markMore } from "./more-cue.ts";

/** Every place where a team's name stands on one line and ends in "…" (or a field cut at its end) when too long. */
const ONE_LINE_NAMES = [
  ".qp-team-field", ".qp-team-name", ".qp-score-name", ".qp-board-name", ".qp-break-name", ".qp-podium-name",
  ".qp-rest-name", ".qp-tie-name", ".qp-shoot-name", ".qp-shoot-track-name", ".qh-tag",
].join(", ");

/** The smallest a name is drawn at, against its normal size: smaller than its neighbours, still read from the room. */
const NAME_FIT_MIN = 0.55;
const NAME_FIT_STEP = 0.05;
/** A field is never drawn below 16 px: a phone zooms into a smaller one when it gets the focus (design rule 6). */
const FIELD_MIN_PX = 16;
/**
 * Names the host must read to enter points or pick a winner (score entry, the tiebreak's rows, the tie screen) are never
 * drawn below the stage's least readable size, about 13 real px (`--qp-touch` is 44 real px in the stage's own px;
 * the host panel is in real px). A name too long even then ends in "…" or, where its place lets it, takes a second line
 * (M-01c, DECISIONS 2026-12-01).
 */
const READ_NAMES = ".qp-score-name, .qp-shoot-name, .qp-tie-name";
const NAME_READ_PX = 13;
/** The same against `--qp-touch` (44 real px): the stage's `--qp-read` (styles/stage.css). */
const READ_OF_TOUCH = 0.3;

/**
 * Whether a name's text reaches past its box (a hair of rounding is not a cut): past its end, or, for a name that may
 * take a few lines (`line-clamp`: the tie screen's upright rows, styles/board.css), past its last line.
 */
function isCut(name: HTMLElement): boolean {
  if (name.scrollWidth > name.clientWidth) return true;
  return name.scrollHeight > name.clientHeight + 1 && parseInt(getComputedStyle(name).getPropertyValue("-webkit-line-clamp"), 10) > 0;
}

/** The size a name is drawn at: `fit` × its normal size, which the head inside it gives back (styles/heads.css). */
function drawAt(name: HTMLElement, size: number, fit: number): void {
  name.style.setProperty("font-size", `${(size * fit).toFixed(2)}px`);
  name.style.setProperty("--qp-name-fit", fit.toFixed(2));
}

/** The smallest fit of a name drawn at `size` px: {@link NAME_FIT_MIN}, a field's 16 px, a read name's 13 real px. */
function smallestFit(name: HTMLElement, size: number): number {
  if (name instanceof HTMLInputElement) return Math.max(NAME_FIT_MIN, FIELD_MIN_PX / size);
  if (!name.matches(READ_NAMES)) return NAME_FIT_MIN;
  const touch = parseFloat(getComputedStyle(name).getPropertyValue("--qp-touch"));
  const least = touch > 0 ? touch * READ_OF_TOUCH : NAME_READ_PX;
  return Math.max(NAME_FIT_MIN, least / size);
}

/** A name still cut shows in full on hover (`title`); a field shows it as it is edited. */
function showWhole(name: HTMLElement, isWhole: boolean): void {
  if (name instanceof HTMLInputElement) return;
  if (isWhole) name.removeAttribute("title");
  else name.title = name.textContent.trim();
}

/**
 * Draws one name smaller until it fits its box; a name too long even at the smallest size (a field: never below
 * 16 px) is drawn as the stylesheet sets it, cut with "…" (a field: at its end). A name without a box yet is left alone.
 * @param name - a name's element (or field), in the page
 */
export function fitName(name: HTMLElement): void {
  name.style.removeProperty("font-size");
  name.style.removeProperty("--qp-name-fit");
  showWhole(name, true);
  if (name.clientWidth === 0 || !isCut(name)) return;
  const size = parseFloat(getComputedStyle(name).fontSize);
  const smallest = smallestFit(name, size);
  // The text shrinks about as its size: start near the fit the widths ask for, then step down to the first that fits.
  const first = Math.floor((name.clientWidth / name.scrollWidth) / NAME_FIT_STEP) * NAME_FIT_STEP;
  for (let fit = Math.min(1 - NAME_FIT_STEP, first); fit >= smallest - 0.001; fit -= NAME_FIT_STEP) {
    drawAt(name, size, fit);
    if (!isCut(name)) return;
  }
  name.style.removeProperty("font-size");
  name.style.removeProperty("--qp-name-fit");
  showWhole(name, false);
}

/**
 * Fits every one-line team name inside a part of the page (see {@link fitName}).
 * @param root - a view, the break's curtain or the host panel's controls
 */
export function fitNames(root: ParentNode): void {
  for (const name of root.querySelectorAll<HTMLElement>(ONE_LINE_NAMES)) fitName(name);
  markMore(root);
}
