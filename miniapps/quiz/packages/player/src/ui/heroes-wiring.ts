// How the host's player holds its heroes (heroes PLAN §1.5, §3.1): the cast is asked for when the game
// has them on, the screen is drawn again when their code arrives, and a load that fails is told to the
// host once — the screens go on without heroes. Kept out of player.ts, which has no room left.
import type { GameState } from "../game/state.ts";
import { type Cast, createCast } from "../hero-cast.ts";
import type { HeroesSource } from "../hero-types.ts";
import type { Translate } from "../i18n/translate.ts";
import { heroesShown } from "../views/heroes.ts";

/** Inputs of {@link wireHeroes}. */
export interface HeroesWiringOptions {
  /** The heroes' API or a loader of it; left out = no heroes in this player. */
  readonly source: HeroesSource | undefined;
  readonly t: Translate;
  /** Shows a short message to the host; left out = the failure is only logged (hero-cast.ts). */
  readonly notify?: ((message: string) => void) | undefined;
  /** What the host sees now — the host panel while presenting, else the stage — drawn again when the heroes arrive. */
  readonly shown: () => Redrawable;
}

/** A part of the host's screen that can draw what it shows again. */
export interface Redrawable {
  redraw(): void;
}

/** The heroes of the host's player. */
export interface HeroesWiring {
  readonly cast: Cast;
  /** Asks for the heroes when a game has them on (the game a player starts or goes on with). */
  follow(state: GameState): void;
  /** Stops listening to the cast. */
  destroy(): void;
}

/**
 * Creates the host's hold on its heroes and wires it to the screen and the host's messages.
 * @param options - where the heroes come from, the words, how to tell the host and what the host sees
 */
export function wireHeroes({ source, t, notify, shown }: HeroesWiringOptions): HeroesWiring {
  const cast = createCast(source);
  // On arrival the screen on show is drawn again in its end state: a scene never starts from a load.
  const offReady = cast.onReady(() => { shown().redraw(); });
  // The cast loads once, so this is said once; switching the heroes off and on does not load again.
  const offFailed = cast.onFailed(() => { notify?.(t("menu.heroesFailed")); });
  return {
    cast,
    follow(state) {
      if (heroesShown(state)) cast.want();
    },
    destroy() {
      offReady();
      offFailed();
    },
  };
}
