// The bar's main button in an online game (online ARCHITECTURE §2 `face`; SPEC §4b, B6): "Start" in the lobby — off until a
// team is in —, "Close the question" once every team has answered the open one, and on a reveal the host marks "Next",
// off while a row still waits for a tap (`markingFace`); else the player's own. Pure.
import type { ExtensionFace, GameState } from "@simeonts/quizzard-quiz-player/kit";
import { onlineOf } from "../game/model.ts";
import type { HostWords } from "../i18n/index.ts";
import { answeredModel } from "./answered-model.ts";
import { type MarkingRules, gameMarking } from "./marking-game.ts";
import { markingFace } from "./marking-model.ts";

/** The screen the lobby replaces (the player's `PLAYER_SCREENS.teams`). */
export const TEAMS_SCREEN = "teams";

/**
 * Returns the face of the bar's main button for an online game; `null` = the player's own.
 * @param state - the game
 * @param words - the host's words in the game's language
 * @param marking - the quiz and the words of the right answer, for the face on a reveal; left out = none there
 */
export function onlineFace(state: GameState, words: HostWords, marking?: MarkingRules): ExtensionFace | null {
  const online = onlineOf(state);
  if (online === undefined || state.curtain !== null) return null;
  if (online.phase === "lobby") return state.screens[state.index]?.screen === TEAMS_SCREEN ? { icon: "play", text: words.start, off: online.lobby.length === 0 } : null;
  // "check": the player's icons have no lock, and adding one would change the exported page (the bar's mark is swapped
  // for the lock by chrome.ts once drawn).
  if (online.phase === "open" && answeredModel(state)?.isAll === true) return { icon: "check", text: words.closeQuestion };
  // The kicker is not read here: only how many rows wait.
  const model = marking === undefined ? null : gameMarking(state, marking, "");
  return model === null ? null : markingFace(model, words);
}
