// The first appearance of the heroes (heroes PLAN §3.4): nobody stands on the stage, then the teams walk in. Plus
// the check of the team lists every plan makes. Pure, like the planner.
import type { Plan, Step } from "./planner.ts";
import { placesOn, ranksOf } from "./route.ts";

/**
 * Throws unless two orders hold the same teams, each once.
 * @param prev - team ids, best first, before
 * @param next - the same ids after
 * @throws {@link Error} when an id repeats or the two lists do not hold the same teams
 */
export function checkTeams(prev: readonly string[], next: readonly string[]): void {
  if (new Set(prev).size !== prev.length) throw new Error("plan: duplicate team id");
  const sorted = (ids: readonly string[]): string => [...ids].sort().join("\u0000");
  if (prev.length !== next.length || sorted(prev) !== sorted(next)) throw new Error("plan: prev and next must hold the same teams");
}

/**
 * Plans the first appearance: nobody stands on the stage, then the teams walk in from place V (or the last
 * team) up to the leader, last — each through the door, waving, then into its place.
 * @param next - team ids, best first
 * @param places - places on the stage (V; default 5; held to 1–12 by {@link placesOn})
 * @param ranks - the rank of each place (shared places stand together on their block)
 * @throws {@link Error} when an id repeats
 */
export function planEntrance(next: readonly string[], places?: number, ranks?: readonly number[]): Plan {
  const V = placesOn(places);
  const shared = ranksOf(next.length, ranks);
  checkTeams(next, next);
  const count = Math.min(V, next.length);
  const steps: Step[] = [];
  next.slice(0, count).reverse().forEach((team, cycle) => {
    const place = count - cycle;
    steps.push({ kind: "enter", team, to: place, cycle }, { kind: "step-in", team, place, cycle });
  });
  steps.push({ kind: "settle", cycle: count });
  return { prev: [...next], next: [...next], V, how: "push", steps, entrance: true, ranks: { prev: shared, next: shared } };
}
