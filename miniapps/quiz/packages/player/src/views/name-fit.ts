// A team's name must read in full on every screen of the player (Moni's release 0.43.0, TB-11; the 2026-12-11 audit
// C-01): a default hero name ("Resident (12)"; an old save's "Big Quizzard (12)", DECISIONS 2026-12-01) and a host's
// 40-character name alike. In a list of teams (score entry, the board, the tiebreak's rows, the tie screen, the places
// under the podium, a break's standings) the whole list is set one way: when a name is too long for its line, every name
// may take more lines, breaking at spaces, and all are drawn smaller together — one size, so no row looks different —
// down to the stage's least readable size; a word that is too wide even then breaks inside, with a hyphen
// (see `fitTogether`). A place with room for one line only (a field, a podium
// shared by several teams, a hero's name tag) draws its name smaller on its own. Only a name longer than that even at
// the smallest size ends in "…" (its `title` gives it whole). Its hero's head inside the name keeps its size
// (`--qp-name-fit`, styles/heads.css). Called after a view's or a break's own fit (ui/screen-slot.ts, ui/curtain.ts), so
// a name never makes anything taller than its row allows; a name is fitted again when it changes.
import { markMore } from "./more-cue.ts";

/** Marks a part whose names its view fitted itself in its own layout: {@link fitNames} leaves them as they are. */
export const FITTED = "data-names-fitted";
/** The names of a list's rows: names too long take more lines there, the whole list's (`data-wrap`, styles/views.css). */
const ROW_NAMES = ".qp-score-name,.qp-board-name,.qp-break-name,.qp-rest-name,.qp-tie-name,.qp-shoot-name";
/** Every place where a team's name stands on one line and ends in "…" (or a field cut at its end) when too long. */
const ONE_LINE_NAMES = `${ROW_NAMES},.qp-team-field,.qp-team-name,.qp-podium-name,.qp-shoot-track-name,.qh-tag`;

/** The smallest a name is drawn at, against its normal size: smaller than its neighbours, still read from the room. */
const NAME_FIT_MIN = 0.55;
const NAME_FIT_STEP = 0.05;
/** A field is never drawn below 16 px: a phone zooms into a smaller one when it gets the focus (design rule 6). */
const FIELD_MIN_PX = 16;
/**
 * A list's names (the host enters points or picks a winner by them; the room reads the standings) are never drawn below
 * the stage's least readable size, about 13 real px (`--qp-touch` is 44 real px in the stage's own px; the host panel
 * is in real px): M-01c, DECISIONS 2026-12-01; for every list since the 2026-12-11 audit. A name too long even then
 * breaks inside its words (see {@link fitTogether}). A podium's name starts at the stage's least size
 * (styles/final.css) and, shared by several teams, is drawn smaller to read whole.
 */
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

/** A soft hyphen: where a word may break, showing a hyphen there only if it does (see {@link breakLongWords}). */
const SOFT_HYPHEN = "\u00AD";

/** Draws a name at its normal size, on one line, whole, its words unbroken: the state every fit starts from. */
function reset(name: HTMLElement): void {
  unfit(name);
  name.removeAttribute("data-wrap");
  for (const node of name.childNodes) if (node instanceof Text) node.data = node.data.replaceAll(SOFT_HYPHEN, "");
  showWhole(name, true);
}

