// What every screen of /join is handed by the page (join.ts): its words, the page's state, what the team typed so far,
// and what the team can do. Views read these and call the actions; they never touch the socket or the storage.
import type { AnswerFault, Given, PhoneQuestion } from "@simeonts/quizzard-quiz-online-core";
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
  /** What a pad holds typed and not sent yet (a written answer, the pyramid's fields), for the question it was typed for. */
  typed: TypedDraft | null;
}

/** Words typed into a pad and not sent yet. */
export interface TypedDraft {
  readonly q: string;
  /** One text per field: one for a written answer, one per answer asked for of a list. */
  readonly values: readonly string[];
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
  /** "Join another game": the PIN screen, the kept seat forgotten (from the lobby, the room left first). */
  readonly another: () => void;
  /** "Reload" of a page too old for its room. */
  readonly reload: () => void;
  /**
   * Shows a question of the round's strip; `null` = the one on the big screen, which the phone then follows again. What
   * is typed and not sent goes out first.
   */
  readonly open: (q: string | null) => void;
  /**
   * Gives the team's answer to a question on show, or to an earlier one of its round (`null` clears it): checked with
   * `isGivenFor` first and sent only when it fits — else nothing is sent and the reason is returned.
   */
  readonly answer: (question: PhoneQuestion, given: Given | null) => AnswerFault | null;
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
  /** The language of the page's texts (numbers are written in it). */
  readonly lang: string;
  /** This device runs the room itself (the quizmaster tapped the room's link): how to go back to the game, if there is a way; else `null`. */
  readonly hosting: () => { readonly back: (() => void) | null } | null;
  /** The room's clock now, or `null` when it does not run. */
  readonly clock: () => ClockReading | null;
}
