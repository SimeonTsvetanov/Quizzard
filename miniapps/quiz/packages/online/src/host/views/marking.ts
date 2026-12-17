// The host's marking view (online SPEC O6, B6; ARCHITECTURE §6 steps 7–9; screens H4a, H5a–H5c), drawn from a plain
// `MarkingModel`: one question at a time — the round's questions as steps, the question, the right answer on top, what
// to do with the rows and how many still wait ("Mark every answer… · Left to mark: 3"), every team's answer as a row of
// its own with ✓ / ✗, Undo at the foot; once nothing
// waits, each team's points for the question in place of the rows. It changes nothing itself: a tap or a key is an
// intent (`onMark`, `onUndo`) and the game answers with a new model (`update`). Keys: ↑ ↓ between rows, Enter or Space
// ✓ (the focused button), Delete ✗, Z Undo — said on screen only in the host's panel (SPEC §4b).
import type { AnswerGroup } from "@simeonts/quizzard-quiz-online-core";
import { h, icon } from "@simeonts/quizzard-quiz-player/kit";
import { type HostWords, fill } from "../i18n/index.ts";
import type { HostMark } from "./host-ui.ts";
import { type MarkingModel, type MarkingRow, type MarkingStep, type MarkingTeam, isWaiting } from "./marking-model.ts";
import { drawPoints } from "./marking-points.ts";
import { type DrawnRow, drawRow } from "./marking-row.ts";

/** What the marking view is drawn with, and where its intents go. */
export interface MarkingParts {
  readonly words: HostWords;
  /** A team's hero head (the player's `.qp-head`); `null` = none. */
  readonly head: (team: MarkingTeam) => HTMLElement | null;
  /** The page's marks (Undo's); left out = none. */
  readonly mark?: ((name: HostMark) => SVGElement) | undefined;
  /** The keys' line under the rows: the host's panel only. */
  readonly showKeys?: boolean;
  /**
   * The host marks the team of a row; a list's answer in its own place (`ItemMember.slot`). `text` is
   * the row's answer as shown ("" = no answer), for Undo's label.
   */
  readonly onMark?: ((group: AnswerGroup, right: boolean, text: string) => void) | undefined;
  /** The host takes the last mark back. */
  readonly onUndo?: (() => void) | undefined;
}

/** The drawn view and how it follows the game. */
export interface MarkingBlock {
  readonly element: HTMLElement;
  update(model: MarkingModel): void;
}

/** How many views were drawn: each heading gets an id of its own (a panel and a stage may show one at once). */
let drawnCount = 0;

/** One question of the round in the steps: a tick once its answers are all marked. */
function stepItem(step: MarkingStep, words: HostWords): HTMLLIElement {
  const isDone = step.state === "done";
  return h("li", { class: "qp-mark-step", ...(isDone ? { "data-state": "done" } : {}), ...(step.state === "current" ? { "aria-current": "step" } : {}) },
    ...(isDone ? [icon("check", 16)] : []), String(step.n), ...(isDone ? [h("span", { class: "qp-visually-hidden" }, ` ${words.stepDone}`)] : []));
}

/** Sets a text only when it changes (a live region would say the same words again). */
function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** The parts of the view that follow the model. */
interface Parts {
  readonly steps: HTMLOListElement;
  readonly prompt: HTMLElement;
  readonly rightLabel: HTMLElement;
  readonly rightText: HTMLElement;
  readonly list: HTMLOListElement;
  readonly todo: HTMLElement;
  readonly hint: HTMLElement;
  readonly points: HTMLOListElement;
  readonly left: HTMLElement;
  readonly undoText: HTMLElement;
  readonly undo: HTMLButtonElement;
}

