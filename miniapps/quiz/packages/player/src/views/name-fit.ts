// A team's name must read in full on every screen of the player (Moni's release 0.43.0, TB-11; the 2026-12-11 audit
// C-01): a default hero name ("Resident (12)"; an old save's "Big Quizzard (12)", DECISIONS 2026-12-01) and a host's
// 40-character name alike. In a list of teams (score entry, the board, the tiebreak's rows, the tie screen, the places
// under the podium, a break's standings) a name too long for its line first takes a second line at its size; only when
// two lines are not enough are all the list's names drawn smaller together — one size for the whole list, so no row
// looks different — down to the stage's least readable size. A place with room for one line only (a field, a podium
// shared by several teams, a hero's name tag) draws its name smaller on its own. Only a name longer than that even at
// the smallest size ends in "…" (its `title` gives it whole). Its hero's head inside the name keeps its size
// (`--qp-name-fit`, styles/heads.css). Called after a view's or a break's own fit (ui/screen-slot.ts, ui/curtain.ts), so
// a name never makes anything taller than its row allows; a name is fitted again when it changes.
import { markMore } from "./more-cue.ts";

/** Every place where a team's name stands on one line and ends in "…" (or a field cut at its end) when too long. */
const ONE_LINE_NAMES = [
  ".qp-team-field", ".qp-team-name", ".qp-score-name", ".qp-board-name", ".qp-break-name", ".qp-podium-name",
  ".qp-rest-name", ".qp-tie-name", ".qp-shoot-name", ".qp-shoot-track-name", ".qh-tag",
].join(", ");
/** The names of a list's rows: a name too long takes a second line there (`data-wrap`, styles/views.css). */
const ROW_NAMES = ".qp-score-name, .qp-board-name, .qp-break-name, .qp-rest-name, .qp-tie-name, .qp-shoot-name, .qp-shoot-track-name";

/** The smallest a name is drawn at, against its normal size: smaller than its neighbours, still read from the room. */
const NAME_FIT_MIN = 0.55;
const NAME_FIT_STEP = 0.05;
/** A field is never drawn below 16 px: a phone zooms into a smaller one when it gets the focus (design rule 6). */
const FIELD_MIN_PX = 16;
/**
 * Names the host must read to enter points or pick a winner (score entry, the tiebreak's rows, the tie screen) are never
 * drawn below the stage's least readable size, about 13 real px (`--qp-touch` is 44 real px in the stage's own px;
 * the host panel is in real px). A name too long even then ends in "…" (M-01c, DECISIONS 2026-12-01).
 */
const READ_NAMES = ".qp-score-name, .qp-shoot-name, .qp-tie-name";
const NAME_READ_PX = 13;
/** The same against `--qp-touch` (44 real px): the stage's `--qp-read` (styles/stage.css). */
const READ_OF_TOUCH = 0.3;

/**
 * Whether a name's text reaches past its box (a hair of rounding is not a cut): past its end, or, for a name that may
 * take a few lines (a row's name on two lines, `data-wrap`; `line-clamp`: the tie screen's upright rows), past its last line.
 */
function isCut(name: HTMLElement): boolean {
  if (name.scrollWidth > name.clientWidth) return true;
  if (name.scrollHeight <= name.clientHeight + 1) return false;
  // Two lines set close (line-height 1.05) let a letter's own overhang past the box: a quarter of a line is not a line.
  if (name.hasAttribute("data-wrap")) return name.scrollHeight - name.clientHeight > parseFloat(getComputedStyle(name).fontSize) / 4;
  return parseInt(getComputedStyle(name).getPropertyValue("-webkit-line-clamp"), 10) > 0;
}

/** The size a name is drawn at: `fit` × its normal size, which the head inside it gives back (styles/heads.css). */
function drawAt(name: HTMLElement, size: number, fit: number): void {
  name.style.setProperty("font-size", `${(size * fit).toFixed(2)}px`);
  name.style.setProperty("--qp-name-fit", fit.toFixed(2));
}

/** Draws a name at its normal size. */
function unfit(name: HTMLElement): void {
  name.style.removeProperty("font-size");
  name.style.removeProperty("--qp-name-fit");
}

/** Draws a name at its normal size, on one line, whole: the state every fit starts from. */
function reset(name: HTMLElement): void {
  unfit(name);
  name.removeAttribute("data-wrap");
  showWhole(name, true);
}

