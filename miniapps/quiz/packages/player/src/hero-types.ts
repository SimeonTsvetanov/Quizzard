// What the player's main code and its heroes (src/heroes/, loaded apart) both need to know. The only
// module the two sides share (heroes PLAN §1.1): main code imports nothing else of heroes/ except types,
// and gets the heroes' code only as a HeroesApi handed to it (PlayerOptions.heroes, hero-cast.ts).

/** A language the player (and its heroes) speaks. */
export type Lang = "en" | "bg";

/** The seven heroes a team can have, in catalogue order (the order new teams get them). */
export type HeroId = "wizard" | "banana-nerd" | "banana-grump" | "banana-goof" | "alien" | "duck" | "unicorn";

/** How a figure moves when no scene moves it: "still" = no animation at all, "idle" = breathing, blinking. */
export type FigureMode = "still" | "idle";

/** What a figure shows. */
export interface FigureOptions {
  readonly hero: HeroId;
  /** The team's colour, 0–11 (an index into the heroes' team colours). */
  readonly colour: number;
  readonly mode: FigureMode;
}

/** A hero beside a team, as main code sees it. */
export interface HeroFigure {
  /** The figure's root, hidden from assistive technology (the team's name says who it is). */
  readonly element: HTMLElement;
  /** Switches between still and idle. */
  setMode(mode: FigureMode): void;
  /** Waves once (an arrival, a new name), then goes back to its mode. */
  wave(): Promise<void>;
}

/** The heroes' code, as main code gets it: grows with the scenes (heroes PLAN §5). */
export interface HeroesApi {
  /**
   * Creates a hero figure.
   * @throws {@link RangeError} when the colour does not exist
   */
  figure(options: FigureOptions): HeroFigure;
}

/** How a player gets the heroes: here already (the exported page) or loaded on first need (the app's lazy chunk). */
export type HeroesSource = HeroesApi | (() => Promise<HeroesApi>);

/** The global the exported page's heroes bundle (an IIFE before the player's script) defines; build.ts names it. */
export const HEROES_GLOBAL = "QuizzardHeroes";
