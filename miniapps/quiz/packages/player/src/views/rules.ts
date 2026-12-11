import { type Round, effectiveSeconds, roundMaxPoints } from "@simeonts/quizzard-quiz-core/play";
import { isSolo } from "../game/state.ts";
import { h } from "../render/h.ts";
import { pointsText } from "../render/slide.ts";
import type { PlayEnv, ViewEntry } from "./context.ts";
import { chip, heading, kicker, roundCount, viewRoot } from "./parts.ts";
import { roundStages } from "./special.ts";

/** How the round is played, as chips: its questions, their time and its points. */
function chips(env: PlayEnv, round: Round): HTMLElement {
  const isSpecial = roundStages.has(round.kind);
  const points = isSpecial ? env.t("special.allPoints", { points: env.labels.points(roundMaxPoints(round)) }) : pointsText(round.defaults.points, env.labels);
  // A round of one screen (a task) has its time, not "1 question" and a time "per question".
  if (isSpecial && round.questions.length === 1) return h("div", { class: "qp-chips" }, chip("time", env.labels.seconds(round.questions[0] ? effectiveSeconds(round, round.questions[0]) : round.defaults.seconds)), chip("points", points, "gold"));
  return h("div", { class: "qp-chips" },
    chip("scores", env.t("title.questions", { count: round.questions.length })),
    chip("time", env.t("round.each", { time: env.labels.seconds(round.defaults.seconds) })),
    chip("points", points, "gold"));
}

/** From these many characters a round's rules text is set a step smaller (`data-length`), then another. */
const RULES_STEPS = { m: 200, l: 400 } as const;

/**
 * The size step of a round's rules text by its length: up to 600 characters are read whole on the stage (C-04,
 * 2026-12-11), so a longer text is set smaller instead of being cut — and scrolls where even that does not fit.
 * @param text - the rules text, trimmed
 * @returns `"s"`, `"m"` (more than 200 characters) or `"l"` (more than 400)
 */
export function rulesLength(text: string): "s" | "m" | "l" {
  if (text.length > RULES_STEPS.l) return "l";
  return text.length > RULES_STEPS.m ? "m" : "s";
}

/** The round's own rules text, when it has one. */
function rulesText(round: Round): HTMLElement[] {
  const rules = round.rules?.trim() ?? "";
  return rules === "" ? [] : [h("p", { class: "qp-rules-text", "data-length": rulesLength(rules) }, rules)];
}

/** A special round's opening: its picture beside the chips, the short rules and the round's own text. */
function intro(env: PlayEnv, round: Round, alone: boolean): HTMLElement | null {
  const stage = roundStages.get(round.kind);
  if (!stage) return null;
  const lines = stage.rules(env, round, alone).map((line) => h("li", { class: "qp-intro-rule" }, line));
  return h("div", { class: "qp-intro", "data-intro": round.kind },
    h("div", { class: "qp-intro-figure", "aria-hidden": "true" }, stage.figure(env, round)),
    h("div", { class: "qp-intro-text" }, chips(env, round), h("ul", { class: "qp-intro-rules" }, ...lines), ...rulesText(round)));
}

/** The round's opening: its number and name, how it is played and, when it has them, its rules. */
export const rulesView: ViewEntry = {
  id: "rules",
  tile: ({ env }) => ({ mark: env.t("tile.rules"), name: env.t("tile.rules") }),
  stage: ({ env, state, round }) => {
    if (!round) return { element: viewRoot("rules") };
    const special = intro(env, round, isSolo(state));
    if (special) return { element: viewRoot("rules", kicker(...roundCount(env, round)), heading(round.name), special) };
    return { element: viewRoot("rules", kicker(...roundCount(env, round)), heading(round.name), chips(env, round), ...rulesText(round)) };
  },
};
