// The trust line of the library's empty state (design research 2026-12-05, P11): one small, calm line under
// the first action — free, no account, works offline, the quizzes stay on this device. Its own module so the
// empty state can be rebuilt around it; every claim is checked against content/legal/privacy.md.
import type { App } from "../app/state.ts";
import { h } from "../dom/h.ts";

/**
 * Draws the trust line: plain text, not a control.
 * @param app - gives the translator
 */
export function trustLine(app: App): HTMLElement {
  return h("p", { class: "quiz-trust", "data-trust-line": "" }, app.t("library.trust"));
}
