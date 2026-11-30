// The heroes as main code gets them (heroes PLAN §1.1): one object behind the seam of hero-types.ts. The
// app imports it lazily (`@simeonts/quizzard-quiz-player/heroes`, through the creator's play/heroes.ts);
// the exported page carries it as a second bundle (standalone.ts). Grows with the scenes (H-05 on).
import type { HeroesApi } from "../hero-types.ts";
import { createFigure } from "./rig/figure.ts";
import { createSceneHeroes } from "./scenes/scene.ts";
import { createTeamsHeroes } from "./scenes/teams.ts";

/** The heroes' API. */
export const heroes: HeroesApi = {
  figure: createFigure,
  teams: createTeamsHeroes,
  scene: createSceneHeroes,
};
