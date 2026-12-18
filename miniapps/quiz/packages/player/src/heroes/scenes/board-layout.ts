// Where the board's heroes stand among its texts (heroes PLAN §3.4): the hero stage and its caption go into one
// grid with the list of standings (`.qh-board`; styles/board.css lays it out by the stage's shape and the number
// of teams), and the board's fit draws the list and the head smaller — never the hero stage, whose size a scene
// depends on — until nothing overlaps and nothing is cut; then the stage grows into the room that is left. Plus the stage's status line, which reads the
// standings out once per arrival.
import { partsOverlap } from "../../render/fit.ts";
import { h } from "../../render/h.ts";
import { HEROES_MARK } from "../mark.ts";
import { SLACK, fitDown, growReset, growUp, overflows } from "./fit.ts";

/** From more teams than this the list stands under the hero stage, in two columns; up to it, beside it in one. */
export const SIDE_UP_TO = 8;
/** The list beside the stage sizes its rows as if it had at least this many (the board's rows fill its height). */
const SIDE_ROWS = 6;
/** The smallest the list and the head are drawn at, against their normal size, and the step down to it. */
const FIT_MIN = 0.6;
const FIT_STEP = 0.05;
/** The most the hero stage grows (its column and its heroes, styles/board.css) into the room the list leaves. */
const GROW_MAX = 1.8;

/** The parts of a board with its heroes. */
export interface BoardParts {
  /** The view's root (`data-heroes`; its head is drawn smaller with the list) and its list of standings. */
  readonly root: HTMLElement;
  readonly list: HTMLElement;
  /** The grid of the hero stage, its caption and the list. */
  readonly grid: HTMLElement;
  /** The box the hero stage (or the row) stands in. */
  readonly pane: HTMLElement;
  readonly caption: HTMLElement;
}

/**
 * Puts the hero stage and its caption beside (or over) the board's list: the list moves into the heroes' grid.
 * Up to {@link SIDE_UP_TO} teams the list keeps one narrow column beside the stage (the view split it from eight on).
 * @param parts - the view's root and list (in the root), and the stage and its caption
 * @param teams - how many teams the list holds
 */
export function placeBoard(parts: Omit<BoardParts, "grid" | "pane"> & { readonly stage: HTMLElement }, teams: number): BoardParts {
  const { root, list, stage, caption } = parts;
  const isSide = teams <= SIDE_UP_TO;
  const pane = h("div", { class: "qh-pane" }, stage);
  const grid = h("div", { class: "qh-board", "data-qh": HEROES_MARK, "data-layout": isSide ? "side" : "top" });
  list.replaceWith(grid);
  grid.append(pane, caption, list);
  if (isSide) {
    // One narrow column: laid out like an upright stage's list (rank, name, total, movement — no bar; the points
    // gained ride over the heroes), its rows sized as for at least SIDE_ROWS, so a short list keeps names readable.
    list.removeAttribute("data-split");
    list.setAttribute("data-shape", "tall");
    list.style.setProperty("--qp-rows", String(Math.max(SIDE_ROWS, teams)));
  }
  root.setAttribute("data-heroes", "");
  return { ...parts, grid, pane };
}

/** Whether a box reaches past another one's bottom or right edge. */
function isPast(inner: DOMRect, outer: DOMRect): boolean {
  return inner.bottom > outer.bottom + SLACK || inner.right > outer.right + SLACK;
}

/** Whether anything of the board is lost: the list's rows below its box, a part past the grid, parts over each other. */
function isCut({ root, list, grid, pane, caption }: BoardParts): boolean {
  if (overflows(list)) return true;
  const frame = grid.getBoundingClientRect();
  if (isPast(pane.getBoundingClientRect(), frame) || isPast(caption.getBoundingClientRect(), frame)) return true;
  // The head (and the line "No points yet") over the grid's parts, or two of those over each other.
  return partsOverlap(root, [...[...root.children].filter((part) => part !== grid), pane, caption, list]);
}

/**
 * Fits a board: with the hero stage at its least size, the list and the head are drawn smaller (`--qh-fit`, 1 down
 * to 0.6) while anything is cut; then the stage grows (`--qh-grow`: its column and its heroes) into the room they
 * leave at that size (Moni 2026-12-18: the heroes are the accent, the texts keep their size). Done before the stage
 * is measured: a running scene is measured against its size, and a later different one ends it (director/stage.ts).
 * @param parts - from placeBoard(), in the page
 */
export function fitBoard(parts: BoardParts): void {
  growReset(parts.root);
  parts.pane.style.setProperty("--qh-tuck", "0px");
  fitDown(parts.root, () => isCut(parts), FIT_MIN, FIT_STEP);
  tuck(parts);
  growUp(parts.root, () => isCut(parts), GROW_MAX);
}

/**
 * Lets the stage's top (its flights' room) reach up under the head, as far as the head's top: measured once the
 * texts' fit is done, so the room it frees goes to the heroes, not to the texts.
 */
function tuck({ root, grid, pane }: BoardParts): void {
  const head = root.querySelector<HTMLElement>(":scope > .qp-view-head");
  const box = grid.getBoundingClientRect();
  if (head === null || grid.offsetHeight === 0) return;
  const scale = box.height / grid.offsetHeight;
  const room = (box.top - head.getBoundingClientRect().top) / scale;
  pane.style.setProperty("--qh-tuck", `${Math.max(0, Math.floor(room)).toString()}px`);
}
