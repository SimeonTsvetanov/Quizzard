// The ways to the sample quizzes from the library: the button of its greeting, and the row under the quizzes — a
// heading with the way to all of them, and a few samples as cards (screens/samples-row.ts, loaded once the library
// is on show, in a place kept for them). Small and eager; the samples and their sheet (samples.ts) are not.
import type { App } from "../app/state.ts";
import { labelButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import type { IconName } from "../dom/icons.ts";

/** How many samples there are (samples.ts `SAMPLES`; a unit test holds the two together). */
export const SAMPLES_COUNT = 6;

/** From this many quizzes the row shows no samples any more, only its heading with the way to them. */
const ROW_UNTIL = 12;

/**
 * A button that opens the sheet of sample quizzes; says so when their code cannot be loaded (offline before it was cached).
 * @param app - the mounted creator
 * @param label - its words
 * @param look - its mark, or `null` for words only, its classes, and its `data-*` hook when that is not the one of the
 * first way to the samples, which gets the focus back after a sample was played (app/mount.ts `returnFocus`)
 */
export function samplesButton(app: App, label: string, look: { readonly mark: IconName | null; readonly class: string; readonly hook?: string }): HTMLButtonElement {
  const button = labelButton(look.mark, label, { class: look.class, [look.hook ?? "data-samples"]: "" });
  button.addEventListener("click", () => {
    void import("./samples.ts").then(({ openSamples }) => { openSamples(app); }).catch(() => {
      if (!app.signal.aborted) app.context.shell.toast(app.t("samples.notLoaded"), { tone: "error" });
    });
  });
  return button;
}

/**
 * Draws "Try a sample quiz" under the quizzes.
 * @param app - the mounted creator
 * @param quizCount - how many quizzes the library has
 */
export function samplesRow(app: App, quizCount: number): HTMLElement {
  const { t } = app;
  const all = samplesButton(app, t("samples.all", { count: SAMPLES_COUNT }), { mark: null, class: "quiz-samples-all", ...(quizCount === 0 ? { hook: "data-samples-all" } : {}) });
  const head = h("div", { class: "quiz-samples-head" }, h("h2", { class: "quiz-section", id: "quiz-samples-title" }, t("samples.row")), h("p", { class: "quiz-samples-text" }, t("samples.rowText")), all);
  const row = h("section", { class: "quiz-samples", "aria-labelledby": "quiz-samples-title" }, head);
  if (quizCount >= ROW_UNTIL) return row;
  const list = h("ul", { class: "quiz-samples-cards quiz-library-grid", role: "list", "data-samples-row": "" });
  row.append(list);
  // Without them (offline before they were kept) the heading stays: its button says why nothing opens.
  void import("./samples-row.ts").then(({ fillSamplesRow }) => { fillSamplesRow(app, list); }).catch(() => { list.hidden = true; });
  return row;
}
