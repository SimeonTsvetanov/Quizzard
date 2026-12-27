// What every slide the creator draws needs besides its question: the registries, the words and the
// quiz's media files. Thumbnails take a file's small still where it has one (fifty cards never
// decode fifty full pictures); the live preview and the Preview screen take the file itself and
// make its media live — a picture zooms, a clip plays — driven by the slide's own buttons.
import { type MediaEntry, type Quiz, type Round, isApart } from "@simeonts/quizzard-quiz-core";
import { type LocalMedia, type SlideInput, renderSlide, stillOf } from "@simeonts/quizzard-quiz-player/render";
import type { App } from "../app/state.ts";
import { slideLabels } from "../format.ts";

/** The parts of a slide's input that do not depend on the question. */
export type SlideProps = Pick<SlideInput, "ui" | "labels" | "mediaUrl" | "entryOf">;

/** Looks a file's description up by id in the open quiz. */
function entries(app: App): (id: string) => MediaEntry | undefined {
  const byId = new Map((app.current?.media ?? []).map((entry) => [entry.id, entry]));
  return (id) => byId.get(id);
}

/**
 * The props of a slide that shows the files themselves (the live preview, the Preview screen).
 * @param app - the mounted creator
 */
export function slideProps(app: App): SlideProps {
  return { ui: app.ui, labels: slideLabels(app.t, app.lang), mediaUrl: app.media.url, entryOf: entries(app) };
}

/**
 * A round's place among the quiz's played rounds that have questions, as the player counts them ("Round 2/5").
 * The tiebreak has none: its slides say they are apart (no place, no points; TIEBREAK-PLAN §5.3).
 * @param app - the mounted creator
 * @param round - the round
 * @param quiz - the quiz it is in, when that is not the open one
 */
export function roundPlace(app: App, round: Round, quiz: Quiz | undefined = app.current?.quiz): Pick<SlideInput, "roundPlace" | "apart"> {
  const kinds = app.env.registries.rounds;
  if (isApart(round, kinds)) return { apart: true };
  const played = (quiz?.rounds ?? []).filter((candidate) => candidate.questions.length > 0 && !isApart(candidate, kinds));
  const n = played.indexOf(round) + 1;
  return n === 0 ? {} : { roundPlace: { n, total: played.length } };
}

/**
 * The props of a thumbnail: a picture is shown by its small still when the file has one.
 * @param app - the mounted creator
 */
export function thumbProps(app: App): SlideProps {
  const entryOf = entries(app);
  return { ...slideProps(app), entryOf, mediaUrl: (id) => stillOf(entryOf(id)) ?? app.media.url(id) };
}

/**
 * Shows a slide with live media in a stage and keeps what is playing: while the question keeps its
 * kind and its file, the media part already on the stage is moved into the new slide, so typing
 * the question's text neither reloads its picture nor stops its clip.
 * @param stage - the element the slide stands in
 * @param input - the slide to draw, without `media`
 * @param media - the stage's own media link (`createLocalMedia`)
 */
export function showLive(stage: HTMLElement, input: SlideInput, media: LocalMedia): void {
  // At the reveal the picture kept for the answer is the media on show.
  const shown = input.reveal && input.question.answerMedia ? `answer:${input.question.answerMedia.id}` : `${input.question.kind}:${input.question.media?.id ?? ""}`;
  const key = shown;
  const kept = stage.getAttribute("data-media-key") === key ? stage.querySelector(".quiz-slide-media") : null;
  if (kept === null) media.stop();
  const slide = renderSlide(kept === null ? { ...input, media } : input);
  if (kept !== null) slide.querySelector(".quiz-slide-media")?.replaceWith(kept);
  stage.setAttribute("data-media-key", key);
  stage.replaceChildren(slide);
}
