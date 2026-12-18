// The heroes of a tiebreak answer (TIEBREAK-PLAN §6): a small hero in each team row's slot (`.qp-shoot-hero`,
// beside the name; the view puts the winner's crown there). They stand still: an answer is a score-entry screen,
// and only the winner moves for long (a cheer, the one loop here). When the stage has just shown a question's result
// (the reveal, or a mark corrected after it: `react`, worked out by the view) the teams that scored cheer and those
// that missed sulk for a moment, and each team it knocked out trudges once; then they stand still again. Nothing
// before the reveal (the view hands no result until then), in previews or under reduced motion.
import type { HeroMode, HeroShootout, HeroTeam, SceneHeroes } from "../../hero-types.ts";
import { heroOf } from "../../game/cast.ts";
import { type Figure, createFigure } from "../rig/figure.ts";
import { type AnimationName, play, prefersReducedMotion, stopAnimation } from "../rig/play.ts";
import { growReset, growUp, overflows } from "./fit.ts";
import { createTimers } from "./start.ts";

/** What the heroes of an answer are drawn from. */
export interface ShootoutReactionsOptions {
  readonly mode: HeroMode;
  /** The game's teams in the order they were entered (their heroes). */
  readonly teams: readonly HeroTeam[];
  /** The teams in at the question and the result the screen shows. */
  readonly shootout: HeroShootout;
  /** The answer view's root, with a `[data-shoot-team]` row per level team. */
  readonly root: HTMLElement;
}

/** The most a shootout's heroes grow (`--qh-grow`) into the room its body leaves (Moni 2026-12-18: the accent). */
export const SHOOT_GROW_MAX = 1.5;

/**
 * Whether anything of a shootout view is lost: its body taller than its box, or an answer's rows than theirs (twelve
 * rows on a phone scroll, and their heroes keep their least size then).
 * @param root - the view's root, in the page
 */
export function isShootCut(root: HTMLElement): boolean {
  return overflows(root.querySelector<HTMLElement>(".qp-shoot-body")) || overflows(root.querySelector<HTMLElement>(".qp-shoot-rows"));
}

/** A cheer or a sulk lasts this long. */
export const REACT_MS = 1600;
/** One cycle of the trudge (the pack's `trudge` loops: it is stopped after one). */
export const TRUDGE_MS = 1200;

/** Puts a still hero in each team row's slot, by team id. */
function placeHeroes({ teams, root }: ShootoutReactionsOptions): ReadonlyMap<string, Figure> {
  const entered = new Map(teams.map((team, index) => [team.id, index]));
  const figures = new Map<string, Figure>();
  for (const row of root.querySelectorAll<HTMLElement>("[data-shoot-team]")) {
    const id = row.dataset["shootTeam"] ?? "";
    const index = entered.get(id) ?? -1;
    const team = teams[index];
    const slot = row.querySelector(".qp-shoot-hero");
    if (team === undefined || slot === null) continue;
    const figure = createFigure({ ...heroOf(team, index), mode: "still" });
    slot.prepend(figure.element);
    figures.set(id, figure);
  }
  return figures;
}

/** What a team in at the question does when its result shows: out = trudge, scored = cheer, else sulk. */
function reaction({ scored = [], out = [] }: HeroShootout, id: string): AnimationName {
  if (out.includes(id)) return "trudge";
  return scored.includes(id) ? "cheer" : "sulk";
}

/**
 * Creates the heroes of a tiebreak answer.
 * @param options - the teams, the shown result, how the heroes move, and the view's root
 */
export function createShootoutReactions(options: ShootoutReactionsOptions): SceneHeroes {
  const { mode, shootout, root } = options;
  const figures = placeHeroes(options);
  root.setAttribute("data-heroes", "");
  const timers = createTimers();
  // A move: for `ms` and back to still, or (no `ms`) on until the view is dropped.
  const pose = (id: string, name: AnimationName, ms?: number): void => {
    const figure = figures.get(id);
    if (figure === undefined) return;
    figure.element.classList.remove("qh-still");
    void play(figure.art, name);
    if (ms !== undefined) timers.later(ms, () => { stopAnimation(figure.art); figure.setMode("still"); });
  };
  const isReacting = mode !== "still" && shootout.react === true && !prefersReducedMotion();
  // The winner's cheer is its own: it goes on.
  const reacting = isReacting ? shootout.teams.filter((id) => id !== shootout.winner) : [];
  for (const id of reacting) {
    const name = reaction(shootout, id);
    pose(id, name, name === "trudge" ? TRUDGE_MS : REACT_MS);
  }
  if (mode !== "still" && shootout.winner !== undefined) pose(shootout.winner, "cheer");
  return {
    // The view draws its body smaller (views/shootout-parts.ts) with the heroes at their least size; they grow into what is left.
    reset: () => { growReset(root); },
    layout: () => { growUp(root, () => isShootCut(root), SHOOT_GROW_MAX); },
    regrow: () => { growUp(root, () => isShootCut(root), SHOOT_GROW_MAX); },
    destroy() {
      timers.clear();
      for (const figure of figures.values()) stopAnimation(figure.art);
    },
  };
}
