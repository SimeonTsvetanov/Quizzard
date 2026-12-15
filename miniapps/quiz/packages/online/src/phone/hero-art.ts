// The heroes' art on the phone page (online ARCHITECTURE §7): the player's still figures (`./hero-stills`: the ten
// drawings and their stylesheets, no rig), fetched as a chunk of their own as soon as the page starts — while the PIN is
// typed — since the hero picker is the second screen.
import type { HeroId } from "@simeonts/quizzard-quiz-player/mascots";

/** What the page uses of the heroes' chunk. */
export interface HeroStills {
  createHeroStill(hero: HeroId, colour: number): HTMLElement;
}

/** Fetches the heroes' chunk. */
export async function loadHeroStills(): Promise<HeroStills> {
  return import("@simeonts/quizzard-quiz-player/hero-stills");
}
