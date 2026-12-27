// The windows of the bar's menu: Export, the quiz file, Music and Credits, each with the same parts the phone's steps show
// under "Quiz file, printing and music" (quiz-files.ts, quiz-music.ts, quiz-credits.ts). A window stays open while the
// workspace brings itself up to date, and its body is drawn anew with it (`desk.refreshWindow`).
import type { Quiz } from "@simeonts/quizzard-quiz-core";
import type { App } from "../../app/state.ts";
import { h } from "../../dom/h.ts";
import { bytesText } from "../../format.ts";
import { checkUnfinished } from "../launch.ts";
import { exportControl, mediaMeter, quizFileRow } from "../quiz-files.ts";
import type { Desk } from "./desk.ts";
import { focusHook } from "./focus-hook.ts";

/** One window of the menu. */
interface QuizWindow {
  readonly title: string;
  /** Draws what the window shows, for the quiz as it is now. */
  readonly body: (quiz: Quiz) => readonly HTMLElement[];
}

/** Opens a window and keeps its body up to date until it closes. */
function openWindow(desk: Desk, { title, body }: QuizWindow): void {
  const { app } = desk;
  void import("../../dom/sheet.ts").then(({ openSheet }) => {
    if (app.signal.aborted || !app.current) return;
    const box = h("div", { class: "quiz-desk-window", "data-quiz-window": "" });
    const fill = (): void => {
      const quiz = app.current?.quiz;
      const focus = focusHook(box);
      if (quiz) box.replaceChildren(...body(quiz));
      if (focus !== null) box.querySelector<HTMLElement>(focus)?.focus();
    };
    fill();
    openSheet({ host: app.host, title, items: [], body: box, closeLabel: app.t("menu.close") });
    desk.refreshWindow = fill;
    box.closest("dialog")?.addEventListener("close", () => { if (desk.refreshWindow === fill) desk.refreshWindow = null; });
  }).catch(() => { if (!app.signal.aborted) app.context.shell.toast(app.t("menu.failed"), { tone: "error" }); });
}

/** What the last export of this visit saved. */
function exportedLine(app: App, quiz: Quiz): HTMLElement[] {
  const made = app.view.exported;
  return made?.quiz === quiz.id ? [h("p", { class: "quiz-hint", "data-exported": "" }, app.t("export.saved", { name: made.name, size: bytesText(made.bytes, app.lang) }))] : [];
}

/**
 * "Export to play": what it makes, the button with its progress, and what the last one saved.
 * @param desk - what the workspace's parts share
 */
export function openExportWindow(desk: Desk): void {
  const { app } = desk;
  openWindow(desk, {
    title: app.t("quiz.export"),
    body: (quiz) => {
      const { button, progress, run } = exportControl(app, quiz);
      button.classList.add("button--primary");
      button.addEventListener("click", () => { checkUnfinished(app, "export", run); });
      return [h("p", { class: "quiz-hint" }, app.t("desk.exportText")), h("div", { class: "quiz-actions quiz-actions--stack" }, button), progress, ...exportedLine(app, quiz)];
    },
  });
}

/**
 * The quiz file: save it, share it, and how much of a quiz's room for media is used.
 * @param desk - what the workspace's parts share
 */
export function openFileWindow(desk: Desk): void {
  const { app } = desk;
  openWindow(desk, { title: app.t("desk.file"), body: (quiz) => [quizFileRow(app, quiz), mediaMeter(app, quiz)].filter((part) => part !== null) });
}

/**
 * Music for the whole quiz; its tools are a chunk of their own (quiz-music.ts).
 * @param desk - what the workspace's parts share
 */
export function openMusicWindow(desk: Desk): void {
  const { app } = desk;
  void import("../quiz-music.ts").then(({ musicNote, musicRow }) => {
    if (app.signal.aborted) return;
    openWindow(desk, {
      title: app.t("desk.music"),
      body: (quiz) => {
        const row = musicRow(app, quiz);
        const note = musicNote(app, quiz, row);
        return [...(note ? [note] : []), row.element];
      },
    });
  }).catch(() => { if (!app.signal.aborted) app.context.shell.toast(app.t("menu.failed"), { tone: "error" }); });
}

/**
 * The credits of the quiz's free files.
 * @param app - the mounted creator, with the quiz open
 */
export function openCreditsWindow(app: App): void {
  void import("../quiz-credits.ts").then(({ openQuizCredits }) => { if (!app.signal.aborted && app.current) openQuizCredits(app, app.current.quiz); }).catch(() => {
    if (!app.signal.aborted) app.context.shell.toast(app.t("menu.failed"), { tone: "error" });
  });
}
