// The bar's main button in an online game (online ARCHITECTURE §2 `face`; SPEC §4b): "Start" in the lobby — off until a
// team is in — and "Close the question" once every team has answered the open one; else the player's own. Pure.
import type { ExtensionFace, GameState } from "@simeonts/quizzard-quiz-player/kit";
import { onlineOf } from "../game/model.ts";
import type { HostWords } from "../i18n/index.ts";
import { answeredModel } from "./answered-model.ts";

/** The screen the lobby replaces (the player's `PLAYER_SCREENS.teams`). */
export const TEAMS_SCREEN = "teams";

/**
 * Returns the face of the bar's main button for an online game; `null` = the player's own.
 * @param state - the game
 * @param words - the host's words in the game's language
 */
export function onlineFace(state: GameState, words: HostWords): ExtensionFace | null {
  const online = onlineOf(state);
  if (online === undefined || state.curtain !== null) return null;
  if (online.phase === "lobby") return state.screens[state.index]?.screen === TEAMS_SCREEN ? { icon: "play", text: words.start, off: online.lobby.length === 0 } : null;
  // "check": the player's icons have no lock, and adding one would change the exported page (the bar's mark is swapped
  // for the lock by chrome.ts once drawn).
  return online.phase === "open" && answeredModel(state)?.isAll === true ? { icon: "check", text: words.closeQuestion } : null;
}