/** The smallest fit of a name drawn at `size` px: {@link NAME_FIT_MIN}, a field's 16 px, a list's name's 13 real px. */
function smallestFit(name: HTMLElement, size: number): number {
  if (name instanceof HTMLInputElement) return Math.max(NAME_FIT_MIN, FIELD_MIN_PX / size);
  if (!name.matches(ROW_NAMES)) return NAME_FIT_MIN;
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
 * A row's name is fitted with the other names of its list (see {@link fitTogether}).
 * @param name - a name's element (or field), in the page
 */
export function fitName(name: HTMLElement): void {
  if (name.matches(ROW_NAMES)) {
    const list = name.closest("ol, ul");
    if (list === null) fitTogether([name]);
    // The tiebreak's rows and the tie screen stack their names (styles/views.css); the score entry its own way (score.ts).
    else fitTogether([...list.querySelectorAll<HTMLElement>(ROW_NAMES)], (isOn) => { list.toggleAttribute("data-stack", isOn); });
    return;
  }
  reset(name);
  if (name.clientWidth === 0 || !isCut(name)) return;
  const size = parseFloat(getComputedStyle(name).fontSize);
  const smallest = smallestFit(name, size);
  for (let fit = 1 - NAME_FIT_STEP; fit >= smallest - 0.001; fit -= NAME_FIT_STEP) {
    drawAt(name, size, fit);
    if (!isCut(name)) return;
  }
  reset(name);
  showWhole(name, false);
}

/**
 * Draws a list's names together at one size, from their normal size a step at a time down to the smallest the list
 * allows (its most demanding name's, see {@link smallestFit}), until none is cut.
 * @returns whether they fit; when not, they stay at the smallest size
 */
function shrinkTogether(names: readonly HTMLElement[]): boolean {
  for (const name of names) unfit(name);
  if (!names.some(isCut)) return true;
  const sizes = names.map((name) => parseFloat(getComputedStyle(name).fontSize));
  // A list drawn at the least size already is not drawn larger.
  const smallest = Math.min(1, Math.max(...names.map((name, at) => smallestFit(name, sizes[at] ?? 0))));
  for (let fit = 1; fit > smallest + 0.001;) {
    fit = Math.max(smallest, fit - NAME_FIT_STEP);
    for (const [at, name] of names.entries()) drawAt(name, sizes[at] ?? 0, fit);
    if (!names.some(isCut)) return true;
  }
  return false;
}

/**
 * Lets each word of a name that is wider than the name's box break between its letters, with a hyphen (soft hyphens,
 * `hyphens: manual`): the last resort of a list's fit. Measured at the list's smallest size, so a word that fits a line
 * there is never split; the name's other words break at spaces only. {@link reset} takes the soft hyphens out again.
 */
function breakLongWords(name: HTMLElement): void {
  const range = document.createRange();
  for (const node of name.childNodes) {
    if (!(node instanceof Text)) continue;
    // As drawn on the screen (the stage is scaled as a whole): the room from where the text starts (after a hero's head)
    // to the box's end, and each word.
    range.selectNodeContents(node);
    const room = name.getBoundingClientRect().right - range.getBoundingClientRect().left;
    node.data = node.data.replace(/\S+/g, (word, at: number) => {
      range.setStart(node, at);
      range.setEnd(node, at + word.length);
      // Between two letters or digits only: never inside an emoji, a flag or a letter and its accent.
      return range.getBoundingClientRect().width > room ? word.replace(/(?<=[\p{L}\p{N}])(?=[\p{L}\p{N}])/gu, SOFT_HYPHEN) : word;
    });
  }
}

/**
 * Fits the names of one list of teams together, the same way for the whole list, in Moni's order (2026-12-11): every
 * name may take more lines, breaking at spaces only (`data-wrap`), and all are drawn smaller together until none is
 * cut; then, where the list has one (score entry upright), the layout with each name on a line of its own above the
 * row's controls; then a word too wide even at the smallest size breaks inside, with a hyphen; then, at that size,
 * every name takes all the lines it needs and its row grows (the list scrolls). A name cut even then is one line,
 * ending in "…", with its `title`, and the list keeps its normal size.
 * @param names - the names of one list's rows, in the page
 * @param stack - puts each name on a line of its own above its row's controls (`true`) or beside them
 */
export function fitTogether(names: readonly HTMLElement[], stack?: (isOn: boolean) => void): void {
  stack?.(false);
  for (const name of names) reset(name);
  const laidOut = names.filter((name) => name.clientWidth > 0);
  if (!laidOut.some(isCut)) return;
  for (const name of laidOut) name.setAttribute("data-wrap", "");
  if (shrinkTogether(laidOut)) return;
  stack?.(true);
  if (stack && shrinkTogether(laidOut)) return;
  for (const name of laidOut) if (name.scrollWidth > name.clientWidth) breakLongWords(name);
  if (shrinkTogether(laidOut)) return;
  // Every line a name needs, its row as high (`grow`), at the smallest size the list has come to.
  for (const name of laidOut) name.setAttribute("data-wrap", "grow");
  if (!laidOut.some(isCut)) return;
  // Never two half-shown lines: a name cut even so is one line, ending in "…"; the list keeps its normal size.
  const cut = laidOut.filter(isCut);
  for (const name of laidOut) unfit(name);
  for (const name of cut) {
    reset(name);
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
    // A view that fitted a list its own way already (the score entry, views/score.ts) is not measured twice.
    if (name.closest(`[${FITTED}]`) !== null) continue;
    const list = name.matches(ROW_NAMES) ? name.closest("ol, ul") : null;
    if (list && lists.has(list)) continue;
    if (list) lists.add(list);
    fitName(name);
  }
  markMore(root);
}
