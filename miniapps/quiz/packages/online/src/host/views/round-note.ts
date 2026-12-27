// The line over the control bar at the end of an open round (docs/online/EARLIER-ANSWERS.md E3): the last question's time is
// up or every team has answered it, and the teams may still change every answer until the host closes the round. In the host's window only, on the one bar that stands
// under the stage and under the panel alike, so nothing covers the question.
import { type ExtensionHost, type SoloQuiz, h } from "@simeonts/quizzard-quiz-player/kit";
import type { HostWords } from "../i18n/index.ts";
import { offersRoundEnd } from "./face.ts";
import { hostRoot } from "./parts.ts";

/**
 * Keeps the line on the host's bar in step with the game.
 * @param host - the running player
 * @param quiz - the quiz
 * @param words - the host's words in the game's language
 * @returns the cleanup, which takes the line off the bar
 */
export function watchRoundEnd(host: ExtensionHost, quiz: SoloQuiz, words: HostWords): () => void {
  const bar = hostRoot()?.querySelector(".qp-bar");
  if (!bar) return () => undefined;
  // On the page before its words come: a status that arrives with them is not said by every screen reader.
  const line = h("p", { class: "qp-bar-note", role: "status", "data-round-note": "" });
  bar.prepend(line);
  const follow = (): void => {
    const text = offersRoundEnd(host.getState(), { quiz }) ? words.stillOpen : "";
    if (line.textContent !== text) line.textContent = text;
  };
  const stop = host.onChange(follow);
  follow();
  return () => {
    stop();
    line.remove();
  };
}
