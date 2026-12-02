// What every view of the /mascots playground gets: the heroes (play/heroes.ts, which the page's own build bundles —
// statically, nothing is shared with the app or loaded lazily) and the registry. Nothing is hard-coded per hero: every
// list on the page comes from MASCOTS and the rig's ANIMATIONS.
import { MASCOTS, type HeroId, type Mascot } from "@simeonts/quizzard-quiz-player/lab";
import * as HeroesModule from "../heroes.ts";

/** The heroes' module: their API and the lab's extra parts (rig, art, colours, words). */
export type HeroesChunk = typeof HeroesModule;

/** The name of a rig animation. */
export type AnimationName = keyof HeroesChunk["lab"]["ANIMATIONS"];

/** What a view is built from. */
export interface LabContext {
  readonly heroes: HeroesChunk["heroes"];
  readonly lab: HeroesChunk["lab"];
  readonly mascots: readonly (Mascot & { readonly id: HeroId })[];
}

/** Gives the views their context: the heroes and the registry. */
export function loadLab(): LabContext {
  return { heroes: HeroesModule.heroes, lab: HeroesModule.lab, mascots: MASCOTS };
}

/**
 * Every animation of the rig, in the pack's order.
 * @param lab - the heroes' lab
 */
export function animationNames(lab: HeroesChunk["lab"]): AnimationName[] {
  // Safe: the keys of ANIMATIONS are exactly the animation names.
  return Object.keys(lab.ANIMATIONS) as AnimationName[];
}

/**
 * A mascot's line in a list: "Stichy · bear · stichy".
 * @param mascot - the mascot
 */
export function mascotLabel(mascot: Mascot): string {
  return `${mascot.name} · ${mascot.family}`;
}
