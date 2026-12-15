// The question's points, once every answer is marked and before "Next" puts them on the board (online SPEC B6, B3;
// screen H5c): one line a team in the teams' order, never a ranking (the standings are the board's) — its head, its name
// cut with "…", how many of its answers were right and its "+n".
import { h } from "@simeonts/quizzard-quiz-player/kit";
import { type HostWords, fill } from "../i18n/index.ts";
import type { MarkingTeam, TeamPoints } from "./marking-model.ts";

/** What the lines are drawn with. */
export interface PointsParts {
  readonly words: HostWords;
  readonly head: (team: MarkingTeam) => HTMLElement | null;
}

/** "Right", "Wrong", "No answer", or "3 of 4 right" for a list. */
function detailOf(points: TeamPoints, words: HostWords): string {
  if (points.of > 1) return fill(words.itemsRight, { n: points.right, of: points.of });
  if (points.isNone) return words.noAnswer;
  return points.right > 0 ? words.markRight : words.markWrong;
}

/** One team's line. */
function pointsRow(points: TeamPoints, parts: PointsParts): HTMLLIElement {
  const { team } = points;
  const gain = points.gain === null ? [] : [h("span", { class: "qp-points-gain" }, `+${String(points.gain)}`)];
  return h("li", { class: "qp-points-row", "data-team": team.id },
    ...[parts.head(team)].filter((head) => head !== null),
    h("span", { class: "qp-points-name", title: team.name }, team.name),
    h("span", { class: "qp-points-detail" }, detailOf(points, parts.words)),
    ...gain);
}

/**
 * Draws the teams' points of the question into a list (its lines replaced).
 * @param list - the list
 * @param points - each team's points
 * @param parts - the words and the heads
 */
export function drawPoints(list: HTMLElement, points: readonly TeamPoints[], parts: PointsParts): void {
  list.replaceChildren(...points.map((each) => pointsRow(each, parts)));
}
