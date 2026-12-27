// The first slide of the library's only quiz, on its card (lazy: asked for by library-card.ts once the library is on
// show, with the screens of a quiz, which are fetched then anyway). A picture of the slide: nothing in it plays.
import type { App } from "../app/state.ts";
import { slideLabels } from "../format.ts";
import { renderSlide } from "../render/slide.ts";
import { roundPlace } from "./slide-props.ts";
import { stillOf } from "@simeonts/quizzard-quiz-player/render";

/**
 * Draws a quiz's first question in a place of the library.
 * @param app - the mounted creator, on the library
 * @param place - the element the slide stands in
 * @param quizId - the quiz
 * @returns `false` when there is nothing to draw
 */
export async function drawFirstSlide(app: App, place: HTMLElement, quizId: string): Promise<boolean> {
  const [{ UI }, loaded] = await Promise.all([import("./deck.ts"), app.store.get(quizId)]);
  if (!loaded.ok) return false;
  const { quiz, media } = loaded;
  const round = quiz.rounds.find((one) => one.questions.length > 0);
  const question = round?.questions[0];
  if (!round || !question) return false;
  const entryOf = (id: string): (typeof media)[number] | undefined => media.find((entry) => entry.id === id);
  // The small still of a picture is in its description; only a file without one is read, its address let go with the screen.
  const mediaId = question.media?.id;
  const file = mediaId === undefined || stillOf(entryOf(mediaId)) !== null ? undefined : (await app.store.media(quizId)).get(mediaId);
  if (!place.isConnected) return true; // because another screen (or drawing) took its place meanwhile
  const url = file === undefined ? null : URL.createObjectURL(file);
  if (url !== null) {
    const { cleanup } = app.view;
    app.view.cleanup = () => {
      cleanup?.();
      URL.revokeObjectURL(url);
    };
  }
  place.replaceChildren(renderSlide({
    question, round, number: 1, reveal: false, ui: UI, labels: slideLabels(app.t, app.lang), entryOf,
    mediaUrl: (id) => stillOf(entryOf(id)) ?? (id === mediaId ? url : null), ...roundPlace(app, round, quiz),
  }));
  return true;
}
