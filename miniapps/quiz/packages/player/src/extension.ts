// The player's seam (online ARCHITECTURE §2): one optional object, `PlayerOptions.extension`, through which a package
// outside the player (the online host) wraps its reducer and views, keeps its part of the saved game, adds buttons
// under the teams and parts in the menu, and sets the bar's main button. Types only; every use is guarded by `EXTENSIBLE` (game/extensible.ts).
import type { Registry } from "@simeonts/quizzard-quiz-core/play";
import type { ScreenKind } from "./game/kinds.ts";
import type { SoloQuiz } from "./game/solo.ts";
import type { GameAction, GameState } from "./game/state.ts";
import type { StageIcon } from "./render/icons.ts";
import type { ViewContext, ViewEntry } from "./views/context.ts";

/** The game's reducer as the session calls it (game/step.ts `step`): the next game, or the same object for no change. */
export type Step = (state: GameState, action: GameAction, kinds?: Registry<ScreenKind>, quiz?: SoloQuiz) => GameState;

/** Called after every game the session adopts, with the game before it. */
export type ChangeListener = (now: GameState, before: GameState) => void;

/** What an extension may do with the running host player once it is attached. */
export interface ExtensionHost {
  /** The game as it is now. */
  getState(): GameState;
  /** Makes `state` the game, as a move does: saved, sent to the audience window, drawn; the listeners are told. */
  adopt(state: GameState): void;
  /** Makes a move as the host's controls make it (the guards ask first where a move loses something). */
  dispatch(action: GameAction): void;
  /**
   * Listens for every game adopted.
   * @returns the way to stop listening
   */
  onChange(listener: ChangeListener): () => void;
}

/** The bar's main button as an extension draws it: its mark, its words (already translated) and whether it is off. */
export interface ExtensionFace {
  readonly icon: StageIcon;
  readonly text: string;
  /** Switched off: it stays focusable, a press does nothing (ui/bar.ts `setOff`). Left out = on. */
  readonly off?: boolean;
}

/** The extension's part of the saved game: written beside the player's own fields, read back after the game is restored. */
export interface SavedPart {
  /** The fields to add to the saved game (never the player's own names: they would be overwritten). */
  write(state: GameState): Record<string, unknown>;
  /** The restored game with the extension's part put back; `saved` is what storage gave (anything). */
  read(state: GameState, saved: unknown): GameState;
}

/** Hooks into the host's player; each is optional and none is called in the exported one-file quiz. */
export interface PlayerExtension {
  /** Wraps the reducer every move of the session runs. */
  step?(inner: Step): Step;
  /** Wraps the registry of views, in the host's window and in the audience's. */
  views?(views: Registry<ViewEntry>): Registry<ViewEntry>;
  /** Keeps the extension's part of the game across a reload. */
  readonly saved?: SavedPart;
  /** More buttons for the host under the teams, after "Play alone" (`.qp-teams-actions`). */
  teamsActions?(context: ViewContext): readonly HTMLElement[];
  /** More parts at the top of the menu (M) for this game, as sections of its own look (`.qp-menu-section`); none = `[]`. */
  menu?(context: Pick<ViewContext, "env" | "state">): readonly HTMLElement[];
  /** The bar's main button for this game; `null` = the player's own face. */
  face?(state: GameState): ExtensionFace | null;
  /**
   * What the stage says after "Time is up" when a round's answers come next, in place of "Pens down…" (a game the teams
   * answer without pens); `null` = the player's own words. Asked in the host's window and in the audience's.
   */
  endCue?(state: GameState, lang: string): string | null;
  /**
   * Called once the player has started (its game chosen and drawn). A language change starts a new player with the
   * same options: the old one's cleanup runs, then `attach` again.
   * @returns the cleanup, run when the player is destroyed or handed over
   */
  attach?(host: ExtensionHost): () => void;
}
