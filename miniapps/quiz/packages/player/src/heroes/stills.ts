// The heroes as still pictures, for pages that show a hero but never move one (`@simeonts/quizzard-quiz-player/hero-stills`;
// the phone page /join, online ARCHITECTURE §7): the ten drawings of art/ and the thirteen team colours from catalogue.ts,
// read by art/markup.ts — the same data and the same reader as the rig's figures, without the rig, the director or the
// scenes. A still is what rig/figure.ts draws in mode "still" (`.qh-figure.qh-still`: a ring, the art), not marked as
// heroes' code (`data-qh`): nothing of the rig is in it. Its stylesheets are imported here, so a page that loads this
// module lazily gets them with it; test/heroes/stills.test.ts proves the module reaches no rig code.
import type { HeroId } from "../mascots.ts";
import { HEROES, TEAM_COLOURS, teamColour, type TeamColour } from "./catalogue.ts";
import { cloneArt, readArt, type Art } from "./art/markup.ts";
import "./styles/palette.css";
import "./styles/rig.css";
import "./styles/paint.css";
import "./styles/figure.css";

export { TEAM_COLOURS, type TeamColour };

/** Each drawing is read once; every still is a copy of it. */
const readArts = new Map<HeroId, Art>();

function artOf(hero: HeroId): Art {
  const known = readArts.get(hero);
  if (known !== undefined) return known;
  const art = readArt(HEROES[hero].art);
  readArts.set(hero, art);
  return art;
}

/**
 * Creates a still hero figure: its art in a team colour, standing on a ring of that colour, with no animation at all
 * (`.qh-figure.qh-still`, sized by the page with `--qh-size`). Hidden from screen readers: the page names the hero.
 * @param hero - the hero
 * @param colour - a team colour, 0–12 (an index into {@link TEAM_COLOURS})
 * @throws {@link RangeError} when the colour does not exist
 */
export function createHeroStill(hero: HeroId, colour: number): HTMLSpanElement {
  const { main, dark } = teamColour(colour);
  const art = cloneArt(artOf(hero));
  for (const [property, value] of Object.entries(HEROES[hero].root)) art.style.setProperty(property, value);
  art.style.setProperty("--c-hat", main);
  art.style.setProperty("--c-hatd", dark);
  art.setAttribute("aria-hidden", "true");
  const ring = document.createElement("span");
  ring.className = "qh-ring";
  const figure = document.createElement("span");
  figure.className = "qh-figure qh-still";
  figure.setAttribute("aria-hidden", "true");
  figure.append(ring, art);
  figure.style.setProperty("--c-hat", main);
  figure.style.setProperty("--c-hatd", dark);
  return figure;
}