/** Draws the frame: steps and question, the right answer, the rows, the points, the foot. */
function frame(parts: MarkingParts, id: string): { element: HTMLElement; drawn: Parts } {
  const { words } = parts;
  const drawn: Parts = {
    steps: h("ol", { class: "qp-mark-steps", "aria-label": words.steps }),
    prompt: h("h2", { class: "qp-mark-prompt", id, tabindex: "-1" }),
    rightLabel: h("span", { class: "qp-mark-label" }),
    rightText: h("span", { class: "qp-mark-right-text" }),
    list: h("ol", { class: "qp-mark-rows" }),
    todo: h("p", { class: "qp-mark-todo" }),
    hint: h("span", { class: "qp-mark-hint" }),
    points: h("ol", { class: "qp-points-rows" }),
    // Polite: "Left to mark: 2" is said after the mark the host just made.
    left: h("span", { class: "qp-mark-left", role: "status" }),
    undoText: h("span", {}),
    undo: h("button", { type: "button", class: "qp-button qp-mark-undo" }),
  };
  drawn.todo.append(drawn.hint, drawn.left);
  drawn.undo.append(...(parts.mark ? [parts.mark("undo")] : []), drawn.undoText);
  const keys = parts.showKeys === true ? [h("p", { class: "qp-mark-keys" }, words.keys)] : [];
  const element = h("section", { class: "qp-mark", "aria-labelledby": id, "data-marking": "" },
    h("header", { class: "qp-mark-head" }, drawn.steps, drawn.prompt),
    h("div", { class: "qp-mark-right" }, drawn.rightLabel, drawn.rightText),
    drawn.todo, drawn.list, drawn.points,
    h("footer", { class: "qp-mark-foot" }, ...keys, drawn.undo));
  return { element, drawn };
}

/** The rows' ✓ buttons from the row after `key` on (wrapping), the first that still waits. */
function nextWaiting(rows: readonly MarkingRow[], drawn: ReadonlyMap<string, DrawnRow>, key: string): HTMLButtonElement | null {
  const at = rows.findIndex((row) => row.key === key);
  const order = [...rows.slice(at + 1), ...rows.slice(0, at + 1)];
  const row = order.find(isWaiting);
  return row === undefined ? null : (drawn.get(row.key)?.yes ?? null);
}

/** The row a key press happened in, and which of its buttons. */
function rowAt(target: EventTarget | null, drawn: ReadonlyMap<string, DrawnRow>): { row: DrawnRow; isNo: boolean } | null {
  const item = target instanceof Element ? target.closest<HTMLElement>(".qp-mark-row") : null;
  const row = item === null ? undefined : drawn.get(item.dataset["row"] ?? "");
  return row === undefined ? null : { row, isNo: target === row.no };
}

/** The steps, the question or "Everything is marked", the right answer, the points, the count and Undo. */
function show(drawn: Parts, model: MarkingModel, parts: MarkingParts): void {
  const { words } = parts;
  const stepsKey = model.steps.map((step) => step.state).join();
  if (drawn.steps.dataset["drawn"] !== stepsKey) {
    drawn.steps.dataset["drawn"] = stepsKey;
    drawn.steps.replaceChildren(...model.steps.map((step) => stepItem(step, words)));
  }
  const isPoints = model.points !== null;
  setText(drawn.prompt, isPoints ? words.allMarked : model.prompt);
  setText(drawn.rightLabel, model.isList ? words.rightItems : words.rightLabel);
  setText(drawn.rightText, model.right);
  drawn.list.toggleAttribute("data-many", model.isList);
  for (const part of [drawn.rightText.parentElement, drawn.list, drawn.todo]) if (part) part.hidden = isPoints;
  drawn.todo.toggleAttribute("data-done", model.left === 0);
  setText(drawn.hint, model.left > 0 ? words.markHint : "");
  drawn.points.hidden = !isPoints;
  const pointsKey = JSON.stringify(model.points?.map((each) => [each.team.id, each.team.name, each.right, each.isNone, each.gain]) ?? null);
  if (model.points !== null && drawn.points.dataset["drawn"] !== pointsKey) drawPoints(drawn.points, model.points, parts);
  drawn.points.dataset["drawn"] = pointsKey;
  setText(drawn.left, model.left > 0 ? fill(words.left, { n: model.left }) : words.markDone);
  const { undo } = model;
  drawn.undo.hidden = undo === null || parts.onUndo === undefined;
  if (undo !== null) setText(drawn.undoText, fill(words.undo, { answer: undo.text === "" ? words.noAnswer : undo.text, mark: undo.right ? "✓" : "✗" }));
}

