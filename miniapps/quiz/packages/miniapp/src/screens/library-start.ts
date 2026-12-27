// The library's first tile: the ways to start a quiz — "New quiz" (its window: new-quiz-window.ts), "Make a quiz with
// AI" and "Open a quiz file" —, and as its last line, apart from them, the way into a game someone else hosts. Always the grid's first cell, at the same place with no quiz or with thirty. A quiz file
// dropped anywhere on the library opens too.
import { QUIZ_FILE_EXTENSION, QUIZ_FILE_MIME } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { labelButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { openFilePicker, updateHold, whileHeld } from "../dom/update-hold.ts";
import { aiButton } from "./ai-door.ts";
import { addButton } from "./common.ts";

/** Opens the "New quiz" window; its code is loaded with the first press. */
function openNewQuiz(app: App): void {
  void import("./new-quiz-window.ts").then(({ openNewQuizWindow }) => { if (!app.signal.aborted) openNewQuizWindow(app); }).catch(() => {
    if (!app.signal.aborted) app.context.shell.toast(app.t("menu.failed"), { tone: "error" });
  });
}

/** Opens a picked or dropped quiz file, with updates held off until it is stored; the quiz-file code comes with the first. */
function openFile(app: App, file: File): void {
  void whileHeld(updateHold(app.context), () => import("../quizfile/open.ts").then(({ openQuizFile }) => openQuizFile(app, file))).catch(() => {
    if (!app.signal.aborted) app.context.shell.toast(app.t("file.openFailed"), { tone: "error" });
  });
}

/** "Open a quiz file": the system's file picker behind a button. */
function openFileButton(app: App): HTMLElement[] {
  const input = h("input", { type: "file", class: "visually-hidden", accept: `${QUIZ_FILE_EXTENSION},${QUIZ_FILE_MIME},application/octet-stream`, tabindex: "-1", "aria-hidden": "true", "data-open-file-input": "" });
  input.addEventListener("change", () => {
    const [file] = input.files ?? [];
    input.value = "";
    if (file) openFile(app, file);
  });
  const button = labelButton("folder", app.t("file.open"), { "data-open-file": "" });
  button.addEventListener("click", () => { openFilePicker(input, updateHold(app.context)); });
  return [button, input];
}

/**
 * "Have a code? Join a game" (online PLAN ON-08c; Moni 2026-12-17: in Quizzes, not on Home or in the app menu): a team's
 * phone opens the join page, where the room's PIN from the big screen is typed. A plain link: the page is the site's own
 * `/join`, told the app's language (the page would take the browser's).
 */
function joinLine(app: App): HTMLElement {
  const href = new URL(`${import.meta.env.BASE_URL}join/?lang=${app.lang}`, location.origin).href;
  return h("p", { class: "quiz-start-join" }, app.t("library.joinCode"), " ", h("a", { href, "data-join-game": "" }, app.t("library.join")));
}

/**
 * Draws the start tile. "New quiz" is the library's one filled button.
 * @param app - the mounted creator
 */
export function startTile(app: App): HTMLElement {
  const create = addButton(app.t("library.new"), "data-new-quiz");
  create.setAttribute("aria-haspopup", "dialog");
  create.addEventListener("click", () => { openNewQuiz(app); });
  return h("div", { class: "quiz-start", "data-start": "" }, create, aiButton(app, "quiz"), ...openFileButton(app), joinLine(app));
}

/**
 * Opens a quiz file dropped anywhere on the library (a computer's way).
 * @param app - the mounted creator
 * @param screen - the library's screen
 */
export function takeDrops(app: App, screen: HTMLElement): void {
  const isFile = (event: DragEvent): boolean => event.dataTransfer?.types.includes("Files") ?? false;
  screen.addEventListener("dragover", (event) => {
    if (!isFile(event)) return;
    event.preventDefault();
    screen.setAttribute("data-over", "");
  });
  for (const name of ["dragleave", "dragend", "drop"]) screen.addEventListener(name, () => { screen.removeAttribute("data-over"); });
  screen.addEventListener("drop", (event) => {
    const file = event.dataTransfer?.files[0];
    if (!file) return;
    event.preventDefault();
    openFile(app, file);
  });
}
