// The shootout's opening and its questions (TIEBREAK-PLAN §5.3). "Tiebreak!" says who is level, the rules and
// shows the tracker; the host can skip to the tie screen from here. Each tiebreak question is the shared slide
// with "Tiebreak · Question n" on top and no points. With the heroes off the heading comes in by itself
// (styles/shootout.css); with them on, their march to the line does (heroes/scenes/shootout.ts).
import { leaders, roundsTotal } from "../game/scores.ts";
import { h } from "../render/h.ts";
import type { DrawnView, ViewContext, ViewEntry } from "./context.ts";
import { heroesOn } from "./heroes.ts";
import { heading, kicker, viewRoot } from "./parts.ts";
import { hostAnswer, slideOf, slideView } from "./question.ts";
import { fitShootout, shootDigest, shownOutcome, skipButton, tracker } from "./shootout-parts.ts";

/** The rules line: the author's own words for the round, else the stage's — with the knock-out rule from three teams on. */
function rulesText({ env, round }: ViewContext, contenders: number): string {
  const own = round?.rules?.trim() ?? "";
  if (own !== "") return own;
  return contenders >= 3 ? `${env.t("shootout.rules")} ${env.t("shootout.knockout")}` : env.t("shootout.rules");
}

/** The host's part of a shootout screen: the way to the tie screen. */
function skipRow(context: ViewContext): DrawnView {
  return { element: h("div", { class: "qp-shoot-host" }, skipButton(context.env)) };
}

/** "Tiebreak!": the teams level on first place, the rules and the tracker. */
export const shootoutView: ViewEntry = {
  id: "shootout",
  structure: shootDigest,
  stage: (context) => {
    const { env, state, canEdit } = context;
    const shown = shownOutcome(state);
    const points = env.labels.points(roundsTotal(state, leaders(state)[0]?.id ?? ""));
    const title = heading(env.t("shootout.title"), "qp-shoot-title");
    const body = h("div", { class: "qp-shoot-body" }, h("p", { class: "qp-shoot-rules" }, rulesText(context, shown.contenders.length)), tracker(env, state, shown));
    const root = viewRoot("shootout", h("header", { class: "qp-view-head" }, kicker(env.t("shootout.sub", { count: shown.contenders.length, points })), title), body);
    // Without heroes the heading itself is the entrance.
    root.toggleAttribute("data-plain", !heroesOn(context));
    if (canEdit) root.append(skipRow(context).element);
    return { element: root, layout: () => { fitShootout(root); }, heroes: { shootout: { teams: shown.contenders } } };
  },
  panel: skipRow,
};

/** One tiebreak question with its timer: the shared slide; the host can skip to the tie screen. */
export const shootoutQuestionView: ViewEntry = {
  id: "shootout-question",
  stage: (context) => {
    const view = slideView(context, slideOf(context, false, context.clock ?? undefined));
    if (context.canEdit) view.element.append(h("div", { class: "qp-shoot-host", "data-over-slide": "" }, skipButton(context.env)));
    return view;
  },
  answer: hostAnswer,
  panel: skipRow,
};