/** The view's keys: ↑ ↓ to the row above or below (the same button), Delete ✗ of the row, Z Undo. */
function onKey(event: KeyboardEvent, rows: ReadonlyMap<string, DrawnRow>, undo: HTMLButtonElement): void {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const at = rowAt(event.target, rows);
  const list = [...rows.values()].filter((row) => row.yes !== null);
  if ((event.key === "ArrowDown" || event.key === "ArrowUp") && at !== null) {
    const index = list.indexOf(at.row) + (event.key === "ArrowDown" ? 1 : -1);
    const to = list[index];
    if (to) (at.isNo ? to.no : to.yes)?.focus();
    event.preventDefault();
  } else if ((event.key === "Delete" || event.key === "Backspace") && at?.row.no) {
    event.preventDefault();
    at.row.no.click();
  } else if (event.code === "KeyZ" && !undo.hidden) {
    // Before the player's own Z (zoom), which skips a key whose default was prevented.
    event.preventDefault();
    undo.click();
  }
}

/**
 * Draws the marking of one question (the `.qp-mark` block: on the stage, in the host's panel).
 * @param first - the model as it is first drawn
 * @param parts - the words, the heads and marks, where the intents go
 */
export function markingBlock(first: MarkingModel, parts: MarkingParts): MarkingBlock {
  drawnCount += 1;
  const { element, drawn } = frame(parts, `qp-mark-title-${String(drawnCount)}`);
  const { words } = parts;
  const rows = new Map<string, DrawnRow>();
  let model = first;
  let tapped: { key: string; byKeys: boolean } | null = null;
  const focusAfter = (key: string): void => { (nextWaiting(model.rows, rows, key) ?? drawn.prompt).focus(); };
  const onTap = (row: MarkingRow, right: boolean, byKeys: boolean): void => {
    // The same mark again changes nothing: from the keyboard the focus still moves on.
    if (row.state === (right ? "right" : "wrong")) {
      if (byKeys) focusAfter(row.key);
      return;
    }
    tapped = { key: row.key, byKeys };
    parts.onMark?.(row.group, right, row.text);
  };
  const drawRows = (): void => {
    rows.clear();
    for (const row of model.rows) rows.set(row.key, drawRow(row, { words, head: parts.head, isList: model.isList, onTap }));
    drawn.list.replaceChildren(...[...rows.values()].map((row) => row.element));
  };
  const update = (next: MarkingModel): void => {
    const active = document.activeElement;
    const wasInside = active instanceof HTMLElement && element.contains(active);
    const isSame = next.rows.length === rows.size && next.rows.every((row) => rows.has(row.key));
    model = next;
    if (isSame) for (const row of model.rows) rows.get(row.key)?.sync(row);
    else drawRows();
    show(drawn, model, parts);
    element.toggleAttribute("data-points", model.points !== null);
    const was = tapped;
    tapped = null;
    if (was?.byKeys === true) focusAfter(was.key);
    // A focused button that was hidden (the rows gave way to the points, Undo is gone) hands the focus on.
    else if (wasInside && (active.closest("[hidden]") !== null || !element.contains(active))) (nextWaiting(model.rows, rows, "") ?? drawn.prompt).focus();
  };
  drawn.undo.addEventListener("click", () => { parts.onUndo?.(); });
  element.addEventListener("keydown", (event) => { onKey(event, rows, drawn.undo); });
  drawRows();
  update(first);
  return { element, update };
}
