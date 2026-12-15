// The Golden pyramid's question screen (Moni 2026-11-26): the pyramid beside all four questions at once,
// each with how many answers it asks for, under one timer — the teams work through them in their own
// order. The answers follow one by one on their own slides; played alone, each question has its field (pyramid-solo.ts).
import { type Round, pyramidAsks } from "@simeonts/quizzard-quiz-core/play";
import { isSolo } from "../game/state.ts";
import { h } from "../render/h.ts";
import { pyramidFigure } from "../render/rounds/pyramid.ts";
import type { PlayEnv, ViewEntry } from "./context.ts";
import { kicker, roundLine, viewRoot } from "./parts.ts";
import { pyramidFields, pyramidPanel } from "./pyramid-solo.ts";

/**
 * One question of the pyramid: its number as a gold block, its text and how many answers it asks for — played alone,
 * the field the answers are typed in, in that line's place.
 */
function line(env: PlayEnv, round: Round, index: number, field: HTMLElement | undefined): HTMLElement {
  const question = round.questions[index];
  const prompt = question?.prompt.trim() ?? "";
  return h("li", { class: "qp-pyramid-line", "data-pyramid-question": String(index + 1) },
    h("span", { class: "qp-pyramid-number", "aria-hidden": "true" }, String(index + 1)),
    h("span", { class: "qp-pyramid-words" },
      h("span", { class: "qp-pyramid-prompt" }, prompt === "" ? env.labels.emptyPrompt : prompt),
      field ?? h("span", { class: "qp-pyramid-asks" }, env.t("special.write", { count: pyramidAsks(index) }))));
}

/**
 * The pyramid with every question of the round at once. Played alone each question has a field that opens the entry
 * window (SOLO-SPEC §8 P1, P2); with the audience's window open those fields are in the host's panel (P7).
 */
export const pyramidView: ViewEntry = {
  id: "pyramid",
  tile: ({ env }) => ({ mark: env.t("tile.questions"), name: env.t("tile.questions") }),
  structure: (state) => (isSolo(state) ? "solo" : ""),
  stage: (context) => {
    const { env, round, clock } = context;
    if (!round) return { element: viewRoot("pyramid") };
    const solo = pyramidFields(context);
    const figure = pyramidFigure(round.questions.length, () => "current", env.t("special.pyramidName"));
    const top = h("div", { class: "qp-pyramid-top" }, kicker(...roundLine(env, round)), ...(clock ? [clock] : []));
    const list = h("ol", { class: "qp-pyramid-lines" }, ...round.questions.map((_, index) => line(env, round, index, solo?.fields[index])));
    const element = viewRoot("pyramid",
      h("div", { class: "qp-pyramid-figure", "aria-hidden": "true" }, figure),
      // Alone a question has exactly as many fields as it asks for: the rule about writing more has nothing to say.
      h("div", { class: "qp-pyramid-side" }, top, list, ...(isSolo(context.state) ? [] : [h("p", { class: "qp-pyramid-rule" }, env.t("special.overRule"))])));
    // Four long questions are drawn smaller, step by step, until all of them are on the screen; "Write 2 answers" and a
    // field keep the stage's least size and a finger's height (`--qp-fit`, styles/special.css: D-14 found the line at 3
    // real px).
    const layout = (): void => {
      list.style.removeProperty("zoom");
      list.style.removeProperty("--qp-fit");
      for (let fit = 0.95; element.scrollHeight > element.clientHeight + 1 && fit >= 0.45; fit -= 0.05) {
        list.style.setProperty("zoom", fit.toFixed(2));
        list.style.setProperty("--qp-fit", fit.toFixed(2));
      }
    };
    return { element, layout, ...(solo ? { sync: solo.sync } : {}) };
  },
  panel: (context) => (context.round ? pyramidPanel(context, context.round) : null),
};
