// One hero as an element: a copy of its art in its team's colour, standing on a ring of that colour, in
// one of two modes — "still" (no animation at all: previews, lists) or "idle" (breathing, blinking) — and
// a wave for an arrival, and its magic once (the AI window's wait for pictures). The scenes (director/, scenes/) use createHeroArt for their actors.
import type { FigureMode, FigureOptions, HeroFigure, HeroId } from "../../hero-types.ts";
import { h } from "../../render/h.ts";
import { cloneArt, readArt, type Art } from "../art/markup.ts";
import { HEROES, teamColour } from "../catalogue.ts";
import { HEROES_MARK } from "../mark.ts";
import { play, stopAnimation } from "./play.ts";

/** A hero beside a team: the element to place and what can be done with it. */
export interface Figure extends HeroFigure {
  /** `.qh-figure`, marked `data-qh` like every root the heroes add to a page. */
  readonly element: HTMLSpanElement;
  /** The hero's `.ch` root inside it. */
  readonly art: SVGSVGElement;
}

/** Each drawing is read once; every figure is a copy of it. */
const readArts = new Map<HeroId, Art>();

function artOf(hero: HeroId): Art {
  const known = readArts.get(hero);
  if (known !== undefined) return known;
  const art = readArt(HEROES[hero].art);
  readArts.set(hero, art);
  return art;
}

/**
 * Returns a hero's read art: the tree every copy is made from. It carries no `style` attribute, so a part
 * copied from it (the stage's flying sparks) meets the page's CSP; never put it in a page itself.
 * @param hero - the hero
 */
export function heroTemplate(hero: HeroId): SVGSVGElement {
  return artOf(hero).template;
}

/**
 * Sets a team colour on an element; the art, the ring and a name tag's dot read it as `--c-hat` / `--c-hatd`.
 * @param element - a figure, an actor or an art root
 * @param colour - the team's colour, 0–11
 * @throws {@link RangeError} when the colour does not exist
 */
export function paintTeam(element: HTMLElement | SVGElement, colour: number): void {
  const { main, dark } = teamColour(colour);
  element.style.setProperty("--c-hat", main);
  element.style.setProperty("--c-hatd", dark);
}

/**
 * Creates a copy of a hero's art in a team colour, without a mode (no `data-anim` yet).
 * @param hero - the hero
 * @param colour - the team's colour, 0–11
 * @throws {@link RangeError} when the colour does not exist
 */
export function createHeroArt(hero: HeroId, colour: number): SVGSVGElement {
  const art = cloneArt(artOf(hero));
  for (const [property, value] of Object.entries(HEROES[hero].root)) art.style.setProperty(property, value);
  paintTeam(art, colour);
  art.setAttribute("aria-hidden", "true");
  return art;
}

/**
 * Creates a hero figure.
 * @param options - hero, colour and mode
 * @throws {@link RangeError} when the colour does not exist
 */
export function createFigure({ hero, colour, mode }: FigureOptions): Figure {
  const art = createHeroArt(hero, colour);
  const element = h("span", { class: "qh-figure", "data-qh": HEROES_MARK, "aria-hidden": "true" }, h("span", { class: "qh-ring" }), art);
  paintTeam(element, colour);
  let current = mode;
  let waves = 0;
  const show = (next: FigureMode): void => {
    current = next;
    element.classList.toggle("qh-still", next === "still");
    if (next === "idle") {
      void play(art, "idle");
      return;
    }
    stopAnimation(art);
    art.removeAttribute("data-anim");
  };
  show(mode);
  return {
    element,
    art,
    setMode: show,
    async wave() {
      waves += 1;
      const turn = waves;
      element.classList.remove("qh-still");
      await play(art, "wave");
      // A later wave or mode change owns the figure now; only the last wave puts a still figure back.
      if (turn === waves && current === "still") show("still");
    },
    async cast() {
      waves += 1;
      const turn = waves;
      element.classList.remove("qh-still");
      await play(art, "cast");
      if (turn === waves && current === "still") show("still");
    },
  };
}
