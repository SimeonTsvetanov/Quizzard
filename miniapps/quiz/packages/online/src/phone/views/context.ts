// What every screen of /join is handed by the page (join.ts): its words, the page's state, what the team typed so far,
// and what the team can do. Views read these and call the actions; they never touch the socket or the storage.
import type { PageState } from "../screen.ts";
import type { Say } from "./frame.ts";

/**
 * What the team typed and picked so far, kept by the page across screens (a wrong PIN, a refused hero, a reload of the
 * lobby): the PIN's digits, the team's name and its hero. Views write it as the team types.
 */
export interface Draft {
  pin: string;
  name: string;
  hero: string | null;
}

/** The room's clock as the page reads it: what is left and the whole time of the question, in ms. */
export interface ClockReading {
  readonly leftMs: number;
  readonly totalMs: number;
}

/** What the team can do on the phone. */
export interface PhoneActions {
  /** The PIN field changed (errors under it go). */
  readonly typedPin: () => void;
  /** "Join" on the PIN screen. */
  readonly enterPin: () => void;
  /** "Join the game" with the draft's name and hero. */
  readonly join: () => void;
  /** "Change name or hero" in the lobby. */
  readonly edit: () => void;
  /** "Save" of the lobby's change. */
  readonly save: () => void;
  /** "Cancel" of the lobby's change. */
  readonly cancel: () => void;
  /** "Join again" after the host removed the team. */
  readonly again: () => void;
  /** "Reload" of a page too old for its room. */
  readonly reload: () => void;
}

/** A screen's inputs. */
export interface ViewContext {
  readonly say: Say;
  /** The page's state now (a screen changed in place reads it again). */
  readonly page: () => PageState;
  readonly draft: Draft;
  readonly actions: PhoneActions;
  /** The app's address ("Go to Quizmage"). */
  readonly home: string;
  /** The room's clock now, or `null` when it does not run. */
  readonly clock: () => ClockReading | null;
}
