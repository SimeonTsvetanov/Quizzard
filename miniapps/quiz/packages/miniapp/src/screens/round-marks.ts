// What a round's card says at a glance, under its name: a special round's badge, one dot per question in
// its kind's colour and, when some are not finished, their count. Shared by the rounds' cards (quiz.ts)
// and the tiebreak's card (tiebreak-card.ts), which quiz.ts draws — so it lives in neither.
import { type Round, unfinishedCount } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { h } from "../dom/h.ts";
import { kindBadge } from "../round-kinds-ui.ts";

/** Most kind dots on a round card; the rest is "+n". */
const MAX_DOTS = 14;

/** One dot per question, in its kind's colour — a round read at a glance. */
function kindDots(app: App, round: Round): HTMLElement {
  const dots = round.questions.slice(0, MAX_DOTS).map((question) => h("span", { class: "quiz-dot", "data-tone": app.ui.kinds.get(question.kind)?.tone ?? "none" }));
  const row = h("span", { class: "quiz-dots", "aria-hidden": "true" }, ...dots);
  if (round.questions.length > MAX_DOTS) row.append(h("span", { class: "quiz-dots-more" }, `+${String(round.questions.length - MAX_DOTS)}`));
  return row;
}

/**
 * The marks line of a round's card: badge, kind dots and the "2 not finished" badge.
 * @param app - the mounted creator
 * @param round - the round
 */
export function roundMarks(app: App, round: Round): HTMLElement {
  const unfinished = unfinishedCount(round, app.env.registries);
  const badge = kindBadge(app, round);
  return h("span", { class: "quiz-round-marks" },
    ...(badge ? [badge] : []),
    kindDots(app, round),
    ...(unfinished > 0 ? [h("span", { class: "quiz-badge", "data-unfinished-count": String(unfinished) }, app.t("round.unfinished", { count: unfinished }))] : []));
}
