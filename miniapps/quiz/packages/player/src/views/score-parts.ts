// Two parts of the score entry (views/score.ts): the table's names fitted with its stacked layout, and the guide to what
// the round's questions are worth.
import { roundMaxPoints } from "@simeonts/quizzard-quiz-core/play";
import { isSolo } from "../game/state.ts";
import { h } from "../render/h.ts";
import { pointsText } from "../render/slide.ts";
import type { ViewContext } from "./context.ts";
import { FITTED, fitTogether } from "./name-fit.ts";
import { roundStages } from "./special.ts";

/**
 * A Safe's "5 + 10 bonus" under each total that would be drawn below the stage's least readable size (`--qp-read`,
 * about 13 real px: a crowded or small stage) is not drawn; the points guide beside the table says what the bonus is
 * (0.45.0 review, DECISIONS 2026-12-01).
 * @param table - the score table, in the page
 */
function hideSmallGives(table: HTMLElement): void {
  table.removeAttribute("data-gives-small");
  const gives = table.querySelector(".qp-score-gives");
  if (gives === null) return;
  const style = getComputedStyle(gives);
  // `--qp-read` is 0.3 of `--qp-touch` (styles/stage.css); the host panel has neither and keeps its words.
  const read = parseFloat(style.getPropertyValue("--qp-touch")) * 0.3;
  table.toggleAttribute("data-gives-small", parseFloat(style.fontSize) < read);
}

/**
 * On an upright stage a name with a word that cannot be read whole beside its controls even drawn smaller with the
 * others ("Quizmage" in a phone's 75 px, the 2026-12-11 audit; M-01c) gives every row a line of its own for the name,
 * over the stepper and the total (`data-stacked`, styles/scores.css; views/name-fit.ts `fitTogether`). A wide stage
 * keeps a row a team.
 * @param table - the score table, in the page
 */
export function stackNames(table: HTMLElement): void {
  hideSmallGives(table);
  const isTall = table.closest('[data-shape="tall"]') !== null;
  fitTogether([...table.querySelectorAll<HTMLElement>(".qp-score-name")], (isOn) => { table.toggleAttribute("data-stacked", isOn && isTall); });
  table.setAttribute(FITTED, ""); // fitted with its stacked layout: the slot's fitNames would do it again for nothing
}

/**
 * What the round's questions are worth (AC3: the note shows at score entry): the round's points for
 * "each question", then every question that has its own.
 */
export function pointsGuide({ env, state, round }: ViewContext): HTMLElement {
  if (!round) return h("div");
  const line = (label: string, text: string): HTMLElement => h("li", { class: "qp-guide-line" }, h("span", { class: "qp-guide-label" }, label), h("span", { class: "qp-guide-points" }, text));
  const special = roundStages.get(round.kind)?.guide(env, round, isSolo(state)).map((one) => line(one.label, one.text));
  const own = round.questions.flatMap((question, index) => (question.points === undefined ? [] : [line(env.t("score.question", { n: index + 1 }), pointsText(question.points, env.labels))]));
  const lines = special ?? [line(env.t("score.each"), pointsText(round.defaults.points, env.labels)), ...own];
  return h("aside", { class: "qp-guide", ...(special ? { "data-guide": round.kind } : {}) },
    h("p", { class: "qp-guide-title" }, env.t("score.guide")),
    h("ol", { class: "qp-guide-lines" }, ...lines),
    // A special round's most is a limit ("Up to 8 points"); a standard round's questions add up to a total the host may go past.
    h("p", { class: "qp-guide-max" }, env.t(special ? "score.max" : "score.all", { points: env.labels.points(roundMaxPoints(round)) })));
}
