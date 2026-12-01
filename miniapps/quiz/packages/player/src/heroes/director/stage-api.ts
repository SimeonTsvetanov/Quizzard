// What a hero stage offers (director/stage.ts makes one): its options, its methods and how a scene ended.
import type { Lang } from "../../hero-types.ts";
import type { Plan } from "./planner.ts";
import type { StageTeam } from "./stage-actors.ts";

/** How a scene ended: by itself, or cut short (skip, a new scene, a resize, destroy). */
export interface RunResult {
  readonly skipped: boolean;
}

/** What a hero stage is made of. */
export interface HeroStageOptions {
  /** Every team of the game (only those on the stage or walking on or off it get an actor). */
  readonly teams: readonly StageTeam[];
  readonly lang: Lang;
  /** The order shown first (team ids, best first), at rest. */
  readonly order: readonly string[];
  /** The rank of each of its places (teams level on points share one); none = every place its own. */
  readonly ranks?: readonly number[];
  /** Places on the stage (V; default 5). */
  readonly places?: number;
}

/** A hero stage. */
export interface HeroStage {
  /** The stage's box (`.qh-stage`, hidden from assistive technology). */
  readonly element: HTMLElement;
  /** The caption line under it (`.qh-caption`, also hidden: the view announces the standings itself). */
  readonly caption: HTMLElement;
  /** Measures the stage (in the page, at its final size); the first time with a width starts a waiting scene. */
  layout(): void;
  /**
   * Plays a scene from the order shown to `plan.next`; resolves when everybody stands at their new place. The stage
   * is set at once (its actors made, the order before shown); its first op waits `after` real ms (default 0).
   */
  run(plan: Plan, after?: number): Promise<RunResult>;
  /** Shows an order at rest (with the ranks of its places), ending any scene. */
  show(order: readonly string[], ranks?: readonly number[]): void;
  /**
   * Holds the caption at the height of the tallest text it will show — the standings shown, and a scene's captions
   * and its standings — so no caption resizes the page mid-scene (the board's fit measures it). Call before the fit.
   */
  reserveCaption(plan: Plan | null): void;
  /** Ends a running (or waiting) scene at once in its end state. */
  skip(): void;
  /** The order the stage shows or is playing towards. */
  order(): readonly string[];
  /** Stops every timer, animation and observer; the stage does nothing after. */
  destroy(): void;
}
