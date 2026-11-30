// The heroes as data: each one's art and what the rig and the scenes need to know about it (a grumpy
// clapper, a one-piece magic shot, where the trophy sits, per-character offsets of the pack's sparks and
// wave), and the twelve team colours. Values come from the approved prototypes (pack build + director).
import type { HeroId } from "../hero-types.ts";
import alien from "./art/alien.svg?raw";
import bananaGoof from "./art/banana-goof.svg?raw";
import bananaGrump from "./art/banana-grump.svg?raw";
import bananaNerd from "./art/banana-nerd.svg?raw";
import duck from "./art/duck.svg?raw";
import unicorn from "./art/unicorn.svg?raw";
import wizard from "./art/wizard.svg?raw";

/** A custom property set on the art's root (`--fx-ox`, `--ch-wave-x` …). */
export type RootProperty = `--${string}`;

/** One hero of the catalogue. */
export interface HeroEntry {
  readonly id: HeroId;
  /** The SVG text (a strict subset, read by art/markup.ts). */
  readonly art: string;
  /** Claps sourly whenever a scene makes it clap. */
  readonly grumpy: boolean;
  /** Its magic is one projectile, not three sparks: the part `selector` inside a `.ch-fx-spark`, drawn pointing at `nose` degrees (0 = right, -90 = up). */
  readonly shot?: { readonly selector: string; readonly nose: number };
  /** Where the ceremony's trophy sits instead of on its prop: the part `selector`, moved `dx` SVG units. */
  readonly cup?: { readonly selector: string; readonly dx: number };
  /** Per-character values of the pack (pack.css header), set on the art's root; the rest keep the defaults on `.ch`. */
  readonly root: Readonly<Record<RootProperty, string>>;
}

/** The waving arm of "wave" clears the head without the wizard's lift (pack.css header). */
const LEVEL_WAVE = { "--ch-wave-x": "0px", "--ch-wave-y": "0px" } as const;

/** The heroes by id. */
export const HEROES: Readonly<Record<HeroId, HeroEntry>> = {
  wizard: { id: "wizard", art: wizard, grumpy: false, root: {} },
  "banana-nerd": { id: "banana-nerd", art: bananaNerd, grumpy: false, root: LEVEL_WAVE },
  "banana-grump": { id: "banana-grump", art: bananaGrump, grumpy: true, root: LEVEL_WAVE },
  // Its body sparks start far left of the body: moved back over it.
  "banana-goof": { id: "banana-goof", art: bananaGoof, grumpy: false, root: { "--fx-ox": "-24px", ...LEVEL_WAVE } },
  alien: { id: "alien", art: alien, grumpy: false, root: { "--ch-wave-x": "-40px", "--ch-wave-y": "-40px" } },
  // Its drops start at the tail, far right of the body.
  duck: { id: "duck", art: duck, grumpy: false, root: { "--fx-ox": "40px", "--ch-wave-x": "-10px", "--ch-wave-y": "-16px" } },
  // Its cast origin is the horn tip, far above and right of the body; the trophy balances on that tip, as
  // its huge head would hide a cup held in the little hoof (the horn leans right, dx moves the cup over it).
  unicorn: {
    id: "unicorn",
    art: unicorn,
    grumpy: false,
    shot: { selector: ".ch-horn", nose: -21 },
    cup: { selector: ".ch-head > .ch-horn", dx: 10 },
    root: { "--fx-ox": "105px", "--fx-oy": "115px", "--ch-wave-x": "-70px", "--ch-wave-y": "-50px" },
  },
};

/** A team colour: the main shade (`--c-hat`) and its darker side (`--c-hatd`). */
export interface TeamColour {
  readonly main: string;
  readonly dark: string;
}

/**
 * The twelve team colours, one per team of a game (a quiz has at most 12 teams). The first seven are the
 * prototype's pairs (team 1 blue … team 7 pink); the last five are new. Each dark side is the main shade
 * 0.13 darker in OKLCH (the prototype's own violet pair is kept). Data, not CSS: the art takes them through
 * custom properties set per figure.
 */
export const TEAM_COLOURS: readonly TeamColour[] = [
  { main: "#4E8FE0", dark: "#2B68B1" }, // blue
  { main: "#E5484D", dark: "#B31C2B" }, // red
  { main: "#D9A520", dark: "#AD7D00" }, // gold
  { main: "#F7D046", dark: "#CBA614" }, // yellow
  { main: "#8EE06B", dark: "#69B447" }, // green
  { main: "#5CC8FF", dark: "#349ED0" }, // sky
  { main: "#FF8FC8", dark: "#CF699E" }, // pink
  { main: "#7C5CFF", dark: "#5238C9" }, // violet
  { main: "#FF8A3D", dark: "#CE640E" }, // orange
  { main: "#1FB5A8", dark: "#008B80" }, // teal
  { main: "#B07A4F", dark: "#85552D" }, // brown
  { main: "#C8CED9", dark: "#9FA5AF" }, // silver
];

/**
 * Returns team colour `index`.
 * @param index - 0–11; a team's `colour` (heroOf() resolves a missing or bad one before a figure is drawn)
 * @throws {@link RangeError} when the index is not one of the twelve
 */
export function teamColour(index: number): TeamColour {
  const colour = TEAM_COLOURS[index];
  if (colour === undefined) throw new RangeError(`team colour ${String(index)} does not exist (0–${String(TEAM_COLOURS.length - 1)})`);
  return colour;
}
