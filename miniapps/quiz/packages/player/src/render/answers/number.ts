import { numberReveal } from "@simeonts/quizzard-quiz-core/play";
import type { StageAnswer } from "../registry.ts";
import { writtenPart } from "./open.ts";

/** Answer type `number` on the slide: a line to write the guess on; at the reveal the number and its unit ("8,849 m"). */
export const numberAnswerSlide: StageAnswer = {
  id: "number",
  text: numberReveal,
  parts: { slide: (answer, view) => writtenPart(numberReveal(answer, view.labels), view) },
};
