// What the player's main code and its heroes (src/heroes/, loaded apart) both need to know. With the mascots'
// list (mascots.ts, plain data) the only modules the two sides share (heroes PLAN §1.1): main code imports
// nothing of heroes/ except types, and gets the heroes' code only as a HeroesApi handed to it (PlayerOptions.heroes,
// hero-cast.ts).
import type { HeroId } from "./mascots.ts";

/**
 * Every language the player (and its heroes) speaks, English first: the language of a quiz in any other. Its own list,
 * not the quiz core's — the heroes are a bundle apart; scripts/languages.test.ts keeps the two equal.
 */
export const PLAYER_LANGUAGES = ["en", "bg", "de"] as const;

/** A language the player (and its heroes) speaks. */
export type Lang = (typeof PLAYER_LANGUAGES)[number];

/**
 * The languages the menu offers to switch the stage to, English first: the app's languages on show (`app.languages`;
 * scripts/languages.test.ts keeps the two equal). A language of {@link PLAYER_LANGUAGES} not in it would still play a
 * quiz written in it, but nobody could pick it (German is on show since 0.58.0, docs/languages/PLAN.md G-05).
 */
export const MENU_LANGUAGES: readonly Lang[] = ["en", "bg", "de"];

/**
 * The languages of {@link MENU_LANGUAGES} the menu marks "(Beta)", as every other language choice of the app does: app.config
 * `betaLanguages`, the one list that decides it (languages PLAN G-06; scripts/languages.test.ts keeps the two equal).
 */
export const MENU_BETA_LANGUAGES: readonly Lang[] = ["de"];

/** The heroes a team can have and their families: declared once, in mascots.ts. */
export type { HeroFamily, HeroId } from "./mascots.ts";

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
  /** Does its magic once (its family's sparks fly to its right), then goes back to its mode. */
  cast(): Promise<void>;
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
 * the same window, Escape and focus return to `opener`).
 */
export type HeroDialog = (name: string, title: string, build: (close: () => void) => { readonly content: readonly HTMLElement[]; readonly opener?: HTMLElement }) => void;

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

/** One line of the standings after a round, as the heroes get it (the player's `Standing`). */
export interface HeroStanding {
  readonly team: HeroTeam;
  /** Points up to and including the round. */
  readonly total: number;
  /** Place from 1; teams level on points share it. */
  readonly rank: number;
  /** Points of the round alone (so `total - gained` is the total before it). */
  readonly gained: number;
}

/** What the heroes of the board after a round are drawn from (heroes PLAN §3.4). */
export interface BoardHeroesOptions {
  readonly lang: Lang;
  readonly mode: HeroMode;
  /** The game's teams in the order they were entered (their heroes; the row before the first points). */
  readonly teams: readonly HeroTeam[];
  /** The standings after the round, best first (the order on the stage). */
  readonly lines: readonly HeroStanding[];
  /** The round the board follows: its id seeds the scene, its name opens the announcement. */
  readonly round?: { readonly id: string; readonly name: string } | undefined;
  /** The view's root and its list of standings (in the root): the heroes put their stage beside the list. */
  readonly root: HTMLElement;
  readonly list: HTMLElement;
}

/** The heroes of one drawn board: the view hands its layout and its end on to them. */
export interface BoardHeroes {
  /** Fits the board to the stage (the list and the head get smaller until nothing overlaps); the second call starts the scene. */
  layout(): void;
  /** Stops the scene, its timers and animations. */
  destroy(): void;
}

/** The game as the heroes of a screen read it: its teams, and the tiebreak's points and pick. */
export interface HeroGame {
  readonly teams: readonly HeroTeam[];
  /** Tiebreak points by team id. */
  readonly bonus: Readonly<Record<string, number>>;
  /** The team the host named the winner of a tie; `null` = not picked. */
  readonly winner: string | null;
}

/** A view's context as the heroes of its screen read it (the player's `ViewContext` is one). */
export interface SceneContext {
  readonly env: { readonly lang: Lang };
  /** The screen on show: its name picks the scene (board, tie, final, shootout, shootout-answer). */
  readonly screen: { readonly screen: string };
  readonly state: HeroGame;
  /** The game this stage showed last: what changed since is a reaction (the tie's cheers); `null` on a first draw. */
  readonly before: HeroGame | null;
  /** The screen's round: the board's scene is seeded by its id and announced with its name. */
  readonly round?: { readonly id: string; readonly name: string } | undefined;
}

/**
 * The shootout as its heroes get it (TIEBREAK-PLAN §6): the result the screen SHOWS (a question's own only from
 * its reveal on), never the outcome behind it, so the heroes never give a result away before the room sees it.
 */
export interface HeroShootout {
  /** The teams the screen is about, in entry order: on the opening every contender; on an answer those still in at its question. */
  readonly teams: readonly string[];
  /** The teams that won the shown question (closest, or right). */
  readonly scored?: readonly string[];
  /** The teams the shown question knocked out. */
  readonly out?: readonly string[];
  /** The shootout's winner, once shown. */
  readonly winner?: string;
  /** `true` = the stage has just shown this result (the reveal, or a corrected mark): the heroes react to it once. */
  readonly react?: true;
}

/** What a view hands its heroes besides its root: the standings it shows (best first), and the board's list of them; the shootout's teams and shown result. */
export interface SceneData {
  readonly lines?: readonly HeroStanding[];
  readonly list?: HTMLElement;
  readonly shootout?: HeroShootout;
}

/** A drawn view as the heroes of its screen get it. */
export interface SceneView {
  readonly element: HTMLElement;
  readonly heroes?: SceneData;
}

/** What the heroes of a screen hand back to its view: its layout and its end (heroes PLAN §3.1). */
export interface SceneHeroes {
  /** Fits the view with its heroes to the stage; a scene starts on a layout of its own choosing. */
  readonly layout?: () => void;
  /**
   * Puts the heroes back at their least size before the view fits its own parts, so a view never draws its texts
   * smaller for heroes that grew in the layout before; layout() grows them again into the room left.
   */
  readonly reset?: () => void;
  /** Grows the heroes again from their least size into the room the view leaves now, its texts as they are. */
  readonly regrow?: () => void;
  /** Stops the scene, its timers and animations. */
  readonly destroy?: () => void;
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
  /**
   * Draws the heroes of a drawn view on the screen's own terms: the board's hero stage (heroes PLAN §3.4), the
   * tie's standoff (§3.5), the award ceremony (§3.6), the shootout's march and its answers' reactions (TIEBREAK-PLAN §6);
   * each plays its scene once in `play` mode. One call for every
   * view, so the views carry no hero code of their own (the exported page's main script stays small).
   * @param context - the view's context
   * @param view - the drawn view: its root and what it hands its heroes
   * @param mode - how the heroes move
   * @returns the view's layout and end, or nothing for a screen without heroes of its own
   */
  scene(context: SceneContext, view: SceneView, mode: HeroMode): SceneHeroes | undefined;
}

/** How a player gets the heroes: here already (the exported page) or loaded on first need (the app's lazy chunk). */
export type HeroesSource = HeroesApi | (() => Promise<HeroesApi>);

/** The global the exported page's heroes bundle (an IIFE before the player's script) defines; build.ts names it. */
export const HEROES_GLOBAL = "QuizzardHeroes";
