// What a view is drawn from, and the registry of views (SPEC §3.2): one entry per screen name, the
// drawn half of the screen kind of the same id (game/kinds.ts). The stage and the host panel look a
// view up by the screen's name and never switch on it — a later round kind registers the view of
// its own screen here and nothing else changes.
import type { MediaEntry, Question, QuizFile, Registry, RegistryEntry, Round } from "@simeonts/quizzard-quiz-core/play";
import type { PlayerExtension } from "../extension.ts";
import type { Random } from "../game/cast.ts";
import type { GameAction, GameScreen, GameState } from "../game/state.ts";
import type { Cast } from "../hero-cast.ts";
import type { SceneData } from "../hero-types.ts";
import type { Lang, Translate } from "../i18n/translate.ts";
import type { SlideLabels, SlideMedia, StageRegistries } from "../render/registry.ts";

/** What a dialog shows and how it follows the game. */
export interface DialogContent {
  readonly content: readonly HTMLElement[];
  readonly sync?: (state: GameState) => void;
  /** Where the focus goes back when it closes; left out = what had the focus as it opened (ui/dialog.ts). */
  readonly opener?: HTMLElement;
}

/**
 * Opens one of the player's dialogs — or closes it when that same dialog is open (player.ts `toggleDialog`).
 * `build` gets the dialog's own close.
 */
export type OpenDialog = (name: string, title: string, build: (close: () => void) => DialogContent) => void;

/** What stays the same for the whole game: the quiz, the words, the registries and how to make a move. */
export interface PlayEnv {
  readonly file: QuizFile;
  readonly lang: Lang;
  readonly t: Translate;
  /** The words of a slide in the quiz's language. */
  readonly labels: SlideLabels;
  /** Question kinds and answer types on the slide. */
  readonly parts: StageRegistries;
  readonly views: Registry<ViewEntry>;
  /** Makes a move of the game (in the audience window: asks the host to). */
  readonly dispatch: (action: GameAction) => void;
  /** Gives the address of a media file of the quiz, or `null`; left out when the quiz has none to show. */
  readonly mediaUrl?: (id: string) => string | null;
  /** Gives the description of a media file of the quiz. */
  readonly entryOf: (id: string) => MediaEntry | undefined;
  /** A number as people write it in the quiz's language. */
  number(value: number): string;
  /** Where Quizmage's logo on the stage leads: the site, in the exported page; left out inside the app (ui/brand.ts). */
  readonly homeUrl?: string;
  /** This window's heroes: there, on their way, or not to be had (views reach them through views/heroes.ts). */
  readonly cast: Cast;
  /** Opens a dialog over the player (the hero picker); only the host's window has one. */
  readonly openDialog?: OpenDialog;
  /** Random numbers in [0, 1) for the heroes drawn in this window ("Add team"): the player's one source of chance. */
  readonly random: Random;
  /** Shares the game's result as text (E-05); only the host's window has it, and only where the page can share or copy. */
  readonly share?: (text: string) => void;
  /** The player's extension (online ARCHITECTURE §2): the views read its `teamsActions`; left out = none. */
  readonly extension?: PlayerExtension;
}

/** What one view is drawn from. */
export interface ViewContext {
  readonly env: PlayEnv;
  readonly state: GameState;
  readonly screen: GameScreen;
  /** The screen's round, on the screens that have one. */
  readonly round: Round | undefined;
  /** The screen's question, on the screens that have one. */
  readonly question: Question | undefined;
  /**
   * `true` = the view may carry its controls (name fields, score steppers): the host plays in this
   * window. `false` = what the audience sees, and the host's small previews.
   */
  readonly canEdit: boolean;
  /** The running timer dial for a screen with a timer; `null` in previews. */
  readonly clock: HTMLElement | null;
  /** The live stage's link to the question's picture or clip; left out in previews, where media is a still. */
  readonly media?: SlideMedia;
  /** `true` = drawn on a live stage (the host's or the audience's); `false` = a preview or the host panel's controls. */
  readonly isLive: boolean;
  /**
   * `true` = the live stage came to this screen from another one, so the view may play its scene once.
   * `false` on a first draw (a reload, the audience window opened mid-game, presenting ended) and on a
   * redraw of the same screen (heroes PLAN §3.1–3.2).
   */
  readonly arrived: boolean;
  /** The game this stage showed last (for the heroes' reactions to a change); `null` on a first draw. */
  readonly before: GameState | null;
}

