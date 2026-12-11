// A tiebreak question's answer (TIEBREAK-PLAN §5.3): the question, then a row per team level on first place
// with its tracker dots and its number (or right / wrong), and what the question decided. The host types the numbers
// (or marks right and wrong) on the stage or in the panel at either step; the room sees the numbers as they
// come in, but the answer, who scored, who is out and the tracker's new dots only at the reveal (step 1).
import { NUMBER_DECIMALS, type Question, parseNumber } from "@simeonts/quizzard-quiz-core/play";
import { type ShootRow, shootersAt } from "../game/shootout.ts";
import type { GameState, ShootMark } from "../game/state.ts";
import { h } from "../render/h.ts";
import { icon } from "../render/icons.ts";
import { statusLine } from "../render/status-line.ts";
import type { DrawnView, PlayEnv, ViewContext, ViewEntry } from "./context.ts";
import { kicker, pillButton, roundButton, viewRoot } from "./parts.ts";
import { hostAnswer } from "./question.ts";
import { heroesApi } from "./heroes.ts";
import { answerHeroes, fitShootout, nameOf, resultText, shootDigest, shootPlace, shownOutcome, skipButton, trackMarks } from "./shootout-parts.ts";

/** A part that follows the marks between redraws. */
interface Live {
  readonly element: HTMLElement;
  readonly sync: (state: GameState) => void;
}

/** What one team row is drawn from. */
interface RowInput {
  readonly context: ViewContext;
  readonly teamId: string;
  readonly name: string;
  /** The question's right number; `undefined` = right / wrong marks. */
  readonly target: number | undefined;
  readonly questionId: string;
}

/** Distances are measured on the decimals a number answer keeps. */
const SCALE = 10 ** NUMBER_DECIMALS;
/** The longest number a host types: the creator's Number field takes as many (and the reading stays short). */
const GUESS_MAX = 32;
/** Gives each "read as" line its own id: the stage and the host panel may draw the same team's field. */
let readCount = 0;

const markOf = (state: GameState, questionId: string, teamId: string): ShootMark | undefined => state.shootout?.marks[questionId]?.[teamId];

/** A number as the game's language writes it, with up to 3 decimals. */
function numberText(env: PlayEnv, value: number): string {
  return env.labels.formatNumber?.(value) ?? String(value);
}

/** What the room reads of a closest-number mark: the number or "No answer" (a right / wrong mark shows only as the reveal's sign). */
function guessText(env: PlayEnv, mark: ShootMark | undefined, isNumber: boolean): string {
  if (!isNumber) return "";
  if (typeof mark === "number") return numberText(env, mark);
  return mark === false ? env.t("shootout.noAnswer") : "";
}

/** The host's field for a team's number, read in the game's language with "read as …" beside it. */
function numberEntry({ context, teamId, name, questionId }: RowInput): Live {
  const { env } = context;
  readCount += 1;
  const readId = `qp-shoot-read-${String(readCount)}`;
  // The "read as" line describes the field (read with it, not on every key: no live region), as the creator's Number editor.
  const read = h("span", { class: "qp-shoot-read", id: readId, "data-shoot-read": teamId });
  const field = h("input", { type: "text", inputmode: "decimal", class: "qp-shoot-field", maxlength: String(GUESS_MAX), autocomplete: "off", "aria-label": env.t("shootout.guess", { team: name }), "aria-describedby": readId, "data-shoot-field": teamId, "data-focus": `shoot:${teamId}` });
  const none = pillButton("x", env.t("shootout.noAnswer"), { "aria-label": env.t("shootout.noAnswerName", { team: name }), "data-shoot-none": teamId, "data-focus": `shoot-none:${teamId}` });
  let mark: ShootMark | undefined;
  const send = (value: ShootMark | null): void => { env.dispatch({ type: "shootMark", questionId, teamId, value }); };
  const readOut = (): number | null => {
    const typed = field.value.trim();
    const value = typed === "" ? null : parseNumber(typed, env.lang);
    const said = typed === "" ? "" : env.t("shootout.invalid");
    read.textContent = value === null ? said : env.t("shootout.readAs", { value: numberText(env, value) });
    // `aria-invalid` with no value is read as "false" by some browsers: always "true" or gone.
    if (typed !== "" && value === null) field.setAttribute("aria-invalid", "true");
    else field.removeAttribute("aria-invalid");
    return value;
  };
  const commit = (): void => {
    const value = readOut();
    if (field.value.trim() === "") send(null);
    else if (value !== null) send(value);
  };
  field.addEventListener("input", readOut);
  field.addEventListener("change", commit);
  field.addEventListener("keydown", (event) => { if (event.key === "Enter") commit(); });
  none.addEventListener("click", () => { send(mark === false ? null : false); });
  const sync = (state: GameState): void => {
    mark = markOf(state, questionId, teamId);
    none.setAttribute("aria-pressed", String(mark === false));
    if (document.activeElement === field) return;
    field.value = typeof mark === "number" ? numberText(env, mark) : "";
    readOut();
  };
  sync(context.state);
  return { element: h("span", { class: "qp-shoot-entry" }, h("span", { class: "qp-shoot-type" }, field, read), none), sync };
}

