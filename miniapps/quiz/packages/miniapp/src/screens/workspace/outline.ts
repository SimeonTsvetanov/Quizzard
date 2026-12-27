// The left column: the quiz's rounds with their questions as one-line rows, always in the same place. It is brought up to
// date row by row (reconcile.ts) after every edit, so its scroll, its focus and what lies under the pointer stay. Its head
// has the eye that hides every text while others look at the screen; its foot adds a round or asks an assistant.
import { MAX_QUESTIONS_PER_ROUND, type Quiz, type Round, canAddQuestion, canReorder, isApart, playedRounds, shapeOf } from "@simeonts/quizzard-quiz-core";
import type { App } from "../../app/state.ts";
import { iconButton } from "../../dom/controls.ts";
import { h } from "../../dom/h.ts";
import { icon } from "../../dom/icons.ts";
import { QUESTION_ATTRIBUTE, moveTo } from "../question-moves.ts";
import { makeSortable } from "../reorder.ts";
import { newQuestion } from "../round.ts";
import { ROUND_ATTRIBUTE, moveRoundTo } from "../round-moves.ts";
import type { Desk, DeskPart } from "./desk.ts";
import { bindOutlineKeys, syncTabStop } from "./outline-keys.ts";
import { type RowActions, questionItem, roundItem } from "./outline-rows.ts";
import { outlineFind } from "./outline-find.ts";
import { outlineFoot } from "./outline-foot.ts";
import { type Item, reconcile } from "./reconcile.ts";
import { selectQuestion, selectRound, selectedRound } from "./selection.ts";

/** The parts of a round in the outline: its row, its questions and "+ Add question", made once and then kept up to date. */
interface RoundParts {
  readonly head: HTMLElement;
  readonly questions: HTMLElement;
  readonly add: HTMLElement;
}

const partsOf = new WeakMap<Element, RoundParts>();

/** "+ Add question" at the end of an open round; at the limit, why there is none; nothing for a fixed set. */
function addRow(app: App, round: Round): Item[] {
  const { t } = app;
  if (shapeOf(round, app.env.registries)) return [];
  if (!canAddQuestion(round)) return [{ key: "full", signature: app.lang, build: () => h("p", { class: "quiz-hint quiz-desk-full" }, t("question.limit", { max: MAX_QUESTIONS_PER_ROUND })) }];
  return [{
    key: "add", signature: app.lang,
    build: () => {
      const add = h("button", { type: "button", class: "quiz-desk-add", "data-add-question": "" }, icon("plus", 16), h("span", {}, t("question.add")));
      add.addEventListener("click", () => { newQuestion(app, round.id, "replace"); });
      return add;
    },
  }];
}

/** Makes the element of a round, once for as long as the round is in the quiz. */
function roundElement(app: App, round: Round): HTMLElement {
  const parts: RoundParts = { head: h("div", { class: "quiz-desk-round-head" }), questions: h("ol", { class: "quiz-desk-questions" }), add: h("div", { class: "quiz-desk-round-end" }) };
  const element = h("li", { class: "quiz-desk-round", [ROUND_ATTRIBUTE]: round.id, ...(isApart(round, app.env.registries.rounds) ? { "data-tiebreak-card": "" } : {}) }, parts.head, parts.questions, parts.add);
  partsOf.set(element, parts);
  if (canReorder(round, app.env.registries)) makeSortable({ list: parts.questions, attribute: QUESTION_ATTRIBUTE, isGrabbed: true, onMove: (id, to) => { moveTo(app, id, to, "[data-focus]"); } });
  return element;
}

/** One round to bring up to date. */
interface RoundNow {
  readonly quiz: Quiz;
  readonly round: Round;
  /** The questions a search found in it; `null` = nothing is searched. */
  readonly found: ReadonlySet<string> | null;
}

/** Brings one round's row, its questions and its end up to date. While something is searched, only what was found shows. */
function updateRound(desk: Desk, element: HTMLElement, { quiz, round, found }: RoundNow, actions: RowActions): void {
  const { app } = desk;
  const parts = partsOf.get(element);
  if (!parts) return;
  const isOpen = (found ? found.size > 0 : desk.openRounds.has(round.id)) && app.env.registries.rounds.get(round.kind)?.statesTask !== true;
  element.hidden = found?.size === 0;
  // A drag over questions that are out of sight would land where nobody sees.
  parts.questions.toggleAttribute("data-filtered", found !== null);
  reconcile(parts.head, [roundItem(app, round, isOpen, actions)]);
  parts.questions.hidden = !isOpen;
  parts.add.hidden = !isOpen || found !== null;
  const places = round.questions.map((question, index) => ({ quiz, round, question, index })).filter(({ question }) => found?.has(question.id) !== false);
  reconcile(parts.questions, isOpen ? places.map((place) => questionItem(app, place, actions)) : []);
  reconcile(parts.add, isOpen ? addRow(app, round) : []);
}

