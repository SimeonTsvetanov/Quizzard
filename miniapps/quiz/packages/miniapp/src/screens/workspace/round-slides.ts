// What the right column shows of a round: the slide that opens it — the player's own, drawn by the player
// (play/opening.ts); for a tiebreak, which has no opening, its first question; for a round that states its own task, the
// screen of that task as well. A round without a question is left out of the game, and says so in the slide's place.
import type { App } from "../../app/state.ts";
import { h } from "../../dom/h.ts";
import { updateHold } from "../../dom/update-hold.ts";
import type { TextKey } from "../../i18n/translate.ts";
import type { Opening } from "../../play/opening.ts";
import { createHeldMedia } from "../held-media.ts";
import { liveSlide } from "../live-slide.ts";
import { liveRound } from "../round-moves.ts";
import type { TaskParts } from "../round-task.ts";

/** A slide of the round with its caption, and how it follows an edit. */
export interface RoundSlide {
  readonly element: HTMLElement;
  readonly refresh: () => void;
}

/** A slide with the line under it. */
function figure(app: App, stage: HTMLElement, caption: TextKey): HTMLElement {
  return h("figure", { class: "quiz-desk-slide" }, stage, h("figcaption", { class: "quiz-desk-caption" }, h("span", {}, app.t(caption))));
}

/** Shows the player's opening as soon as it is here, or that the round has no question yet. */
function drawOpening(app: App, roundId: string, stage: HTMLElement, opening: Opening | null): void {
  const quiz = app.current?.quiz;
  const round = liveRound(app, roundId)?.round;
  if (!quiz || !round) return;
  const isEmpty = round.questions.length === 0;
  stage.toggleAttribute("data-empty", isEmpty);
  if (isEmpty) {
    stage.replaceChildren(h("p", { class: "quiz-desk-empty", "data-round-empty": "" }, app.t("desk.emptyRound")));
    return;
  }
  if (!opening) return;
  if (!opening.element.isConnected) stage.replaceChildren(opening.element);
  opening.show(quiz);
}

/**
 * The slide that opens the round; the player that draws it arrives a moment later.
 * @param app - the mounted creator
 * @param roundId - the round
 * @param signal - ends with the pane
 */
export function openingSlide(app: App, roundId: string, signal: AbortSignal): RoundSlide {
  const stage = h("div", { class: "quiz-stage", "data-opening-slide": "" });
  let opening: Opening | null = null;
  let frame = 0;
  const show = (): void => { if (!signal.aborted) drawOpening(app, roundId, stage, opening); };
  void import("../../play/opening.ts").then(({ createOpening }) => {
    if (signal.aborted) return;
    opening = createOpening(app, roundId);
    show();
  }).catch(() => undefined); // because the slide only pictures what the form says: the round is edited without it as well
  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    opening?.destroy();
  }, { once: true });
  return {
    element: figure(app, stage, "desk.captionRound"),
    // At most once a frame: a name typed fast draws the last state, not every one.
    refresh() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(show);
    },
  };
}

/**
 * The first question of a round as the teams will see it.
 * @param app - the mounted creator
 * @param roundId - the round
 * @param pane - the column it stands in, and the signal that ends with it
 */
export function questionSlide(app: App, roundId: string, { side, signal }: { readonly side: HTMLElement; readonly signal: AbortSignal }): RoundSlide {
  const media = createHeldMedia(updateHold(app.context), side, signal);
  signal.addEventListener("abort", () => { media.stop(); }, { once: true });
  const live = liveSlide(app, liveRound(app, roundId)?.round.questions[0]?.id ?? "", media);
  return { element: figure(app, live.stage, "desk.caption"), refresh: live.refresh };
}

/**
 * The screen of a round that states its own task; its parts draw it again by themselves.
 * @param app - the mounted creator
 * @param task - the round's parts (round-task.ts)
 */
export function taskSlide(app: App, task: TaskParts): RoundSlide {
  task.screen.classList.add("quiz-stage");
  return { element: figure(app, task.screen, "desk.captionTask"), refresh: () => undefined };
}
