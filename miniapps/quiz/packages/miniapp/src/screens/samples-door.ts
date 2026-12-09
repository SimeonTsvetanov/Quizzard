// The button that opens the sheet of sample quizzes (screens/samples.ts, loaded with the first press): the main
// button of an empty library, a quiet one under the cards of a full one. Small and eager; the sheet is not.
import type { App } from "../app/state.ts";
import { labelButton } from "../dom/controls.ts";

/**
 * A button that opens the sample quizzes; says so when their code cannot be loaded (offline before it was cached).
 * @param app - the mounted creator
 * @param look - its classes: the main button, or the quiet one
 * @param label - its words
 */
export function samplesButton(app: App, look: string, label: string): HTMLButtonElement {
  const button = labelButton("play", label, { class: look, "data-samples": "" });
  button.addEventListener("click", () => {
    void import("./samples.ts").then(({ openSamples }) => { openSamples(app); }).catch(() => {
      if (!app.signal.aborted) app.context.shell.toast(app.t("samples.notLoaded"), { tone: "error" });
    });
  });
  return button;
}
