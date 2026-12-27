// The workspace (docs/quiz-creator/WORKSPACE.md §3, §7): on a window at least 1100 px wide a quiz's rounds and questions,
// the one that is open, and its slide stand side by side, as tall as the window. It takes the place of the phone's steps
// quiz → round → question (deck.ts) and shows the same routes. Once it stands it is never drawn anew: `App.draw` asks it to
// bring its parts up to date (`redraw`), so selecting, an assistant's edit or an Undo moves nothing they do not change.
import "../../styles/workspace.css";
import "./desk-texts.ts";
import type { Quiz } from "@simeonts/quizzard-quiz-core";
import { isDesk, isDeskRoute } from "../../app/room.ts";
import type { App, WorkspaceView } from "../../app/state.ts";
import { h } from "../../dom/h.ts";
import { deskBar } from "./bar.ts";
import { body } from "./body.ts";
import type { Desk } from "./desk.ts";
import { deskNotes } from "./notes.ts";
import { isGuided } from "../editor-guide.ts";
import { isHeld } from "../held.ts";
import { outline } from "./outline.ts";
import { selectedRound, settleSelection, unfoldedRounds } from "./selection.ts";
import { closeQuizWindow } from "./close-window.ts";

/** The question a focus asks for, whose row must be in sight for it: `[data-focus="question:ID"]`. */
const QUESTION_FOCUS = /^\[data-focus="question:(.+)"\]$/;

/** Opens the rounds whose rows must show: the selected one's, and the one of the question about to be focused. */
function openRounds({ app, openRounds: open }: Desk, focus: string | undefined): void {
  const selected = selectedRound(app);
  if (selected) open.add(selected.id);
  const asked = QUESTION_FOCUS.exec(focus ?? "")?.[1];
  const round = app.current?.quiz.rounds.find((one) => one.questions.some((question) => question.id === asked));
  if (round) open.add(round.id);
}

/** Where a move's focus goes: "Add question" is the round's own, in its form or else at the end of its rows. */
function findFocus(app: App, element: HTMLElement, focus: string): HTMLElement | null {
  const { headerActions, headerTitle } = app.context.slots;
  const own = focus === "[data-add-question]" ? (element.querySelector<HTMLElement>("[data-round-add]") ?? element.querySelector<HTMLElement>(`[data-selected] ${focus}`)) : null;
  return own ?? [element, headerActions, headerTitle].map((place) => place?.querySelector<HTMLElement>(focus)).find((found) => found != null) ?? null;
}

/**
 * Draws the workspace of a quiz and keeps itself up to date from then on.
 * @param app - the mounted creator; `app.route` is a quiz, a round or a question
 * @param quiz - the open quiz
 */
export function workspaceScreen(app: App, quiz: Quiz): HTMLElement {
  const controller = new AbortController();
  const { lang } = app;
  settleSelection(app, quiz);
  // The guided start is over once its question was left: from then on the quiz's other tips may show.
  if (app.route.screen !== "editor" || !isGuided(app, app.route.question)) app.view.guided = null;
  const desk: Desk = {
    app, signal: AbortSignal.any([controller.signal, app.signal]), openRounds: unfoldedRounds(quiz.id), openRow: null, refreshWindow: null,
    follow() {
      bar.update();
      rounds.update();
      columns.follow();
      notes.update();
    },
  };
  openRounds(desk, undefined);
  const bar = deskBar(desk);
  const rounds = outline(desk);
  const columns = body(desk);
  const notes = deskNotes(app);
  const title = h("h1", { class: "visually-hidden", id: "quiz-quiz-title" }, quiz.name === "" ? app.t("quiz.unnamed") : quiz.name);
  const element = h("section", { class: "quiz-screen quiz-desk", "data-screen": app.route.screen, "data-workspace": "", "aria-labelledby": "quiz-quiz-title" }, title, notes.element, h("div", { class: "quiz-desk-panes" }, rounds.element, columns.element));
  let depth = app.nav.depth();
  let shown = JSON.stringify(app.route);
  const view: WorkspaceView = {
    get depth() { return depth; },
    redraw(focus) {
      const now = app.current?.quiz;
      if (desk.signal.aborted || (!isDesk() && !isHeld(app)) || !isDeskRoute(app.route) || now?.id !== quiz.id || app.lang !== lang) return false;
      settleSelection(app, now);
      if (shown !== JSON.stringify(app.route)) closeQuizWindow(app); // it led here ("2 to finish"): it would lie over what it opened
      shown = JSON.stringify(app.route);
      app.view.isEntering = false;
      depth = app.nav.depth();
      openRounds(desk, focus);
      element.dataset["screen"] = app.route.screen;
      title.textContent = now.name === "" ? app.t("quiz.unnamed") : now.name;
      columns.update(focus !== undefined);
      desk.follow();
      desk.refreshWindow?.();
      return true;
    },
    find: (focus) => findFocus(app, element, focus),
  };
  app.view.workspace = view;
  app.view.isLeavingDesk = true; // when the next screen of this quiz is a narrow one (deck.ts)
  app.view.cleanup = () => {
    controller.abort();
    columns.stop();
    bar.remove();
  };
  return element;
}
