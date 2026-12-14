// The primary button's face — its mark and its words — for each moment of the game: the bar draws it (ui/bar.ts) and
// the hints that name the button read its words from here (views/title.ts, ui/menu.ts).
import type { GameState } from "../game/state.ts";
import { startsClip } from "../game/step.ts";
import type { StageIcon } from "../render/icons.ts";

/** The primary button's mark and the key of its words. */
export interface PrimaryFace {
  readonly icon: StageIcon;
  readonly label: "control.begin" | "control.reveal" | "control.next" | "control.playClip" | "control.again";
}

/**
 * The face while a black screen or a break covers the stage: whatever the screen under it, the press only uncovers it
 * (game/step.ts), so it says "Next" — the word the menu's pause hint names (ui/menu.ts).
 */
export const COVERED_FACE: PrimaryFace = { icon: "right", label: "control.next" };

/**
 * What the primary button says: {@link COVERED_FACE} under a black screen or a break, "Start" on the first screen, "Show
 * answer" while a reveal is left, "Play again" on the last screen (E-05: a faded "Next" there did nothing), else "Next".
 * A hint that names the button takes its words from here, so the two never disagree (Moni 2026-12-14: "Choose Next"
 * over a button that said "Start").
 * @param state - the game
 */
export function primaryFace(state: GameState): PrimaryFace {
  if (state.curtain !== null) return COVERED_FACE;
  const screen = state.screens[state.index];
  // The parts of an upright screen are not answers to show: its button says "Next".
  const hasReveal = state.step < (screen?.steps ?? 0) && screen?.upright !== true;
  if (hasReveal) return { icon: "eye", label: "control.reveal" };
  if (state.index === state.screens.length - 1) return { icon: "reset", label: "control.again" };
  // The clip of the screen has not played yet: the button starts it, and moves on at the next press.
  if (startsClip(state)) return { icon: "play", label: "control.playClip" };
  return state.index === 0 ? { icon: "play", label: "control.begin" } : { icon: "right", label: "control.next" };
}
