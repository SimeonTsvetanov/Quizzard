// The rows of the outline: one line for a round (its number or mark, its name, how many questions it has) and one for a
// question (its number, its text, its kind when it is not text, a dot when it was begun and is not finished). A row is a
// button that selects; beside it stand the handle that drags it and its "⋯". Only drawing here: what a row does with the
// keyboard is outline-keys.ts, what its "⋯" opens is ../row-menu.ts.
import { type Question, type Round, canReorder, isApart, playedRounds, shapeOf } from "@simeonts/quizzard-quiz-core";
import type { App } from "../../app/state.ts";
import { iconButton } from "../../dom/controls.ts";
import { h } from "../../dom/h.ts";
import { icon } from "../../dom/icons.ts";
import { begunCount, isBegun } from "../begun.ts";
import { questionName, roundSummary } from "../common.ts";
import { missingText } from "../missing-note.ts";
import { type CardPlace, QUESTION_ATTRIBUTE } from "../question-moves.ts";
import { shownRoundName } from "../round-name.ts";
import { questionMore, roundMore } from "../row-menu.ts";
import type { Item } from "./reconcile.ts";

/** What the outline does when a row is pressed. */
export interface RowActions {
  readonly selectQuestion: (id: string) => void;
  readonly selectRound: (id: string) => void;
  /** Opens or closes a round's questions, without selecting it. */
  readonly toggleRound: (id: string) => void;
}

/** The dot of something begun and not finished, with why in words; nothing when there is nothing to finish. */
function dot(why: string): HTMLElement[] {
  return why === "" ? [] : [h("span", { class: "quiz-desk-dot", title: why, "data-unfinished": "" }, h("span", { class: "visually-hidden" }, ` ${why}`))];
}

/** The "⋯" of a row; one Tab stop with its row (outline-keys.ts keeps `tabindex`). */
function moreButton(label: string, open: (button: HTMLElement) => void): HTMLButtonElement {
  const more = iconButton("more", label, { class: "quiz-desk-more", "data-more": "", "aria-haspopup": "dialog", tabindex: "-1" });
  more.addEventListener("click", () => { open(more); });
  return more;
}

/** What a question's row says. */
interface QuestionFacts {
  readonly n: number;
  readonly text: string;
  /** The kind's mark; `""` for a text question. */
  readonly kind: string;
  /** Why it is not finished; `""` = finished or not begun. */
  readonly missing: string;
  readonly canDrag: boolean;
}

function questionFacts(app: App, { round, question, index }: CardPlace): QuestionFacts {
  const kinds = app.env.registries.kinds;
  return {
    n: index + 1,
    text: kinds.get(question.kind)?.summary(question) ?? "",
    kind: question.kind === kinds.list()[0]?.id ? "" : question.kind,
    missing: isBegun(app, question) ? missingText(app, question) : "",
    canDrag: canReorder(round, app.env.registries),
  };
}

/** Draws a question's row. */
function questionRow(app: App, question: Question, facts: QuestionFacts, actions: RowActions): HTMLElement {
  const { t } = app;
  const kind = app.ui.kinds.get(question.kind);
  const open = h("button", { type: "button", class: "quiz-desk-open", "data-focus": `question:${question.id}`, "data-grab": "", tabindex: "-1", "aria-keyshortcuts": "Alt+ArrowUp Alt+ArrowDown" },
    h("span", { class: "quiz-desk-number", "aria-hidden": "true" }, String(facts.n)),
    h("span", { class: "visually-hidden" }, questionName(app, question, facts.n)),
    h("span", { class: "quiz-desk-text", "aria-hidden": "true", ...(facts.text === "" ? { "data-empty": "" } : {}) }, facts.text === "" ? t("desk.newQuestion") : facts.text),
    ...(facts.kind === "" ? [] : [h("span", { class: "quiz-desk-kind", "data-tone": kind?.tone ?? "none", ...(kind ? { title: t(kind.label) } : {}) }, icon(kind?.icon ?? "unknown", 16), h("span", { class: "visually-hidden" }, kind ? t(kind.label) : facts.kind))]),
    ...dot(facts.missing));
  open.addEventListener("click", () => { actions.selectQuestion(question.id); });
  const drag = facts.canDrag ? [iconButton("grip", t("question.drag", { n: facts.n }), { class: "quiz-desk-grip", "data-drag": "", tabindex: "-1" })] : [];
  const more = moreButton(t("question.more", { n: facts.n }), (button) => { questionMore(app, question.id, button); });
  return h("li", { class: "quiz-desk-row", [QUESTION_ATTRIBUTE]: question.id }, ...drag, open, more);
}

