// The heroes of a drawn view (heroes PLAN §3.4–3.6, TIEBREAK-PLAN §6): the one door main code opens for every screen
// (HeroesApi.scene, called by the stage's screen slot), behind which each screen with heroes of its own draws
// them from the view's context and what the view handed over. Other screens get nothing (their heroes, if any,
// come with the view: the teams list).
import type { HeroMode, SceneContext, SceneHeroes, SceneView } from "../../hero-types.ts";
import { createBoardHeroes } from "./board.ts";
import { createCeremony } from "./ceremony.ts";
import { createShootoutIntro } from "./shootout.ts";
import { createShootoutReactions } from "./shootout-react.ts";
import { createStandoff } from "./standoff.ts";

/** Draws the heroes of one screen into its view. */
type SceneOf = (context: SceneContext, view: SceneView, mode: HeroMode) => SceneHeroes | undefined;

/** The screens with heroes of their own, by screen name. */
const SCENES: Readonly<Record<string, SceneOf>> = {
  board: ({ env, state, round }, { element, heroes }, mode) => {
    if (heroes?.lines === undefined || heroes.list === undefined) return undefined;
    return createBoardHeroes({ lang: env.lang, mode, teams: state.teams, lines: heroes.lines, round, root: element, list: heroes.list });
  },
  tie: ({ state, before }, { element }, mode) => createStandoff({ mode, state, before, root: element }),
  shootout: ({ env, state }, { element, heroes }, mode) => (heroes?.shootout === undefined ? undefined : createShootoutIntro({ lang: env.lang, mode, teams: state.teams, contenders: heroes.shootout.teams, root: element })),
  "shootout-answer": ({ state }, { element, heroes }, mode) => (heroes?.shootout === undefined ? undefined : createShootoutReactions({ mode, teams: state.teams, shootout: heroes.shootout, root: element })),
  final: ({ env, state }, { element, heroes }, mode) => (heroes?.lines === undefined ? undefined : createCeremony({ lang: env.lang, mode, teams: state.teams, lines: heroes.lines, root: element })),
};

/**
 * Draws the heroes of a drawn view: the screen's scene, when it has one.
 * @param context - the view's context
 * @param view - the drawn view and what it hands its heroes
 * @param mode - how the heroes move
 * @returns the view's layout and end; nothing for a screen without heroes of its own
 */
export function createSceneHeroes(context: SceneContext, view: SceneView, mode: HeroMode): SceneHeroes | undefined {
  return Object.hasOwn(SCENES, context.screen.screen) ? SCENES[context.screen.screen]?.(context, view, mode) : undefined;
}
