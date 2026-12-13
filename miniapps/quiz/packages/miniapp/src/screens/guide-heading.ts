// The wizard asks a step's question (DECISIONS 2026-12-13; forge design → guided-start §2, §6): the small wizard and a
// bubble that is the step's heading — the tips' look (styles/tips.css), but part of the layout: no ✕, in the flow,
// covering nothing, there for as long as the step is. Used by the "New quiz" window and a first quiz's first question.
import { h } from "../dom/h.ts";

/** Inputs of {@link guideHeading}. */
export interface GuideHeadingOptions {
  /** The step's question, e.g. "What is your quiz called?". */
  readonly text: string;
  /** The heading's id: the step's group is labelled by it. */
  readonly id: string;
}

/**
 * Draws the wizard asking a step's question: an `h2` in a speech bubble beside the small wizard.
 * @param options - the words and the heading's id
 */
export function guideHeading({ text, id }: GuideHeadingOptions): HTMLElement {
  // The wizard is the shell's own logo file, as in the tips (a decoration: the words say it all).
  return h("div", { class: "quiz-tip quiz-tip--heading", "data-guide-heading": "" },
    h("img", { class: "quiz-tip-wizard", src: `${import.meta.env.BASE_URL}logo.svg`, alt: "", width: "32", height: "32" }),
    h("h2", { class: "quiz-tip-bubble quiz-guide-text", id, tabindex: "-1" }, text));
}
