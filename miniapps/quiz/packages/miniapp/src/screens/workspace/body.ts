// The middle and the right column: the pane of what is selected (question-pane.ts, round-pane.ts, or the start of an empty
// quiz). The same pane stays while the same thing is selected and brings itself up to date; another one takes its place
// only when something else is selected. Ctrl/Cmd+Enter goes on as the button at the form's foot does, Alt+↑ and Alt+↓ walk
// the questions — the editor's keys, for whoever writes without a mouse.
import { findQuestion, findRound } from "@simeonts/quizzard-quiz-core";
import { h } from "../../dom/h.ts";
import { neighbour } from "../editor-head.ts";
import { placeOf } from "../question-moves.ts";
import type { Desk } from "./desk.ts";
import type { Pane } from "./pane.ts";
import { questionPane } from "./question-pane.ts";
import { roundPane } from "./round-pane.ts";
import { selectQuestion } from "./selection.ts";
import { startPane } from "./start-pane.ts";

/** The two columns. */
export interface Body {
  readonly element: HTMLElement;
  readonly update: (isAsked: boolean) => void;
  readonly follow: () => void;
  readonly stop: () => void;
}

/** Builds the pane of the route; the route was settled, so what it names is there. */
function paneOf(desk: Desk): Pane | null {
  const { route, current } = desk.app;
  if (!current) return null;
  const question = route.screen === "editor" ? findQuestion(current.quiz, route.question)?.question : undefined;
  if (question) return questionPane(desk, question);
  const round = route.screen === "round" ? findRound(current.quiz, route.round) : undefined;
  return round ? roundPane(desk, round) : startPane(desk);
}

/** The editor's keys: they work anywhere in the two columns. */
function bindKeys({ app, signal }: Desk, element: HTMLElement, pane: () => Pane | null): void {
  element.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      if (!event.repeat) pane()?.go(); // a held key adds one question, not ten
      return;
    }
    if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown") || app.route.screen !== "editor") return;
    event.preventDefault();
    const place = placeOf(app, app.route.question);
    const to = place && neighbour(place, event.key === "ArrowUp" ? -1 : 1);
    if (to !== undefined) selectQuestion(app, to, '[data-focus="prompt"]');
  }, { signal });
}

/**
 * Draws the two columns.
 * @param desk - what the workspace's parts share
 */
export function body(desk: Desk): Body {
  const { app } = desk;
  const element = h("div", { class: "quiz-desk-body" });
  let shown = "";
  let pane: Pane | null = null;
  const update = (isAsked: boolean): void => {
    const now = JSON.stringify(app.route);
    if (now === shown) {
      pane?.update(isAsked);
      pane?.follow();
      return;
    }
    shown = now;
    pane?.stop();
    pane = paneOf(desk);
    element.toggleAttribute("data-start", app.route.screen === "quiz");
    element.replaceChildren(...(pane ? [pane.middle, pane.side] : []));
  };
  update(false);
  bindKeys(desk, element, () => pane);
  return { element, update, follow: () => { pane?.follow(); }, stop: () => { pane?.stop(); } };
}