/** A drawn view. */
export interface DrawnView {
  readonly element: HTMLElement;
  /** Brings texts and numbers up to date after a move that did not change the view's structure. */
  readonly sync?: (state: GameState) => void;
  /** Fits the view to the stage by measuring it: called once it is on the stage and whenever the stage's size changes. */
  readonly layout?: () => void;
  /** Stops whatever the view runs (a scene's timers and animations): called whenever the view is dropped. */
  readonly destroy?: () => void;
  /** What the view hands the heroes of its screen (ui/screen-slot.ts passes it on): the standings it shows. */
  readonly heroes?: SceneData;
}

/** The answer of the screen on show, for the host before the reveal. */
export interface HostAnswer {
  readonly text: string;
  readonly explanation: string;
  readonly points: string;
  /** The host's own note of the question; never drawn on a stage. */
  readonly note: string;
}

/** How a screen shows in the menu's grid of screens. */
export interface JumpTile {
  /** What stands on the tile: a number, or a short word. */
  readonly mark: string;
  /** The tile's full name, for its tooltip and screen readers: "Question 3". */
  readonly name: string;
  /** Tiles of one round that share this heading stand in one row under it ("Questions"); left out = a tile of its own. */
  readonly group?: string;
}

/** A screen's view. */
export interface ViewEntry extends RegistryEntry {
  /** Draws the screen for the stage. */
  stage(context: ViewContext): DrawnView;
  /** The screen's controls for the host panel (real size, the page's theme); none when left out. */
  panel?(context: ViewContext): DrawnView | null;
  /**
   * What the view's structure depends on besides the screen and its reveal step: the view is drawn
   * again when this text changes, and only synced otherwise (so a focused field keeps its caret).
   */
  structure?(state: GameState): string;
  /**
   * The right answer of the screen, for the host; a text says why the host's answer card shows none (it stands in
   * the card's place), `null` = no answer on this screen.
   */
  answer?(context: ViewContext): HostAnswer | string | null;
  /** The screen's tile in the menu's grid; a view without one (or `null` for this game) is not listed there. */
  tile?(context: ViewContext): JumpTile | null;
}

/**
 * The round and question of a screen.
 * @param file - the quiz
 * @param screen - the screen
 */
export function placeOf(file: QuizFile, screen: GameScreen): { readonly round: Round | undefined; readonly question: Question | undefined } {
  const round = file.quiz.rounds.find((candidate) => candidate.id === screen.roundId);
  return { round, question: round?.questions.find((candidate) => candidate.id === screen.questionId) };
}

/** How a view is drawn: see the fields of the same names on {@link ViewContext}; left out = not live, a first draw (`arrived` is only ever set by a live stage). */
export interface ContextOptions {
  readonly canEdit: boolean;
  readonly clock: HTMLElement | null;
  readonly media?: SlideMedia;
  readonly isLive?: boolean;
  readonly arrived?: boolean;
  readonly before?: GameState | null;
}

/**
 * The context of the screen a game is on.
 * @param env - the game's fixed parts
 * @param state - the game
 * @param options - whether the view may carry controls, the dial, and whether the live stage just came here
 */
export function contextOf(env: PlayEnv, state: GameState, options: ContextOptions): ViewContext {
  const screen = state.screens[state.index] ?? { screen: "", seconds: 0, steps: 0 };
  return { env, state, screen, ...placeOf(env.file, screen), isLive: false, arrived: false, before: null, ...options };
}
