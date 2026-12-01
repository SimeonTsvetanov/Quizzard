// The score entry's column heads, "This round" and "Total" (hotfix 0.43.1, DECISIONS 2026-12-01): one head over each column
// of teams, its words over that column's controls. Where the rows' controls stand depends on the layout (one column, two
// from seven teams on, as many as a low stage fits, the host panel, a round entered as digits), so the heads measure the
// first row once it is laid out and stand their words there: "This round" over the stepper (moved left if it would run
// into "Total"), "Total" ending where the totals end (`--qp-round-at`, `--qp-total-at`, styles/scores.css), and the heads
// just over the first row where a few rows stand in the middle of their list (`--qp-heads-drop`).
import { h } from "../render/h.ts";

/** The space kept between the two words, in the stage's pixels. */
const WORD_GAP = 12;

/** The words of a head. */
export interface HeadWords {
  readonly round: string;
  readonly total: string;
}

function head(words: HeadWords): HTMLElement {
  return h("div", { class: "qp-score-head" }, h("span", { class: "qp-score-head-round" }, words.round), h("span", { class: "qp-score-head-total" }, words.total));
}

/** How many columns the rows stand in: their different left edges. */
function columnsOf(rows: readonly HTMLElement[]): number {
  return Math.max(1, new Set(rows.map((row) => row.offsetLeft)).size);
}

/** As many heads as the rows have columns. */
function matchColumns(heads: HTMLElement, count: number, words: HeadWords): void {
  while (heads.children.length < count) heads.append(head(words));
  while (heads.children.length > count) heads.lastElementChild?.remove();
  heads.style.setProperty("--qp-columns", String(count));
}

/**
 * Stands the words over the first row's controls. Measured on the screen and turned back into the stage's own pixels
 * (the stage is scaled as a whole); nothing is set while the row has no size yet.
 */
function placeWords(heads: HTMLElement, row: HTMLElement): void {
  const entry = row.querySelector<HTMLElement>(".qp-stepper, .qp-score-value");
  const total = row.querySelector<HTMLElement>(".qp-score-total");
  const first = heads.querySelector<HTMLElement>(".qp-score-head");
  const box = row.getBoundingClientRect();
  if (!entry || !total || !first || box.width === 0) return;
  const scale = row.offsetWidth / box.width;
  const round = first.querySelector<HTMLElement>(".qp-score-head-round");
  const totalWord = first.querySelector<HTMLElement>(".qp-score-head-total");
  const entryBox = entry.getBoundingClientRect();
  const totalAt = (box.right - total.getBoundingClientRect().right) * scale;
  const roundWidth = round?.offsetWidth ?? 0;
  const middle = (entryBox.left + entryBox.width / 2 - box.left) * scale;
  const latest = row.offsetWidth - totalAt - (totalWord?.offsetWidth ?? 0) - WORD_GAP - roundWidth;
  heads.style.setProperty("--qp-round-at", `${Math.max(0, Math.min(middle - roundWidth / 2, latest)).toFixed(1)}px`);
  heads.style.setProperty("--qp-total-at", `${totalAt.toFixed(1)}px`);
  // A few rows in a tall list stand in its middle: the heads come down to stand just over the first one (layout
  // offsets, not boxes: the rows may still be rising into place).
  const drop = row.offsetTop - (row.parentElement?.offsetTop ?? row.offsetTop);
  heads.style.setProperty("--qp-heads-drop", `${Math.max(0, drop).toFixed(1)}px`);
}

/**
 * The heads of a score table, kept over its columns as the list's size changes.
 * @param list - the table's list of rows
 * @param words - the two words
 */
export function scoreHeads(list: HTMLElement, words: HeadWords): HTMLElement {
  const heads = h("div", { class: "qp-score-heads", "aria-hidden": "true" }, head(words));
  const sync = (): void => {
    const rows = [...list.querySelectorAll<HTMLElement>(":scope > .qp-score-row")];
    matchColumns(heads, columnsOf(rows), words);
    if (rows[0]) placeWords(heads, rows[0]);
  };
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(sync);
  observer?.observe(list);
  return heads;
}