/**
 * A question's row for the outline's list.
 * @param app - the mounted creator
 * @param place - the question with its round, quiz and index
 * @param actions - what a press does
 */
export function questionItem(app: App, place: CardPlace, actions: RowActions): Item {
  const facts = questionFacts(app, place);
  return { key: place.question.id, signature: JSON.stringify(facts), build: () => questionRow(app, place.question, facts, actions) };
}

/** What a round's row says. */
interface RoundFacts {
  /** Its number among the played rounds; 0 = the tiebreak, which has a mark. */
  readonly n: number;
  readonly name: string;
  readonly kind: string;
  readonly count: number;
  /** Its questions and minutes, for its tooltip and screen readers. */
  readonly summary: string;
  readonly unfinished: number;
  readonly isOpen: boolean;
  /** Questions can stand under it: a round of one screen has none. */
  readonly hasRows: boolean;
}

function roundFacts(app: App, round: Round, isOpen: boolean): RoundFacts | null {
  const quiz = app.current?.quiz;
  if (!quiz) return null;
  const { rounds } = app.env.registries;
  const isTiebreak = isApart(round, rounds);
  return {
    n: isTiebreak ? 0 : playedRounds(quiz, rounds).indexOf(round) + 1,
    name: shownRoundName(app, quiz, round),
    kind: shapeOf(round, app.env.registries) || isTiebreak ? round.kind : "",
    count: round.questions.length,
    summary: roundSummary(app, round),
    unfinished: begunCount(app, quiz, round),
    isOpen,
    hasRows: rounds.get(round.kind)?.statesTask !== true,
  };
}

/** Draws a round's row. */
function roundRow(app: App, round: Round, facts: RoundFacts, actions: RowActions): HTMLElement {
  const { t } = app;
  const { n, name } = facts;
  const open = h("button", { type: "button", class: "quiz-desk-open", "data-focus": `round:${round.id}`, tabindex: "-1", title: facts.summary, ...(n === 0 ? {} : { "data-grab": "", "aria-keyshortcuts": "Alt+ArrowUp Alt+ArrowDown" }) },
    h("span", { class: "quiz-desk-tile", "aria-hidden": "true", ...(facts.kind === "" ? {} : { "data-round-kind": facts.kind }) }, n === 0 ? icon("tiebreak", 16) : String(n)),
    ...(n === 0 ? [] : [h("span", { class: "visually-hidden" }, `${t("round.number", { n })}: `)]),
    h("span", { class: "quiz-desk-name", "data-round-card-name": "" }, name),
    ...(facts.isOpen ? [] : dot(facts.unfinished === 0 ? "" : t("round.unfinished", { count: facts.unfinished }))),
    h("span", { class: "visually-hidden", "data-round-card-meta": "" }, ` ${facts.summary}`),
    ...(facts.hasRows ? [h("span", { class: "quiz-desk-count", "aria-hidden": "true" }, String(facts.count))] : []));
  open.addEventListener("click", () => { actions.selectRound(round.id); });
  const drag = n === 0 ? [] : [iconButton("grip", t("round.drag", { name }), { class: "quiz-desk-grip", "data-drag": "", tabindex: "-1" })];
  const fold = iconButton("right", t("desk.open", { name }), { class: "quiz-desk-fold", "data-fold": "", "aria-expanded": String(facts.isOpen), tabindex: "-1" });
  fold.addEventListener("click", () => { actions.toggleRound(round.id); });
  const more = moreButton(n === 0 ? t("tiebreak.more") : t("round.more", { name }), (button) => { roundMore(app, round.id, button); });
  return h("div", { class: "quiz-desk-row quiz-desk-row--round" }, ...drag, open, more, ...(facts.hasRows ? [fold] : []));
}

/**
 * A round's own row (its questions stand under it: outline.ts).
 * @param app - the mounted creator, the round's quiz open
 * @param round - the round
 * @param isOpen - its questions show
 * @param actions - what a press does
 */
export function roundItem(app: App, round: Round, isOpen: boolean, actions: RowActions): Item {
  const facts = roundFacts(app, round, isOpen);
  return { key: round.id, signature: JSON.stringify(facts), build: () => (facts ? roundRow(app, round, facts, actions) : h("div")) };
}
