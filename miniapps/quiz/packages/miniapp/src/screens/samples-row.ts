// The samples shown as cards under the library's quizzes (lazy: with the samples themselves, once the library is on
// show). A press opens what the sheet of all samples opens for one: play it, or make an own copy (samples.ts).
import "../styles/samples-row.css";
import type { App } from "../app/state.ts";
import { h } from "../dom/h.ts";
import { icon } from "../dom/icons.ts";
import { type Offer, listOffers, offerSize, openOffer } from "./samples.ts";

/** The most samples in the row: one a column on the widest screen; styles/samples-row.css hides those with no column. */
const MAX_IN_ROW = 4;

function card(app: App, offer: Offer): HTMLElement {
  const { sample, quiz } = offer;
  const button = h("button", { type: "button", class: "quiz-sample", "aria-haspopup": "dialog", "data-sample-card": sample.id },
    h("span", { class: "quiz-sample-mark", "aria-hidden": "true" }, icon("play")),
    h("span", { class: "quiz-sample-words" }, h("span", { class: "quiz-sample-name", lang: sample.language }, quiz.name), h("span", { class: "quiz-sample-size" }, offerSize(app, offer))));
  button.addEventListener("click", () => { openOffer(app, offer); });
  return h("li", {}, button);
}

/**
 * Fills the row with samples, those in the app's language first.
 * @param app - the mounted creator, on the library
 * @param list - the row's empty list, its place kept
 */
export function fillSamplesRow(app: App, list: HTMLElement): void {
  if (list.isConnected) list.replaceChildren(...listOffers(app).slice(0, MAX_IN_ROW).map((offer) => card(app, offer)));
}
