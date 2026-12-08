// The player's speech bubble (styles/solo.css `.qp-bubble`): a short note on the stage — the teams screen's "Playing
// alone" (SOLO-SPEC S7) and the score screen's "Mark each typed answer first" (S6). The player has no tips of its own
// and the creator's are not in the exported page, so it is this small element.
import { h } from "../render/h.ts";

/**
 * A speech bubble with a text.
 * @param text - its words
 * @param props - more attributes (`role="note"` where it is part of the screen)
 */
export function bubble(text: string, props: Readonly<Record<string, string>> = {}): HTMLElement {
  return h("p", { class: "qp-bubble", ...props }, text);
}