/** Marks what is selected; the round of a selected question is marked too, so it is found with its rows closed. */
function markSelected(app: App, rows: HTMLElement): void {
  const { route } = app;
  const focus = route.screen === "editor" ? `question:${route.question}` : `round:${route.screen === "round" ? route.round : ""}`;
  for (const row of rows.querySelectorAll("[data-focus]")) {
    if (row.getAttribute("data-focus") === focus) row.setAttribute("aria-current", "true"); else row.removeAttribute("aria-current");
  }
  const round = selectedRound(app);
  for (const element of rows.querySelectorAll(`[${ROUND_ATTRIBUTE}]`)) element.toggleAttribute("data-selected", element.getAttribute(ROUND_ATTRIBUTE) === round?.id);
}

/** The eye: hides every text of the outline (blurred in CSS) for as long as this visit of the page lasts. */
function eye(app: App, box: HTMLElement): HTMLButtonElement {
  const { view, t } = app;
  const button = iconButton("eye", t("desk.hideTexts"), { "data-hide-texts": "", "aria-pressed": String(view.hidesOutline), title: t("desk.hideTextsHint") });
  const show = (): void => {
    button.setAttribute("aria-pressed", String(view.hidesOutline));
    button.replaceChildren(icon(view.hidesOutline ? "eyeOff" : "eye"));
    box.toggleAttribute("data-questions-hidden", view.hidesOutline);
  };
  button.addEventListener("click", () => {
    view.hidesOutline = !view.hidesOutline;
    show();
  });
  show();
  return button;
}

/** The two lists: the played rounds, sorted among themselves, and the tiebreak, always last. */
function roundLists(desk: Desk): { readonly played: HTMLElement; readonly apart: HTMLElement } {
  const { app } = desk;
  const played = h("ol", { class: "quiz-desk-rounds" });
  makeSortable({ list: played, attribute: ROUND_ATTRIBUTE, isGrabbed: true, onMove: (id, to) => { moveRoundTo(app, id, to, "[data-focus]"); } });
  return { played, apart: h("ol", { class: "quiz-desk-rounds", "data-tiebreak": "" }) };
}

/**
 * Draws the outline.
 * @param desk - what the workspace's parts share
 */
export function outline(desk: Desk): DeskPart {
  const { app, signal } = desk;
  const { t } = app;
  const { played, apart } = roundLists(desk);
  const rows = h("div", { class: "quiz-desk-scroll", "data-scroller": "" }, played, apart);
  const fold = (id: string, isOpen: boolean): void => {
    if (isOpen) desk.openRounds.add(id); else desk.openRounds.delete(id);
    update();
  };
  const actions: RowActions = {
    selectQuestion: (id) => { selectQuestion(app, id, app.route.screen === "editor" && app.route.question === id ? '[data-focus="prompt"]' : `[data-focus="question:${id}"]`); },
    selectRound: (id) => { selectRound(app, id, `[data-focus="round:${id}"]`); desk.openRounds.add(id); },
    toggleRound: (id) => { fold(id, !desk.openRounds.has(id)); },
  };
  bindOutlineKeys({ app, rows, signal, fold });
  const find = outlineFind(app, update);
  const foot = outlineFoot(desk);
  const element = h("nav", { class: "quiz-desk-outline", "aria-label": t("desk.outline") });
  const hide = eye(app, element);
  const none = h("p", { class: "quiz-desk-empty", "data-outline-empty": "" }, t("desk.outlineEmpty"));
  element.append(h("div", { class: "quiz-desk-outline-head" }, h("h2", { class: "quiz-desk-title" }, t("desk.outline")), hide), find.element, none, rows, foot.element);
  let shown = "";
  function update(): void {
    const quiz = app.current?.quiz;
    if (!quiz) return;
    const { rounds } = app.env.registries;
    const items = (list: readonly Round[]): Item[] => list.map((round) => ({ key: round.id, signature: round.kind, build: () => roundElement(app, round) }));
    reconcile(played, items(playedRounds(quiz, rounds)));
    reconcile(apart, items(quiz.rounds.filter((round) => isApart(round, rounds))));
    for (const list of [played, apart]) {
      for (const child of list.children) {
        const round = quiz.rounds.find((one) => one.id === child.getAttribute(ROUND_ATTRIBUTE));
        if (round && child instanceof HTMLElement) updateRound(desk, child, { quiz, round, found: find.found(round) }, actions);
      }
    }
    markSelected(app, rows);
    syncTabStop(rows);
    find.update();
    foot.update();
    // Nothing to hide yet, and the empty column says what comes here.
    hide.hidden = quiz.rounds.length === 0;
    none.hidden = !hide.hidden;
    // What was just selected comes into sight; the column stays where it is for everything else.
    const now = JSON.stringify(app.route);
    if (now !== shown) rows.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
    shown = now;
  }
  update();
  return { element, update };
}
