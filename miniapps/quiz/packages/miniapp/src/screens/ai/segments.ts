// A one-of-a-few choice of the AI windows drawn as a segmented row (design ui-patterns §3): native radio buttons under
// tiles, so it is one Tab stop, the arrow keys move and a screen reader hears a radio group. The assistant to give the
// prompt to (send.ts) and who plays (door.ts) use it; the chosen tile is lifted, never filled with the accent — the
// window's one filled button stays "Copy and open".
import { h } from "../../dom/h.ts";

/** One tile: the value it stands for and its words. */
export interface SegmentOption {
  readonly value: string;
  readonly label: string;
}

/** What a segmented row shows and does. */
export interface SegmentSpec {
  readonly legend: string;
  /** The radio group's name; unique in the window. */
  readonly name: string;
  /** The `data-*` hook every radio carries, with its value (`data-ai-assistant="chatgpt"`). */
  readonly hook: string;
  readonly options: readonly SegmentOption[];
  /** The value chosen; none is checked when it is not one of the tiles. */
  readonly value: string;
  /** A tile was chosen by the person. */
  onPick(value: string): void;
}

/** A segmented row on screen. */
export interface Segments {
  readonly element: HTMLFieldSetElement;
  /** Shows another value as chosen (none when it has no tile), without calling `onPick`. */
  show(value: string): void;
}

/**
 * Builds a segmented row of radio buttons.
 * @param spec - legend, name, hook, tiles, the chosen value and the listener
 */
export function segments(spec: SegmentSpec): Segments {
  const radios = spec.options.map(({ value, label }) => {
    const input = h("input", { type: "radio", name: spec.name, value, class: "quiz-ai-radio", [spec.hook]: value });
    input.addEventListener("change", () => { if (input.checked) spec.onPick(value); });
    return { input, tile: h("label", { class: "quiz-ai-segment" }, input, h("span", {}, label)) };
  });
  const show = (value: string): void => {
    for (const { input } of radios) input.checked = input.value === value;
  };
  show(spec.value);
  // A radio group by role too (not only a group of radios), named by its legend.
  const legendId = `${spec.name}-legend`;
  const legend = h("legend", { class: "quiz-ai-label", id: legendId }, spec.legend);
  const element = h("fieldset", { class: "quiz-ai-group", role: "radiogroup", "aria-labelledby": legendId }, legend, h("div", { class: "quiz-ai-segments", "data-count": String(radios.length) }, ...radios.map(({ tile }) => tile)));
  return { element, show };
}
