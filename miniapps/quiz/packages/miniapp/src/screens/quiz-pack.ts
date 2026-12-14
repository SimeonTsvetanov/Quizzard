// "Use Quizmage's music" in the quiz's music tools (DECISIONS 2026-12-02): one line says what it is and about how
// much it downloads; the button fills every question without music from the site's own free songs (media/pack.ts,
// loaded with the first press), with a progress line and Cancel while it downloads. A failure, Cancel or no
// connection says so and adds nothing; a success says how many questions got music, with Undo. The download in
// progress lives in `app.view.packRun`, not in the drawn controls: a redraw shows its progress and Cancel again,
// and the button stays off until it ends, so a second one cannot start beside it.
import { PACK_SIZE, type Quiz, questionsWithoutMusic, setWantsMusic, wantsMusic, without } from "@simeonts/quizzard-quiz-core";
import type { App, PackRun } from "../app/state.ts";
import { updateHold } from "../dom/update-hold.ts";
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
  const parts = [`${t("music.done", { count: done.given })}${t("music.fromSongs", { count: done.songs })}`];
  if (done.left > 0) parts.push(t("music.left", { count: done.left }));
  offerUndo(app, parts.join(" "), (current) => undone(current, done), () => { app.draw(); });
}

/** The words for a failed download, by its code. */
function failure(app: App, error: unknown): string {
  const code = error instanceof Error && "code" in error ? String(error.code) : "";
  if (code === "PACK_OFFLINE") return app.t("music.packOffline");
  return code === "PACK_CANCELLED" ? app.t("music.packCancelled") : app.t("music.packFailed");
}

/** The pack's controls: its button, and the status line with its words and Cancel. */
interface Controls {
  readonly button: HTMLButtonElement;
  readonly status: HTMLElement;
  readonly words: HTMLElement;
  readonly cancel: HTMLButtonElement;
}

/**
 * Shows the run (or none) on controls: the status line with its words while this quiz downloads, the button off
 * while any download runs. The focus never falls off: from the button to Cancel as it starts, from Cancel back
 * to the button as it ends — each before the element it leaves is hidden or turned off.
 */
function paint(app: App, { button, status, words, cancel }: Controls): void {
  const run = app.view.packRun;
  const isShown = run !== null && run.quiz === app.current?.quiz.id;
  words.textContent = isShown ? run.text : "";
  if (isShown) status.hidden = false;
  if (isShown && document.activeElement === button) cancel.focus();
  button.disabled = run !== null;
  if (!isShown && status.contains(document.activeElement)) button.focus();
  status.hidden = !isShown;
}

/** The controls drawn now, if the music tools are on the screen. */
function drawn(app: App): Controls | null {
  const row = app.host.querySelector("[data-music-pack-row]");
  const button = row?.querySelector<HTMLButtonElement>("[data-music-pack]");
  const status = row?.querySelector<HTMLElement>("[data-music-pack-status]");
  const words = status?.querySelector<HTMLElement>("[data-music-pack-words]");
  const cancel = status?.querySelector<HTMLButtonElement>("[data-music-pack-cancel]");
  return button && status && words && cancel ? { button, status, words, cancel } : null;
}

/**
 * Whether the pack's button takes the focus once the screen is drawn again: its tools are on the screen and the
 * focus is on the creator's screen (which the redraw replaces) or already lost — never taken from the shell.
 */
function keepsFocus(app: App): boolean {
  const focused = document.activeElement;
  return drawn(app) !== null && (focused === null || focused === document.body || app.host.contains(focused));
}

/** Ends a run: the controls show no download; on success the screen is drawn again with the new music. */
function finish(app: App, run: PackRun, done: PackDone | null | undefined): void {
  if (app.view.packRun === run) app.view.packRun = null;
  if (app.signal.aborted) return;
  const controls = drawn(app);
  if (done === undefined || done === null) {
    if (controls) paint(app, controls);
    return;
  }
  app.view.isPackFocus = keepsFocus(app);
  report(app, done);
  app.draw();
}

/** Starts a download for the open quiz, unless one runs; the drawn controls follow it. */
function start(app: App): void {
  const quiz = app.current?.quiz.id;
  if (app.view.packRun || quiz === undefined) return;
  const run: PackRun = { quiz, stop: new AbortController(), text: app.t("music.packReading") };
  app.view.packRun = run;
  app.signal.addEventListener("abort", () => { run.stop.abort(); }, { once: true });
  // Held off until the download ends, however it ends: a reload would cut it short.
  const release = updateHold(app.context)();
  const show = (): void => { const controls = drawn(app); if (controls) paint(app, controls); };
  show();
  void import("../media/pack.ts")
    .then(({ addPackMusic }) => addPackMusic(app, (done, total) => {
      run.text = app.t("music.packProgress", { n: done + 1, total });
      show();
    }, run.stop.signal))
    .then((done) => { finish(app, run, done); })
    .catch((error: unknown) => {
      finish(app, run, undefined);
      if (!app.signal.aborted) app.context.shell.toast(failure(app, error), { tone: "error" });
    })
    .finally(release);
}

/**
 * Starts it from the list of questions without music: the folded tools open, so its progress and Cancel are seen —
 * scrolled to once the list has closed and given the focus back to the note that opened it.
 */
function startFromList(app: App): void {
  app.view.isMoreOpen = true;
  const tools = app.host.querySelector<HTMLDetailsElement>("[data-quiz-more]");
  if (tools) tools.open = true;
  start(app);
  setTimeout(() => { drawn(app)?.status.scrollIntoView({ block: "nearest" }); }, 0);
}

/**
 * The pack's part of the music tools: its line, its button and the progress with Cancel.
 * @param app - the mounted creator
 * @param quiz - the open quiz
 * @returns the element and `run`, which starts it from the list of questions without music
 */
export function packControls(app: App, quiz: Quiz): { readonly element: HTMLElement; readonly run: () => void } {
  const { t } = app;
  const without = questionsWithoutMusic(quiz, app.env.registries).length;
  // Nothing to fill: the button says why it does nothing, and stays focusable so the reason can be read.
  const full = without === 0 ? { "aria-disabled": "true", "aria-describedby": "quiz-music-pack-hint" } : {};
  const controls: Controls = {
    button: labelButton("download", t("music.pack"), { class: "button", "data-music-pack": "", ...full }),
    words: h("span", { "data-music-pack-words": "" }, ""),
    cancel: labelButton(null, t("cancel"), { class: "button", "data-music-pack-cancel": "" }),
    status: h("div", { class: "quiz-music-pack-status", role: "status", "data-music-pack-status": "" }),
  };
  controls.status.append(controls.words, controls.cancel);
  paint(app, controls);
  if (app.view.isPackFocus) {
    app.view.isPackFocus = false;
    // The row is put on the page right after this returns (quiz-actions.ts).
    queueMicrotask(() => { if (controls.button.isConnected) controls.button.focus(); });
  }
  controls.cancel.addEventListener("click", () => { app.view.packRun?.stop.abort(); });
  controls.button.addEventListener("click", () => { if (without > 0) start(app); });
  const size = bytesText(Math.min(without, PACK_SIZE.songs) * PACK_SIZE.averageBytes, app.lang);
  const hint = h("p", { class: "quiz-hint", id: "quiz-music-pack-hint", "data-music-pack-hint": "" }, without === 0 ? t("music.packAllHave") : t("music.packHint", { size }));
  return { element: h("div", { class: "quiz-music-pack", "data-music-pack-row": "" }, hint, h("div", { class: "quiz-actions quiz-actions--stack" }, controls.button), controls.status), run: () => { startFromList(app); } };
}
