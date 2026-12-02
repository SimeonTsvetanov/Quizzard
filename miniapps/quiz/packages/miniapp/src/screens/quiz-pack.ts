// "Use Quizzard's music" in the quiz's music tools (DECISIONS 2026-12-02): one line says what it is and about how
// much it downloads; the button fills every question without music from the site's own free songs (media/pack.ts,
// loaded with the first press), with a progress line and Cancel while it downloads. A failure, Cancel or no
// connection says so and adds nothing; a success says how many questions got music, with Undo.
import { PACK_SIZE, type Quiz, questionsWithoutMusic, setWantsMusic, wantsMusic, without } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { labelButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { bytesText } from "../format.ts";
import type { PackDone } from "../media/pack.ts";
import { offerUndo } from "./common.ts";

/** The quiz with the pack's songs taken off again and "music on every question" as it was. */
function undone(current: Quiz, done: PackDone): Quiz {
  const added = new Set(done.added);
  const rounds = current.rounds.map((round) => ({ ...round, questions: round.questions.map((question) => (question.music && added.has(question.music.id) ? without(question, "music") : question)) }));
  return setWantsMusic({ ...current, rounds }, wantsMusic(done.before));
}

/** Says what the pack did, with Undo when it added songs. */
function report(app: App, done: PackDone): void {
  const { t } = app;
  if (done.given === 0) {
    app.context.shell.toast(t("music.packNone"));
    return;
  }
  const parts = [t("music.done", { count: done.given, songs: done.songs })];
  if (done.left > 0) parts.push(t("music.left", { count: done.left }));
  offerUndo(app, parts.join(" "), (current) => undone(current, done), () => { app.draw(); });
}

/** The words for a failed download, by its code. */
function failure(app: App, error: unknown): string {
  const code = error instanceof Error && "code" in error ? String(error.code) : "";
  if (code === "PACK_OFFLINE") return app.t("music.packOffline");
  return code === "PACK_CANCELLED" ? app.t("music.packCancelled") : app.t("music.packFailed");
}

/**
 * The pack's part of the music tools: its line, its button and the progress with Cancel.
 * @param app - the mounted creator
 * @param quiz - the open quiz
 * @returns the element and `run`, which starts it (also from the list of questions without music)
 */
export function packControls(app: App, quiz: Quiz): { readonly element: HTMLElement; readonly run: () => void } {
  const { t } = app;
  const missing = Math.max(1, Math.min(questionsWithoutMusic(quiz, app.env.registries).length, PACK_SIZE.songs));
  const button = labelButton("download", t("music.pack"), { class: "button", "data-music-pack": "" });
  const words = h("span", {}, "");
  const cancel = labelButton(null, t("cancel"), { class: "button", "data-music-pack-cancel": "" });
  const status = h("div", { class: "quiz-music-pack-status", role: "status", "data-music-pack-status": "" }, words, cancel);
  status.hidden = true;
  let stop: AbortController | null = null;
  cancel.addEventListener("click", () => { stop?.abort(); });
  const run = (): void => {
    if (stop) return;
    const controller = new AbortController();
    stop = controller;
    app.signal.addEventListener("abort", () => { controller.abort(); }, { once: true });
    status.hidden = false;
    words.textContent = t("music.packReading");
    void import("../media/pack.ts")
      .then(({ addPackMusic }) => addPackMusic(app, (done, total) => { words.textContent = t("music.packProgress", { n: done + 1, total }); }, controller.signal))
      .then((done) => {
        if (done === null || app.signal.aborted) return;
        report(app, done);
        app.draw();
      })
      .catch((error: unknown) => { if (!app.signal.aborted) app.context.shell.toast(failure(app, error), { tone: "error" }); })
      .finally(() => {
        stop = null;
        status.hidden = true;
      });
  };
  button.addEventListener("click", run);
  const hint = h("p", { class: "quiz-hint" }, t("music.packHint", { size: bytesText(missing * PACK_SIZE.averageBytes, app.lang) }));
  return { element: h("div", { class: "quiz-music-pack", "data-music-pack-row": "" }, hint, h("div", { class: "quiz-actions quiz-actions--stack" }, button), status), run };
}