/** The smallest fit of a name drawn at `size` px: {@link NAME_FIT_MIN}, a field's 16 px, the stage's least size, a read name's 13 real px. */
function smallestFit(name: HTMLElement, size: number): number {
  if (name instanceof HTMLInputElement) return Math.max(NAME_FIT_MIN, FIELD_MIN_PX / size);
  const style = getComputedStyle(name);
  // A name on its own (a podium's, a hero's tag) is never drawn below the stage's least size (`--qp-least`,
  // styles/stage.css; D-08); a list's names may be, to the host's least readable size, so long names read whole (C-01).
  const stage = name.matches(ROW_NAMES) ? 0 : parseFloat(style.getPropertyValue("--qp-least"));
  if (stage > 0) return Math.max(NAME_FIT_MIN, stage / size);
  if (!name.matches(READ_NAMES)) return NAME_FIT_MIN;
  const touch = parseFloat(style.getPropertyValue("--qp-touch"));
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
 * A row's name is fitted with the other names of its list (see {@link fitTogether}).
 * @param name - a name's element (or field), in the page
 */
export function fitName(name: HTMLElement): void {
  if (name.matches(ROW_NAMES)) {
    const list = name.closest("ol, ul");
    fitTogether(list === null ? [name] : [...list.querySelectorAll<HTMLElement>(ROW_NAMES)]);
    return;
  }
  reset(name);
  if (name.clientWidth === 0 || !isCut(name)) return;
  const size = parseFloat(getComputedStyle(name).fontSize);
  const smallest = smallestFit(name, size);
  // The text shrinks about as its size: start near the fit the widths ask for, then step down to the first that fits.
  const first = Math.floor((name.clientWidth / name.scrollWidth) / NAME_FIT_STEP) * NAME_FIT_STEP;
  for (let fit = Math.min(1 - NAME_FIT_STEP, first); fit >= smallest - 0.001; fit -= NAME_FIT_STEP) {
    drawAt(name, size, fit);
    if (!isCut(name)) return;
  }
  reset(name);
  showWhole(name, false);
}

/**
 * Fits the names of one list of teams together: each too long for its line takes a second one; while any is still cut,
 * every name of the list is drawn a step smaller, all at one size, down to the smallest the list allows (its most
 * demanding name's, see {@link smallestFit}). When even that leaves a name cut, the list keeps its normal size — a
 * smaller one would help nobody — and that name ends in "…" with its `title`.
 * @param names - the names of one list's rows, in the page
 */
export function fitTogether(names: readonly HTMLElement[]): void {
  for (const name of names) reset(name);
  const laidOut = names.filter((name) => name.clientWidth > 0);
  const long = laidOut.filter(isCut);
  if (long.length === 0) return;
  for (const name of long) name.setAttribute("data-wrap", "");
  if (!laidOut.some(isCut)) return;
  const sizes = new Map(laidOut.map((name) => [name, parseFloat(getComputedStyle(name).fontSize)]));
  const smallest = Math.max(...laidOut.map((name) => smallestFit(name, sizes.get(name) ?? 0)));
  for (let fit = 1 - NAME_FIT_STEP; fit >= smallest - 0.001; fit -= NAME_FIT_STEP) {
    for (const name of laidOut) drawAt(name, sizes.get(name) ?? 0, fit);
    if (!laidOut.some(isCut)) return;
  }
  for (const name of laidOut) unfit(name);
  // A name cut even on two lines is one line again, ending in "…" — never two half-shown lines.
  for (const name of laidOut.filter(isCut)) {
    name.removeAttribute("data-wrap");
    showWhole(name, false);
  }
}

/**
 * Fits every team name inside a part of the page: a list's names together ({@link fitTogether}), every other one on
 * its own ({@link fitName}); then marks the lists that scroll (views/more-cue.ts).
 * @param root - a view, the break's curtain or the host panel's controls
 */
export function fitNames(root: ParentNode): void {
  // A row's name fits its whole list (see fitName): once a list.
  const lists = new Set<Element>();
  for (const name of root.querySelectorAll<HTMLElement>(ONE_LINE_NAMES)) {
    const list = name.matches(ROW_NAMES) ? name.closest("ol, ul") : null;
    if (list && lists.has(list)) continue;
    if (list) lists.add(list);
    fitName(name);
  }
  markMore(root);
}
