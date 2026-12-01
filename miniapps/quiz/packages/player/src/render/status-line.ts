// The live stage's status line: one visually hidden `role="status"` element beside the canvas, so it outlives
// every view and a text set in it is read out (a status line that comes with its text is not). The heroes'
// board and opening announce on it, and the shootout's answer its result.
import { h } from "./h.ts";

/**
 * Returns the live stage's status line, made the first time; `null` off a live stage (a preview, the panel).
 * @param root - a view's root, in the page
 */
export function statusLine(root: HTMLElement): HTMLElement | null {
  const stage = root.closest<HTMLElement>('[data-stage="live"]');
  if (stage === null) return null;
  const known = stage.querySelector<HTMLElement>(":scope > [data-qh-status]");
  if (known !== null) return known;
  // Visually hidden: the view shows what it says; the line only reads it out.
  const line = h("p", { class: "qp-visually-hidden", role: "status", "data-qh-status": "" });
  stage.append(line);
  return line;
}