/** The host's right / wrong buttons for a team. */
function markEntry({ context, teamId, name, questionId }: RowInput): Live {
  const { env } = context;
  const right = roundButton("check", env.t("shootout.right", { team: name }), { "data-shoot-right": teamId, "data-focus": `shoot-right:${teamId}` });
  const wrong = roundButton("x", env.t("shootout.wrong", { team: name }), { "data-shoot-wrong": teamId, "data-focus": `shoot-wrong:${teamId}` });
  let mark: ShootMark | undefined;
  right.addEventListener("click", () => { env.dispatch({ type: "shootMark", questionId, teamId, value: mark === true ? null : true }); });
  wrong.addEventListener("click", () => { env.dispatch({ type: "shootMark", questionId, teamId, value: mark === false ? null : false }); });
  const sync = (state: GameState): void => {
    mark = markOf(state, questionId, teamId);
    right.setAttribute("aria-pressed", String(mark === true));
    wrong.setAttribute("aria-pressed", String(mark === false));
  };
  sync(context.state);
  return { element: h("span", { class: "qp-shoot-entry" }, right, wrong), sync };
}

/** At the reveal: how far a number was ("12 off") and, once the question counts, a tick for a scorer and a cross for the others. */
function verdict(env: PlayEnv, mark: ShootMark | undefined, target: number | undefined, row: ShootRow, teamId: string): HTMLElement {
  const off = typeof mark === "number" && target !== undefined ? env.t("shootout.off", { n: numberText(env, Math.round(Math.abs(mark - target) * SCALE) / SCALE) }) : "";
  const sign = row.counted ? [icon(row.scored.includes(teamId) ? "check" : "x", 28)] : [];
  return h("span", { class: "qp-shoot-verdict" }, ...sign, off);
}

/** One team's row: its hero's place, name and number or mark; at the reveal whether it scored or is out. */
function teamRow(input: RowInput, isEditable: boolean): Live {
  const { context, teamId, name, target, questionId } = input;
  const { env, state } = context;
  const shown = shownOutcome(state);
  const row = shown.rows.find((one) => one.questionId === questionId);
  const isIn = shootersAt(state, questionId).includes(teamId);
  const flags = { ...(row?.counted === true && row.scored.includes(teamId) ? { "data-scored": "" } : {}), ...(row?.out.includes(teamId) === true ? { "data-out": "" } : {}), ...(isIn ? {} : { "data-gone": "" }) };
  const guess = h("span", { class: "qp-shoot-guess", "data-shoot-guess": teamId });
  const makeEntry = target === undefined ? markEntry : numberEntry;
  const entry = isEditable && isIn ? makeEntry(input) : null;
  // The team's dots stand in its own row: twelve rows and a tracker of twelve more would not fit a phone.
  // With the heroes, the shootout's winner wears the tie's crown over its hero (their scene puts the hero in).
  const crown = shown.winner === teamId && heroesApi(context) !== null ? [h("span", { class: "qp-tie-crown" }, icon("crown", 40))] : [];
  const label = h("span", { class: "qp-shoot-label" }, h("span", { class: "qp-shoot-hero", "aria-hidden": "true" }, ...crown), h("span", { class: "qp-shoot-name" }, name), trackMarks(env, state, teamId, shown));
  const parts = [label, entry?.element ?? guess];
  if (!isIn) guess.textContent = env.t("shootout.out");
  if (row !== undefined && isIn) parts.push(verdict(env, markOf(state, questionId, teamId), target, row, teamId));
  const sync = (next: GameState): void => {
    entry?.sync(next);
    if (isIn) guess.textContent = guessText(env, markOf(next, questionId, teamId), target !== undefined);
  };
  sync(state);
  return { element: h("li", { class: "qp-shoot-row", "data-shoot-team": teamId, ...flags }, ...parts), sync };
}

