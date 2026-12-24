// What the online host of "Play online" is built from, and the language its game speaks: read by the host's slot
// (host-slot.ts, part of the Play chunk) and by the host's own chunk (online-host.ts), which the slot fetches — kept
// apart from both so that neither imports the other's file for them.
import type { Quiz } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { isLang } from "../i18n/translate.ts";

/** What the host is built from. */
export interface HostSource {
  readonly app: App;
  readonly quiz: Quiz;
  /** Leaves the Play screen at once (after the room was closed from the lobby's ✕); left out = ✕ is the player's. */
  readonly exit?: (() => void) | undefined;
}

/**
 * Returns the game's language as the player picks it: the quiz's when it is one of the three, else English.
 * @param quiz - the quiz played
 */
export function langOf(quiz: Quiz): "en" | "bg" | "de" {
  return isLang(quiz.language) ? quiz.language : "en";
}
