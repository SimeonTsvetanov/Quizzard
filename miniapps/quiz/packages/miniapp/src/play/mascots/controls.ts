// The /mascots playground's controls: a labelled select, a set of radio chips and the thirteen team colours. Native
// inputs (arrows, labels and names work without script), text in as text. English only: the page is a developer's
// tool, unlisted (DECISIONS 2026-12-01).
import { h } from "../../dom/h.ts";
import type { HeroesChunk } from "./lab.ts";

/** One choice of a select or a chip set. */
export interface Choice {
  readonly value: string;
  readonly label: string;
}

let fieldCount = 0;

/**
 * A labelled select.
 * @param label - its label
 * @param choices - its options
 * @param value - the chosen one
 * @param onChange - called with the new value
 * @param props - more attributes of the select (`data-*` hooks)
 */
export function selectField(label: string, choices: readonly Choice[], value: string, onChange: (value: string) => void, props: Readonly<Record<string, string>> = {}): HTMLLabelElement {
  const select = h("select", { class: "quiz-lab-select", ...props }, ...choices.map((choice) => h("option", { value: choice.value }, choice.label)));
  select.value = value;
  select.addEventListener("change", () => { onChange(select.value); });
  return h("label", { class: "quiz-lab-field" }, h("span", { class: "quiz-lab-label" }, label), select);
}

/**
 * A group of radio chips with a legend.
 * @param legend - what the group chooses
 * @param choices - the chips
 * @param value - the chosen one
 * @param onChange - called with the new value
 */
export function chipGroup(legend: string, choices: readonly Choice[], value: string, onChange: (value: string) => void): HTMLFieldSetElement {
  fieldCount += 1;
  const name = `quiz-lab-${String(fieldCount)}`;
  const chips = choices.map((choice) => {
    const input = h("input", { type: "radio", name, value: choice.value, class: "quiz-lab-chip-input" });
    input.checked = choice.value === value;
    input.addEventListener("change", () => { if (input.checked) onChange(choice.value); });
    return h("label", { class: "quiz-lab-chip" }, input, h("span", {}, choice.label));
  });
  return h("fieldset", { class: "quiz-lab-chips" }, h("legend", { class: "quiz-lab-label" }, legend), ...chips);
}

/** The colours' names, for their labels (catalogue.ts `TEAM_COLOURS` order). */
const COLOUR_NAMES = ["blue", "red", "gold", "yellow", "green", "sky", "pink", "violet", "orange", "teal", "brown", "silver", "magenta"];

/**
 * The thirteen team colours as radio swatches.
 * @param lab - the heroes' lab (its team colours)
 * @param value - the chosen colour, 0–12
 * @param onChange - called with the new colour
 */
export function colourGroup(lab: HeroesChunk["lab"], value: number, onChange: (colour: number) => void): HTMLFieldSetElement {
  fieldCount += 1;
  const name = `quiz-lab-${String(fieldCount)}`;
  const swatches = lab.TEAM_COLOURS.map((colour, index) => {
    const input = h("input", { type: "radio", name, value: String(index), class: "quiz-lab-chip-input", "aria-label": `Team colour ${String(index + 1)}, ${COLOUR_NAMES[index] ?? ""}` });
    input.checked = index === value;
    input.addEventListener("change", () => { if (input.checked) onChange(index); });
    const dot = h("span", { class: "quiz-lab-swatch-dot", "aria-hidden": "true" });
    dot.style.setProperty("--quiz-lab-swatch", colour.main);
    return h("label", { class: "quiz-lab-swatch", title: COLOUR_NAMES[index] ?? "" }, input, dot);
  });
  return h("fieldset", { class: "quiz-lab-chips quiz-lab-swatches" }, h("legend", { class: "quiz-lab-label" }, "Team colour"), ...swatches);
}

/**
 * A button with words.
 * @param label - its words
 * @param onClick - what it does
 * @param props - more attributes (`data-*` hooks)
 */
export function button(label: string, onClick: () => void, props: Readonly<Record<string, string>> = {}): HTMLButtonElement {
  const element = h("button", { type: "button", class: "button quiz-lab-button", ...props }, label);
  element.addEventListener("click", onClick);
  return element;
}

/**
 * A view's heading and lead.
 * @param title - the heading
 * @param lead - one sentence under it
 */
export function viewHead(title: string, lead: string): HTMLElement {
  return h("header", { class: "quiz-lab-view-head" }, h("h2", { class: "quiz-lab-h2", tabindex: "-1" }, title), h("p", { class: "quiz-lab-lead" }, lead));
}
