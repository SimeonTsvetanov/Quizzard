// The live slide of the question on show: the slide the player will draw, drawn again at every edit, with what is playing
// kept (slide-props.ts `showLive`), and "Show answer" under it. Both arrangements of the editor place it: the phone's steps
// behind their "Preview" switch, the workspace in its right column.
import type { LocalMedia } from "@simeonts/quizzard-quiz-player/render";
import type { App } from "../app/state.ts";
import { h } from "../dom/h.ts";
import { placeOf } from "./question-moves.ts";
import { roundPlace, showLive, slideProps } from "./slide-props.ts";

/** The live slide, its switch and how to draw it again. */
export interface LiveSlide {
  /** The element the slide stands in. */
  readonly stage: HTMLElement;
  /** "Show answer"; hidden for a question that has none to show (a task). */
  readonly reveal: HTMLButtonElement;
  readonly refresh: () => void;
}

/**
 * Draws the live slide of a question.
 * @param app - the mounted creator; `view.isRevealed` says whether the answer shows, and is kept over questions
 * @param questionId - the question; a slide of one that is gone stays as it was
 * @param media - the slide's own media link: a picture zooms, a clip plays
 */
export function liveSlide(app: App, questionId: string, media: LocalMedia): LiveSlide {
  const stage = h("div", { class: "quiz-stage", "data-live-slide": "" });
  const refresh = (): void => {
    const now = placeOf(app, questionId);
    if (!now) return;
    showLive(stage, { question: now.question, round: now.round, number: now.index + 1, reveal: app.view.isRevealed, ...slideProps(app), ...roundPlace(app, now.round) }, media);
    // A task has no answer to show.
    reveal.hidden = app.env.registries.answers.get(now.question.answer.type)?.reveals === false;
  };
  const reveal = h("button", { type: "button", class: "button quiz-toggle", "aria-pressed": String(app.view.isRevealed), "data-reveal-toggle": "" }, app.t("preview.showAnswer"));
  reveal.addEventListener("click", () => {
    app.view.isRevealed = !app.view.isRevealed;
    reveal.setAttribute("aria-pressed", String(app.view.isRevealed));
    refresh();
  });
  refresh();
  return { stage, reveal, refresh };
}
