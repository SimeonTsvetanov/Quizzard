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

/**
 * How a view's hero elements move: `play` = the screen's scene once (the live stage arrived from another
 * screen); `end` = the end state, idle loops only (a first draw, a redraw of the same screen); `still` = no
 * animation at all (previews and the host panel).
 */
export type HeroMode = "play" | "end" | "still";

/** A team as the heroes get it; `hero` and `colour` may be missing or unknown (an older host's state). */
export interface HeroTeam {
  readonly id: string;
  readonly name: string;
  readonly hero?: unknown;
  readonly colour?: unknown;
}

/** The host's choice of a hero for a team: the game's own `setHero` move. */
export interface HeroChoice {
  readonly type: "setHero";
  readonly teamId: string;
  readonly hero: HeroId;
}

/**
 * Opens a modal dialog over the player with `build(close)`'s content (the player's own dialogs, so it is
 * the same window, Escape and focus return).
 */
export type HeroDialog = (name: string, title: string, build: (close: () => void) => { readonly content: readonly HTMLElement[] }) => void;

/** What the heroes of a teams list are drawn from. */
export interface TeamsHeroesOptions {
  readonly lang: Lang;
  /** The game's teams, in order. */
  readonly teams: readonly HeroTeam[];
  /** The teams the stage showed last (a team not among them waves); left out on a first draw. */
  readonly before?: readonly HeroTeam[] | undefined;
  readonly mode: HeroMode;
  /** `true` = each hero is a button that opens the picker (needs `choose` and `openDialog`). */
  readonly canEdit: boolean;
  /** Makes the host's choice a move of the game. */
  readonly choose: (choice: HeroChoice) => void;
  /** Opens the picker's dialog; left out where no dialog can open (the audience window). */
  readonly openDialog?: HeroDialog | undefined;
}

/** The heroes of one drawn teams list (the teams screen, the host panel's list). */
export interface TeamsHeroes {
  /** The element in place of team `index`'s number badge: its hero with the number on its corner. */
  slot(index: number): HTMLElement;
  /** Brings the heroes up to date after a move that kept the teams: a changed hero is swapped in its slot. */
  sync(teams: readonly HeroTeam[]): void;
  /** The host's hint under the list. */
  readonly hint: string;
  /** Stops the waves and their timers. */
  destroy(): void;
}

/** The heroes' code, as main code gets it: grows with the scenes (heroes PLAN §5). */
export interface HeroesApi {
  /**
   * Creates a hero figure.
   * @throws {@link RangeError} when the colour does not exist
   */
  figure(options: FigureOptions): HeroFigure;
  /** Creates the heroes of a teams list: figures beside the names, the host's picker, waves (heroes PLAN §3.3). */
  teams(options: TeamsHeroesOptions): TeamsHeroes;
}

/** How a player gets the heroes: here already (the exported page) or loaded on first need (the app's lazy chunk). */
export type HeroesSource = HeroesApi | (() => Promise<HeroesApi>);

/** The global the exported page's heroes bundle (an IIFE before the player's script) defines; build.ts names it. */
export const HEROES_GLOBAL = "QuizzardHeroes";
