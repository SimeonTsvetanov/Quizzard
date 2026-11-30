// The board's heroes before the first points (heroes PLAN §3.4): the first teams — at most five, in the order they
// were entered — stand in a row on the ground of the same box as the hero stage, with their name tags; there are
// no places to show yet. On an arrival they wave in turn; under reduced motion, and in a first draw, they stand.
// Like the stage: `data-scene` = run | done for tests and e2e.
import type { HeroMode, Lang } from "../../hero-types.ts";
import { h } from "../../render/h.ts";
import { HEROES_MARK } from "../mark.ts";
import { type Figure, createFigure, paintTeam } from "../rig/figure.ts";
import { prefersReducedMotion, stopAnimation } from "../rig/play.ts";
import { wordsOf } from "../words/fill.ts";
import type { StageTeam } from "../director/stage-actors.ts";

/** One wave starts this long after the one before (they overlap: a ripple along the row). */
export const ROW_WAVE_GAP_MS = 400;

/** The heroes in a row. */
export interface HeroRow {
  /** The row's box (`.qh-stage.qh-row`, hidden from assistive technology). */
  readonly element: HTMLElement;
  /** "Everyone is here. Waiting for the first points." (hidden too: the list says it). */
  readonly caption: HTMLElement;
  /** Waves along the row once (nothing under reduced motion). */
  play(): void;
  /** Stops the waves and their timers. */
  destroy(): void;
}

/** What a row is drawn from. */
export interface HeroRowOptions {
  readonly lang: Lang;
  /** The teams in the row, in order. */
  readonly teams: readonly StageTeam[];
  readonly mode: HeroMode;
}

/**
 * Creates the row of heroes before the first points.
 * @param options - the teams, the language and how the heroes move
 */
export function createHeroRow({ lang, teams, mode }: HeroRowOptions): HeroRow {
  const figures: Figure[] = [];
  const items = teams.map((team) => {
    const figure = createFigure({ hero: team.hero, colour: team.colour, mode: mode === "still" ? "still" : "idle" });
    figures.push(figure);
    const item = h("span", { class: "qh-row-item", "data-team": team.id }, figure.element, h("span", { class: "qh-tag" }, h("i"), team.name));
    // The tag's dot is in the team's colour, like on the stage.
    paintTeam(item, team.colour);
    return item;
  });
  const element = h("div", { class: "qh-stage qh-row", "data-qh": HEROES_MARK, "data-scene": "done", "aria-hidden": "true" }, h("div", { class: "qh-ground" }), h("div", { class: "qh-row-line" }, ...items));
  const caption = h("p", { class: "qh-caption", "data-qh": HEROES_MARK, "aria-hidden": "true" }, wordsOf(lang).scene.row);
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let isStopped = false;
  return {
    element,
    caption,
    play() {
      if (isStopped || prefersReducedMotion() || figures.length === 0) return;
      element.dataset["scene"] = "run";
      const waves = figures.map((figure, index) => new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          timers.delete(timer);
          void figure.wave().then(resolve);
        }, index * ROW_WAVE_GAP_MS);
        timers.add(timer);
      }));
      void Promise.all(waves).then(() => { if (!isStopped) element.dataset["scene"] = "done"; });
    },
    destroy() {
      isStopped = true;
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      for (const figure of figures) stopAnimation(figure.art);
    },
  };
}
