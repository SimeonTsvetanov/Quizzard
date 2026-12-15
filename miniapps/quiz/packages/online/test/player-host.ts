// A running player for the session's tests: the extension's step wrapped around the player's own, its state kept and
// its listeners told of each change, as the player's `ExtensionHost` does.
import type { GameState, step } from "@simeonts/quizzard-quiz-player";
import type { ChangeListener, ExtensionHost } from "@simeonts/quizzard-quiz-player/kit";

/**
 * Returns a player host around a step.
 * @param step0 - the step every dispatched action goes through
 * @param initial - the game it starts with
 */
export function playerOf(step0: (state: GameState, action: Parameters<typeof step>[1]) => GameState, initial: GameState): ExtensionHost {
  const listeners = new Set<ChangeListener>();
  let state = initial;
  const host: ExtensionHost = {
    getState: () => state,
    adopt: (next) => {
      const before = state;
      state = next;
      for (const listener of listeners) listener(state, before);
    },
    dispatch: (action) => { host.adopt(step0(state, action)); },
    onChange: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
  return host;
}
