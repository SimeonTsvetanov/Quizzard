// The heroes as the rig draws them: each mascot of mascots.ts (the one place a hero is declared) with its art,
// `art/<id>.svg`, found by its id; and the thirteen team colours. Nothing here names a hero: a new mascot needs
// its line in mascots.ts and its drawing in art/ (docs/quiz-creator/MASCOTS.md).
import type { HeroId } from "../hero-types.ts";
import { MASCOTS, type Mascot, type RootProperty } from "../mascots.ts";

/** Every drawing of art/, by path ("./art/duck.svg"): the SVG text (Vite `?raw`; build.ts drops its line breaks). */
const ART = import.meta.glob<string>("./art/*.svg", { query: "?raw", import: "default", eager: true });

/** One hero as the rig and the scenes get it. */
export interface HeroEntry extends Pick<Mascot, "shot" | "cup"> {
  readonly id: HeroId;
  /** The SVG text (a strict subset, read by art/markup.ts); "" for a mascot without a drawing (a test fails then). */
  readonly art: string;
  /** Claps sourly whenever a scene makes it clap. */
  readonly grumpy: boolean;
  /** Per-character values of the pack (pack.css header), set on the art's root; the rest keep the defaults on `.ch`. */
  readonly root: Readonly<Record<RootProperty, string>>;
}

/** A mascot as the rig gets it: its art from art/, its tuning with the defaults filled in. */
function entryOf(mascot: Mascot & { readonly id: HeroId }): HeroEntry {
  return { ...mascot, art: ART[`./art/${mascot.id}.svg`] ?? "", grumpy: mascot.grumpy === true, root: mascot.root ?? {} };
}

// Safe cast below: one entry per mascot, keyed by its id, so every HeroId is a key.
/** The heroes by id. */
export const HEROES = Object.fromEntries(MASCOTS.map((mascot) => [mascot.id, entryOf(mascot)])) as Readonly<Record<HeroId, HeroEntry>>;

/** A team colour: the main shade (`--c-hat`) and its darker side (`--c-hatd`). */
export interface TeamColour {
  readonly main: string;
  readonly dark: string;
}

/**
 * The thirteen team colours, one per team of a game (a quiz has at most 13 teams). The first seven are the
 * prototype's pairs (team 1 blue … team 7 pink); the next five came with the heroes, magenta with the thirteenth
 * team (0.77.0, DECISIONS 2026-12-19). Each dark side is the main shade 0.13 darker in OKLCH (the prototype's own
 * violet pair is kept; magenta's leaves the sRGB range and is cut to it). Data, not CSS: the art takes them through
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
  { main: "#DB2BC6", dark: "#AD009C" }, // magenta
];

/**
 * Returns team colour `index`.
 * @param index - 0–12; a team's `colour` (heroOf() resolves a missing or bad one before a figure is drawn)
 * @throws {@link RangeError} when the index is not one of the thirteen
 */
export function teamColour(index: number): TeamColour {
  const colour = TEAM_COLOURS[index];
  if (colour === undefined) throw new RangeError(`team colour ${String(index)} does not exist (0–${String(TEAM_COLOURS.length - 1)})`);
  return colour;
}