/** The rows of the teams level on first place, each with its entry for the host. */
function teamRows(context: ViewContext, question: Question, isEditable: boolean): Live {
  const { state, screen } = context;
  const rows = shownOutcome(state).contenders.map((teamId) => teamRow({ context, teamId, name: nameOf(state, teamId), target: screen.target, questionId: question.id }, isEditable));
  // From four teams on, two columns on a wide stage (an upright one keeps one column of two-line rows).
  const list = h("ol", { class: "qp-shoot-rows", ...(rows.length >= 4 ? { "data-split": "" } : {}) }, ...rows.map((row) => row.element));
  return { element: list, sync: (next) => { for (const row of rows) row.sync(next); } };
}

/**
 * The host's line under it all: what to do until the question counts, and the way to the tie screen while the
 * shootout is open (C-03: once it has a winner, Next goes on and a skip would only hide the result).
 */
function hostLine(context: ViewContext): HTMLElement {
  const { env, state, screen } = context;
  const shown = shownOutcome(state);
  const isDone = shown.rows.find((row) => row.questionId === screen.questionId)?.counted === true;
  const hint = isDone ? [] : [h("p", { class: "qp-hint" }, env.t(screen.target === undefined ? "shootout.hintMark" : "shootout.hintNumber"))];
  return h("div", { class: "qp-shoot-host" }, ...hint, ...(shown.winner === null ? [skipButton(env)] : []));
}

/** The answer box: the right answer and its explanation, from the reveal on. */
function answerBox(context: ViewContext): HTMLElement[] {
  const answer = context.state.step >= 1 ? hostAnswer(context) : null;
  if (answer === null) return [];
  const explanation = answer.explanation === "" ? [] : [h("p", { class: "qp-shoot-explanation" }, answer.explanation)];
  return [h("div", { class: "qp-shoot-answer", "data-shoot-answer": "" }, h("p", { class: "qp-shoot-right" }, answer.text), ...explanation)];
}

/**
 * Reads the result out once, at the reveal that brought it (on the live stage's status line: the view is drawn
 * anew with its result, and a text that comes with its element is not read out); `layout` calls it, often.
 * @returns the view's layout part and its end, which empties the line
 */
function announcer(root: HTMLElement, result: string, isNew: boolean): { readonly say: () => void; readonly destroy: () => void } {
  let status: HTMLElement | null = null;
  return {
    say: () => {
      if (!isNew || result === "" || status !== null) return;
      status = statusLine(root);
      if (status !== null) status.textContent = result;
    },
    destroy: () => { if (status !== null) status.textContent = ""; },
  };
}

/** From this many teams on, the host's controls on the stage are the smaller size that still meets WCAG 2.2 AA (styles/shootout.css). */
const CROWDED_FROM = 7;

/** The answer of a tiebreak question, each team's number or mark, the tracker and the result. */
export const shootoutAnswerView: ViewEntry = {
  id: "shootout-answer",
  structure: shootDigest,
  stage: (context) => {
    const { env, state, screen, question, canEdit } = context;
    if (!question) return { element: viewRoot("shootout-answer") };
    const shown = shownOutcome(state);
    const rows = teamRows(context, question, canEdit);
    const result = resultText(env, state, shown.rows.find((row) => row.questionId === question.id), shown.winner);
    const body = h("div", { class: "qp-shoot-body" },
      h("p", { class: "qp-shoot-prompt" }, question.prompt.trim() === "" ? env.labels.emptyPrompt : question.prompt),
      ...answerBox(context), rows.element,
      ...(result === "" ? [] : [h("p", { class: "qp-shoot-result", "data-shoot-result": "" }, result)]));
    const root = viewRoot("shootout-answer", h("header", { class: "qp-view-head" }, kicker(env.t("shootout.kicker", { n: shootPlace(state, screen) }))), body);
    root.setAttribute("data-shoot-mode", screen.target === undefined ? "mark" : "number");
    root.toggleAttribute("data-crowded", shown.contenders.length >= CROWDED_FROM);
    if (canEdit) root.append(hostLine(context));
    const heroes = answerHeroes(context, question.id);
    const said = announcer(root, result, heroes.react === true);
    return { element: root, sync: rows.sync, layout: () => { fitShootout(root); said.say(); }, destroy: said.destroy, heroes: { shootout: heroes } };
  },
  answer: hostAnswer,
  panel: (context): DrawnView | null => {
    if (!context.question) return null;
    const rows = teamRows(context, context.question, true);
    return { element: h("div", { class: "qp-shoot-panel" }, rows.element, hostLine(context)), sync: rows.sync };
  },
};
