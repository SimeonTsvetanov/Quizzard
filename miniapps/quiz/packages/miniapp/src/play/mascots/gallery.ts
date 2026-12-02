// The gallery of the /mascots playground: every registered mascot (name, family, id) in idle, in the team colour
// picked above it. From the registry alone: a new mascot in mascots.ts shows here with nothing else to add.
import { h } from "../../dom/h.ts";
import { colourGroup, viewHead } from "./controls.ts";
import type { LabContext } from "./lab.ts";

/** A drawn view: its element and how to stop what it plays. */
export interface LabView {
  readonly element: HTMLElement;
  destroy(): void;
}

/**
 * Draws the gallery.
 * @param context - the heroes and the registry
 */
export function galleryView({ heroes, lab, mascots }: LabContext): LabView {
  const figures = mascots.map((mascot) => heroes.figure({ hero: mascot.id, colour: 0, mode: "idle" }));
  const cards = mascots.map((mascot, index) => h("li", { class: "quiz-lab-card", "data-mascot": mascot.id },
    h("div", { class: "quiz-lab-figure quiz-lab-figure--gallery" }, figures[index]?.element ?? ""),
    h("h3", { class: "quiz-lab-h3" }, mascot.name),
    h("p", { class: "quiz-lab-meta" }, `Family: ${mascot.family}`),
    h("p", { class: "quiz-lab-meta" }, "Id: ", h("code", {}, mascot.id))));
  const paint = (colour: number): void => {
    for (const figure of figures) {
      lab.paintTeam(figure.element, colour);
      lab.paintTeam(figure.element.querySelector("svg") ?? figure.element, colour);
    }
  };
  const element = h("section", { class: "quiz-lab-view", "data-lab-view": "gallery", "aria-labelledby": "quiz-lab-gallery" },
    viewHead("Gallery", `Every registered mascot (${String(mascots.length)}) in idle, in one team colour.`),
    colourGroup(lab, 0, paint),
    h("ul", { class: "quiz-lab-grid", role: "list", "data-lab-gallery": "" }, ...cards));
  element.querySelector("h2")?.setAttribute("id", "quiz-lab-gallery");
  return { element, destroy: () => { for (const figure of figures) figure.setMode("still"); } };
}
