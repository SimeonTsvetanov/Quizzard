// One row of the marking view (online SPEC O6, B6; screens H5a, H5b): a team (its head and name), its answer, ✓ / ✗ —
// the player's own round buttons, as a game alone marks — and a line under it: "waits for your mark", the app's tick of a
// perfect match, "0 points" for no answer, "marked by the app" for a tapped one. Kept in place and synced, so a button
// keeps the focus through a mark.
import { h, icon, roundButton } from "@simeonts/quizzard-quiz-player/kit";
import type { HostWords } from "../i18n/index.ts";
import type { MarkingRow, MarkingTeam } from "./marking-model.ts";

/** What a row is drawn with. */
export interface RowParts {
  readonly words: HostWords;
  /** A team's hero head (the player's `.qp-head`); `null` = none (the names say who). */
  readonly head: (team: MarkingTeam) => HTMLElement | null;
  /** A Golden pyramid's question: the shorter words under a perfect match. */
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

/** The line under a row. */
function noteOf(row: MarkingRow, parts: RowParts): string {
  if (row.group.kind === "none") return parts.words.zeroPoints;
  if (row.isFixed) return parts.words.byApp;
  if (row.isMatch) return parts.isList ? parts.words.proposedItem : parts.words.proposed;
  return row.state === "open" ? parts.words.markWaits : "";
}

/** The row's look: the state, or `none` for a team that gave nothing. */
const markOf = (row: MarkingRow): string => (row.group.kind === "none" ? "none" : row.state);

/** The app's own mark, not a button: ✓ or ✗ with its word for screen readers. */
function fixedSign(row: MarkingRow, words: HostWords): HTMLElement {
  const isRight = row.state === "right";
  return h("span", { class: "qp-mark-fixed" }, icon(isRight ? "check" : "x", 28), h("span", { class: "qp-visually-hidden" }, isRight ? words.markRight : words.markWrong));
}

/** ✓ or ✗ of a row: a press marks the team's answer. */
function tapButton(row: () => MarkingRow, parts: RowParts, isRight: boolean): HTMLButtonElement {
  const { words } = parts;
  const button = roundButton(isRight ? "check" : "x", isRight ? words.markRight : words.markWrong, { class: isRight ? "qp-mark-yes" : "qp-mark-no", "aria-pressed": "false" });
  // `detail` is 0 for a press made with Enter or Space (or a key of the view's own, which clicks it).
  button.addEventListener("click", (event) => { parts.onTap(row(), isRight, event.detail === 0); });
  return button;
}

/** The team of a row: its head, then its name cut with "…" (the whole name in the title). */
function teamsOf(row: MarkingRow, parts: RowParts): HTMLElement {
  const names = row.teams.map((team) => team.name).join(", ");
  const heads = h("span", { class: "qp-mark-heads", "aria-hidden": "true" }, ...row.teams.flatMap((team) => parts.head(team) ?? []));
  return h("span", { class: "qp-mark-teams", title: names }, heads, h("span", { class: "qp-mark-names" }, names));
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
    ? h("span", { class: "qp-mark-buttons", role: "group", "aria-label": `${first.teams.map((team) => team.name).join(", ")}: ${answer}` }, yes, no)
    : h("span", { class: "qp-mark-buttons" }, fixedSign(first, parts.words));
  const note = h("span", { class: "qp-mark-note" });
  const element = h("li", { class: "qp-mark-row", "data-row": first.key }, teamsOf(first, parts), h("span", { class: "qp-mark-answer" }, answer), buttons, note);
  const sync = (row: MarkingRow): void => {
    now = row;
    element.setAttribute("data-mark", markOf(row));
    element.toggleAttribute("data-match", row.isMatch);
    yes?.setAttribute("aria-pressed", String(row.state === "right"));
    no?.setAttribute("aria-pressed", String(row.state === "wrong"));
    const text = noteOf(row, parts);
    if (note.textContent !== text) note.textContent = text;
  };
  sync(first);
  return { key: first.key, element, yes, no, sync };
}
