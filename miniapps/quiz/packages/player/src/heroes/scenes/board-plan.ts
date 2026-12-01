// What the hero stage of the board after a round plays (heroes PLAN §3.4), decided from the standings alone so
// every window that shows the same game plays the same scene. Before anyone has a point the heroes stand in a
// row; the first round with points is an entrance; later rounds play the change from the order before the round
// to the order after it (the planner's push and magic, mixed by the scene's seed) — an unchanged order is the
// standings scene (the heroes applaud); a round without a single point shows the end state only. Teams level on
// points share their place's block, before the round and after it (H-14). Pure.
import type { HeroStanding, HeroTeam, Lang } from "../../hero-types.ts";
import { type Plan, plan, planEntrance, sceneSeed } from "../director/planner.ts";
import { type Part, fill, moreOnPodium, teamName, textOf, wordsOf } from "../words/fill.ts";

/**
 * The places on the board's stage: blocks 1–3, ground spots 4–5 (fewer teams, fewer places) — more only when the
 * team on place 5 shares a podium place: every team level with it stands on that block too.
 */
export const BOARD_PLACES = 5;

/** What the board's heroes show: a row, the end state at rest, or a scene to play. */
export type BoardScene =
  | { readonly kind: "row"; readonly order: readonly string[] }
  | { readonly kind: "rest"; readonly order: readonly string[]; readonly ranks: readonly number[] }
  | { readonly kind: "entrance" | "change" | "standings"; readonly plan: Plan };

/**
 * Returns the places on the board's stage for a number of teams: one per team, {@link BOARD_PLACES} at most — and
 * past that every team level on points with place 5's when they share a podium place, in any of the orders given
 * (6 level on 1st: all six stand on block 1; teams level on 4th or 5th past place 5 stay in the list).
 * @param teams - how many teams play
 * @param orders - the rank of each place, best first, of each order the stage shows (before and after a round)
 */
export function boardPlaces(teams: number, ...orders: readonly (readonly number[])[]): number {
  const base = Math.max(1, Math.min(BOARD_PLACES, teams));
  let places = base;
  for (const ranks of orders) {
    const last = ranks[base - 1];
    // Only a podium block holds them all; teams level on a ground mark past place 5 stay in the list.
    if (last === undefined || last > 3) continue;
    let end = base;
    while (end < Math.min(teams, ranks.length) && ranks[end] === last) end += 1;
    places = Math.max(places, end);
  }
  return places;
}

/**
 * Returns the order of the teams before the round (team ids, best first): by the totals before it, teams level
 * on points in the order they were entered — as the standings of the round before ordered them.
 * @param teams - the game's teams, in the order they were entered
 * @param lines - the standings after the round
 */
export function orderBefore(teams: readonly HeroTeam[], lines: readonly HeroStanding[]): string[] {
  const before = new Map(lines.map((line) => [line.team.id, line.total - line.gained]));
  return teams.map((team) => team.id).filter((id) => before.has(id)).sort((a, b) => (before.get(b) ?? 0) - (before.get(a) ?? 0));
}

/**
 * Returns the competition ranks of points in order, best first: level points share a rank, the next one skips
 * (10, 10, 7 → 1, 1, 3) — as the standings rank the teams.
 * @param points - the points of each team, best first
 */
export function ranksOfPoints(points: readonly number[]): number[] {
  const ranks: number[] = [];
  points.forEach((value, index) => { ranks.push(index > 0 && value === points[index - 1] ? (ranks[index - 1] ?? 1) : index + 1); });
  return ranks;
}

/**
 * Returns what the board's stage shows for the standings after a round.
 * @param teams - the game's teams, in the order they were entered
 * @param lines - the standings after the round, best first
 * @param roundId - the round (it seeds the mix of push and magic)
 */
export function boardScene(teams: readonly HeroTeam[], lines: readonly HeroStanding[], roundId: string): BoardScene {
  const next = lines.map((line) => line.team.id);
  const ranks = lines.map((line) => line.rank);
  if (lines.every((line) => line.total <= 0)) return { kind: "row", order: teams.map((team) => team.id) };
  if (lines.every((line) => line.total - line.gained <= 0)) return { kind: "entrance", plan: planEntrance(next, boardPlaces(lines.length, ranks), ranks) };
  if (lines.every((line) => line.gained <= 0)) return { kind: "rest", order: next, ranks };
  const prev = orderBefore(teams, lines);
  const before = new Map(lines.map((line) => [line.team.id, line.total - line.gained]));
  const prevRanks = ranksOfPoints(prev.map((id) => before.get(id) ?? 0));
  const V = boardPlaces(lines.length, prevRanks, ranks);
  const scene = plan(prev, next, { V, how: "mixed", seed: sceneSeed(roundId, prev, next), ranks: { prev: prevRanks, next: ranks } });
  const isSame = prev.every((id, index) => id === scene.next[index]);
  return { kind: isSame ? "standings" : "change", plan: scene };
}

/**
 * Returns what the stage's status line reads out once per arrival: "After History: 1. Owls, 2. Foxes, 3. Bears"
 * (the podium, shared places as the list shows them); "Standings: …" without a round.
 * @param lang - the quiz's language
 * @param lines - the standings after the round, best first
 * @param roundName - the round's name
 */
export function boardAnnouncement(lang: Lang, lines: readonly HeroStanding[], roundName: string | undefined): string {
  const words = wordsOf(lang);
  const list: Part[] = [];
  lines.slice(0, 3).forEach((line, index) => {
    list.push(`${index > 0 ? ", " : ""}${String(line.rank)}. `, ...teamName(lang, line.team.name));
  });
  const more = moreOnPodium(lines.map((line) => line.rank));
  if (more > 0) list.push(`, ${textOf(fill(words.more, { n: more }))}`);
  return textOf(roundName === undefined ? fill(words.scene.standings, { list }) : fill(words.live.after, { round: roundName, list }));
}
