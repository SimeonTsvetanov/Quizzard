// The slide that opens a round, for the workspace (lazy: it brings the player and its stylesheet, as Play does): the
// player's own stage on a game that stands on that round's opening, so what the author sees is what the room will see —
// never a drawing of the creator's own. A picture: nothing in it can be pressed.
import "../styles/play.css";
import { type Quiz, toFile, usedMedia } from "@simeonts/quizzard-quiz-core";
import { createEnv, createGame, createStage } from "@simeonts/quizzard-quiz-player/lab";
import { h } from "../dom/h.ts";
import type { App } from "../app/state.ts";

/** The opening on show. */
export interface Opening {
  readonly element: HTMLElement;
  /** Draws the round's opening as the quiz is now. */
  show(quiz: Quiz): void;
  destroy(): void;
}

/**
 * Creates the picture of a round's opening.
 * @param app - the mounted creator
 * @param roundId - the round
 */
export function createOpening(app: App, roundId: string): Opening {
  const element = h("div", { class: "qp-player quiz-opening", "aria-hidden": "true" });
  let stage: ReturnType<typeof createStage> | null = null;
  return {
    element,
    show(quiz) {
      stage?.destroy();
      const file = toFile(quiz, usedMedia(quiz, app.current?.media ?? []));
      const env = createEnv({ file, dispatch: () => undefined, mediaUrl: app.media.url });
      stage = createStage(env, { canEdit: false, isLive: false });
      element.replaceChildren(stage.element);
      // The screen by its name (game/kinds.ts): also for a round without a question yet, which the game itself would skip.
      stage.show({ ...createGame(file, { teamName: String }), screens: [{ screen: "rules", roundId, seconds: 0, steps: 0 }], index: 0 });
    },
    destroy() { stage?.destroy(); },
  };
}
