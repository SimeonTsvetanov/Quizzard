// One row of the marking view (online SPEC O6, B6; screens H5a, H5b): a different answer, the heads and names of the
// teams that gave it, ✓ / ✗ for all of them at one tap — the player's own round buttons, as a game alone marks — and a
// line under it: the app's proposal, "0 points" for no answer, "marked by the app" for a tapped one. Kept in place
// and synced, so a button keeps the focus through a mark.
import { h, icon, roundButton } from "@simeonts/quizzard-quiz-player/kit";
import { type HostWords, fill } from "../i18n/index.ts";
import type { MarkingRow, MarkingTeam } from "./marking-model.ts";

/** What a row is drawn with. */
export interface RowParts {
  readonly words: HostWords;
  /** A team's hero head (the player's `.qp-head`); `null` = none (the names say who). */
  readonly head: (team: MarkingTeam) => HTMLElement | null;
  /** All the teams of the question: a row of every one of them says "All 5 teams". */
  readonly total: number;
  /** A Golden pyramid's question: the proposal's shorter words. */
  readonly isList: boolean;
  /** A tap of ✓ (`true`) or ✗; `byKeys` = from the keyboard (the focus moves on to the next row that waits). */
  readonly onTap: (row: MarkingRow, right: boolean, byKeys: boolean) => void;
}

/** A drawn row. */
export interface DrawnRow {
  readonly key: string;
  readonly element: HTMLLIElement;
  /** ✓ and ✗; `null` for a row the app has marked (no answer, a tapped one). */
  readonly yes: HTMLButtonElement | null;
  readonly no: HTMLButtonElement | null;
  sync(row: MarkingRow): void;
}

/** The answer as the room reads it. */
const answerOf = (row: MarkingRow, words: HostWords): string => (row.group.kind === "none" ? words.noAnswer : row.text);

/** The teams' names in a line ("Owls, Cats"), or "All 5 teams". */
function namesOf(row: MarkingRow, parts: RowParts): string {
  if (row.teams.length === parts.total && parts.total > 1) return fill(parts.words.allTeams, { n: parts.total });
  return row.teams.map((team) => team.name).join(", ");
}

/** The line under a row. */
function noteOf(row: MarkingRow, parts: RowParts): string {
  if (row.group.kind === "none") return parts.words.zeroPoints;
  if (row.isFixed) return parts.words.byApp;
  if (row.state === "proposed-right") return parts.isList ? parts.words.proposedItem : parts.words.proposed;
  return "";
}

/** The row's look: the state, or `none` for the teams that gave nothing. */
function markOf(row: MarkingRow): string {
  if (row.group.kind === "none") return "none";
  return row.state === "proposed-right" ? "proposed" : row.state;
}

/** The app's own mark, not a button: ✓ or ✗ with its word for screen readers. */
function fixedSign(row: MarkingRow, words: HostWords): HTMLElement {
  const isRight = row.state === "right";
  return h("span", { class: "qp-mark-fixed" }, icon(isRight ? "check" : "x", 28), h("span", { class: "qp-visually-hidden" }, isRight ? words.markRight : words.markWrong));
}

/** ✓ or ✗ of a row: a press marks every team of it. */
function tapButton(row: () => MarkingRow, parts: RowParts, isRight: boolean): HTMLButtonElement {
  const { words } = parts;
  const button = roundButton(isRight ? "check" : "x", isRight ? words.markRight : words.markWrong, { class: isRight ? "qp-mark-yes" : "qp-mark-no", "aria-pressed": "false" });
  // `detail` is 0 for a press made with Enter or Space (or a key of the view's own, which clicks it).
  button.addEventListener("click", (event) => { parts.onTap(row(), isRight, event.detail === 0); });
  return button;
}

/** The teams of a row: their heads, then their names cut with "…" (the whole line in the title). */
function teamsOf(row: MarkingRow, parts: RowParts): HTMLElement {
  const names = namesOf(row, parts);
  const heads = h("span", { class: "qp-mark-heads", "aria-hidden": "true" }, ...row.teams.flatMap((team) => parts.head(team) ?? []));
  return h("span", { class: "qp-mark-teams", title: row.teams.map((team) => team.name).join(", ") }, heads, h("span", { class: "qp-mark-names" }, names));
}

/**
 * Draws one row of the marking view.
 * @param first - the row as it is first drawn
 * @param parts - the words, the heads and what a tap does
 */
export function drawRow(first: MarkingRow, parts: RowParts): DrawnRow {
  let now = first;
  const answer = answerOf(first, parts.words);
  const yes = first.isFixed ? null : tapButton(() => now, parts, true);
  const no = first.isFixed ? null : tapButton(() => now, parts, false);
  const buttons = yes !== null && no !== null
    ? h("span", { class: "qp-mark-buttons", role: "group", "aria-label": answer }, yes, no)
    : h("span", { class: "qp-mark-buttons" }, fixedSign(first, parts.words));
  const note = h("span", { class: "qp-mark-note" });
  const element = h("li", { class: "qp-mark-row", "data-row": first.key }, h("span", { class: "qp-mark-answer" }, answer), teamsOf(first, parts), buttons, note);
  const sync = (row: MarkingRow): void => {
    now = row;
    element.setAttribute("data-mark", markOf(row));
    yes?.setAttribute("aria-pressed", String(row.state === "right"));
    no?.setAttribute("aria-pressed", String(row.state === "wrong"));
    const text = noteOf(row, parts);
    if (note.textContent !== text) note.textContent = text;
  };
  sync(first);
  return { key: first.key, element, yes, no, sync };
}
