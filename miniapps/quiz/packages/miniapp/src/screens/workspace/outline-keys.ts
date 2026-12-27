// The outline with the keyboard: one Tab stop for the rows, one for the "⋯" of the row that has it, one for its round's "Add
// question". ↑ and ↓ walk the rows and select what they reach, Home and End go to the ends, → and ← open and close a round,
// Alt+↑ and Alt+↓ move the round or question itself, Enter goes on into its text. Delete does nothing: a key pressed by
// mistake loses no question.
import { canReorder, isApart } from "@simeonts/quizzard-quiz-core";
import type { App } from "../../app/state.ts";
import { moveTo, placeOf } from "../question-moves.ts";
import { liveRound, moveRoundTo } from "../round-moves.ts";

/** A held arrow key selects only where it stops: each selection writes the history entry, which browsers allow only so often. */
const REST_MS = 120;

/** What the keys work on. */
export interface OutlineKeysOptions {
  readonly app: App;
  /** The element around every row. */
  readonly rows: HTMLElement;
  readonly signal: AbortSignal;
  /** Opens or closes the questions of a round. */
  readonly fold: (roundId: string, isOpen: boolean) => void;
}

/** What a row is of. */
type RowOf = { readonly question: string } | { readonly round: string };

function rowOf(row: HTMLElement): RowOf | null {
  const [what, id] = (row.dataset["focus"] ?? "").split(/:(.*)/s);
  if (id === undefined) return null;
  return what === "question" ? { question: id } : { round: id };
}

/** Every row a person can see, from the top. */
function visibleRows(rows: HTMLElement): HTMLElement[] {
  return [...rows.querySelectorAll<HTMLElement>("[data-focus]")].filter((row) => row.closest("[hidden]") === null);
}

/** The row that Tab reaches: the one with the focus, else the selected one, else its round, else the first. */
function tabStop(rows: HTMLElement): HTMLElement | null {
  const at = document.activeElement;
  const isShown = (row: Element | null | undefined): boolean => row != null && row.closest("[hidden]") === null;
  const focused = rows.contains(at) ? at?.closest(".quiz-desk-row")?.querySelector<HTMLElement>("[data-focus]") : null;
  if (focused) return focused;
  const current = rows.querySelector<HTMLElement>('[data-focus][aria-current="true"]');
  if (isShown(current)) return current;
  return rows.querySelector<HTMLElement>("[data-selected] [data-focus]") ?? rows.querySelector<HTMLElement>("[data-focus]");
}

/**
 * Makes one row the outline's Tab stop, with its "⋯" and the "Add question" of its round.
 * @param rows - the element around every row
 */
export function syncTabStop(rows: HTMLElement): void {
  const stop = tabStop(rows);
  const stops = new Set<HTMLElement | null | undefined>([stop, stop?.parentElement?.querySelector<HTMLElement>("[data-more]"), stop?.closest("[data-round-card]")?.querySelector<HTMLElement>("[data-add-question]")]);
  // Only what changes is written: a quiz may have a thousand rows, and this follows every key pressed among them.
  for (const one of rows.querySelectorAll<HTMLElement>('[tabindex="0"], [data-add-question]:not([tabindex])')) if (!stops.has(one)) one.tabIndex = -1;
  for (const one of stops) if (one && one.getAttribute("tabindex") !== "0") one.tabIndex = 0;
}

/** Alt+↑ and Alt+↓: moves what the row is of by one place, where its round lets it. */
function shift(app: App, of: RowOf, by: number): void {
  const { registries } = app.env;
  if ("question" in of) {
    const now = placeOf(app, of.question);
    const to = (now?.index ?? 0) + by;
    if (now && canReorder(now.round, registries) && to >= 0 && to < now.round.questions.length) moveTo(app, of.question, to, "[data-focus]");
    return;
  }
  const now = liveRound(app, of.round);
  const last = (now?.quiz.rounds.filter((round) => !isApart(round, registries.rounds)).length ?? 0) - 1;
  const to = (now?.index ?? 0) + by;
  if (now && !isApart(now.round, registries.rounds) && to >= 0 && to <= last) moveRoundTo(app, of.round, to, "[data-focus]");
}

/** → opens a round, ← closes it or goes from a question to its round. */
function foldFrom({ rows, fold }: OutlineKeysOptions, row: HTMLElement, of: RowOf, isOpen: boolean): void {
  if ("round" in of) {
    fold(of.round, isOpen);
    return;
  }
  const round = row.closest("[data-round-card]")?.querySelector<HTMLElement>('[data-focus^="round:"]');
  if (!isOpen && round && rows.contains(round)) round.focus();
}

/** Where a key leads among the rows, or `undefined` for a key that is not one of theirs. */
function target(all: readonly HTMLElement[], row: HTMLElement, key: string): HTMLElement | undefined {
  const at = all.indexOf(row);
  const to: Readonly<Record<string, number>> = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: all.length - 1 };
  const index = to[key];
  return index === undefined ? undefined : all[Math.min(Math.max(index, 0), all.length - 1)];
}

/**
 * Binds the keys of the outline.
 * @param options - the rows, the end of the visit and how a round is folded
 */
export function bindOutlineKeys(options: OutlineKeysOptions): void {
  const { app, rows, signal } = options;
  let rest = 0;
  rows.addEventListener("focusin", () => { syncTabStop(rows); }, { signal });
  signal.addEventListener("abort", () => { window.clearTimeout(rest); });
  rows.addEventListener("keydown", (event) => {
    const row = event.target instanceof HTMLElement && event.target.hasAttribute("data-focus") ? event.target : null;
    const of = row ? rowOf(row) : null;
    if (!row || !of || event.ctrlKey || event.metaKey) return;
    const { key } = event;
    if (event.altKey && (key === "ArrowUp" || key === "ArrowDown")) shift(app, of, key === "ArrowUp" ? -1 : 1);
    else if (event.altKey) return;
    else if (key === "ArrowLeft" || key === "ArrowRight") foldFrom(options, row, of, key === "ArrowRight");
    else {
      const next = target(visibleRows(rows), row, key);
      if (!next) return;
      next.focus();
      window.clearTimeout(rest);
      rest = window.setTimeout(() => { if (document.activeElement === next && next.getAttribute("aria-current") !== "true") next.click(); }, REST_MS);
    }
    event.preventDefault();
  }, { signal });
}
