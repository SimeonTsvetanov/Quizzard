// What is done with a whole quiz, on its header card: Play, Preview and Export — equal buttons, one
// line each — then what is not finished yet, what the last export saved, and, folded away, the quiz
// file (save, share). Play and Export ask first while questions are unfinished (screens/launch.ts).
// Until one question is finished there is nothing to play: one line says what to do instead of three
// disabled buttons, and leads there (design research 2026-12-05, Top 10 #4; a new quiz's empty round, 2026-12-13).
import { type Quiz, canAddQuestion, canPlay, playedRounds, shapeOf, unfinishedQuestions } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { labelButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { icon } from "../dom/icons.ts";
import { bytesText } from "../format.ts";
import { celebrateFirstPlayable } from "./celebrate.ts";
import { isWide } from "./common.ts";
import { checkUnfinished, playQuiz } from "./launch.ts";
import { edit } from "./question-moves.ts";
import { exportControl, quizFileRow } from "./quiz-files.ts";
import { openRound } from "./round-moves.ts";
import { tipBubble } from "./tips.ts";

/** "3 questions are not finished": a way to the first of them; nothing for a finished quiz. */
function unfinishedNote(app: App, quiz: Quiz): HTMLElement | null {
  const list = unfinishedQuestions(quiz, app.env.registries);
  const first = list[0];
  if (!first) return null;
  const link = h("button", { type: "button", class: "quiz-note-link", "data-quiz-unfinished": String(list.length) }, icon("alert", 18), h("span", {}, app.t("quiz.unfinished", { count: list.length })));
  link.addEventListener("click", () => { edit(app, first.question.id); });
  return link;
}

/**
 * Prints the host's sheet of the open quiz: rounds, questions, answers, explanations, host notes, points — for the table.
 * @param app - the mounted creator
 */
export function printQuiz(app: App): void {
  void import("../print/sheet.ts").then(({ printAnswers }) => { if (!app.signal.aborted && app.current) printAnswers(app, app.current.quiz); }).catch(() => {
    if (!app.signal.aborted) app.context.shell.toast(app.t("menu.failed"), { tone: "error" });
  });
}

/** "Print answers" with a line of what it prints. */
function printRow(app: App): HTMLElement {
  const { t } = app;
  const print = labelButton("print", t("print.button"), { class: "button", "data-print-answers": "" });
  print.addEventListener("click", () => { printQuiz(app); });
  return h("div", { class: "quiz-file-row", "data-print-row": "" }, h("p", { class: "quiz-hint" }, t("print.hint")), h("div", { class: "quiz-actions quiz-actions--stack" }, print));
}

/** The quiz file, folded away under the main actions: what it is for, "Save quiz file", "Share" — and more tools next to them. */
function fileTools(app: App, quiz: Quiz): HTMLElement {
  const tools = h("details", { class: "quiz-more", "data-quiz-more": "" },
    h("summary", { class: "quiz-settings-summary" }, icon("file", 20), h("span", { class: "quiz-settings-name" }, app.t("quiz.more"))),
    quizFileRow(app, quiz),
    printRow(app));
  tools.open = app.view.isMoreOpen;
  tools.addEventListener("toggle", () => { app.view.isMoreOpen = tools.open; });
  return tools;
}

/** The place of the credits, last among the folded tools; filled (screens/quiz-credits.ts) only when a file has one. */
function creditsPlace(app: App, quiz: Quiz): HTMLElement {
  const place = h("div");
  if (app.current?.media.some((entry) => entry.credit) !== true) return place;
  void import("./quiz-credits.ts").then(({ creditsRow }) => {
    const row = app.signal.aborted ? null : creditsRow(app, quiz);
    if (row) place.append(row);
  }).catch(() => undefined); // because the row is a second way to the list: the player's menu has it too
  return place;
}

/**
 * Where a quiz that cannot be played yet is made playable: its first unfinished question; while there is none, the first
 * round that takes one (a new quiz's empty "Round 1"), its "Add question" focused.
 * @param app - the mounted creator
 * @param quiz - the open quiz
 * @returns the way there; `null` when no round takes a question
 */
export function toPlayable(app: App, quiz: Quiz): (() => void) | null {
  const first = unfinishedQuestions(quiz, app.env.registries)[0];
  if (first) return () => { edit(app, first.question.id, "push", '[data-focus="prompt"]'); };
  const room = playedRounds(quiz, app.env.registries.rounds).find((round) => canAddQuestion(round) && !shapeOf(round, app.env.registries));
  return room ? () => { openRound(app, room.id, "[data-add-question]"); } : null;
}

/** "Add a question with its answer to play": a way there ({@link toPlayable}); plain words when there is none. */
function playHint(app: App, quiz: Quiz): HTMLElement {
  const text = app.t("quiz.playHint");
  const go = toPlayable(app, quiz);
  if (!go) return h("p", { class: "quiz-hint", "data-play-hint": "" }, text);
  const link = h("button", { type: "button", class: "quiz-note-link", "data-play-hint": "" }, icon("pencil", 18), h("span", {}, text));
  link.addEventListener("click", go);
  return link;
}

/**
 * One tip in context under the buttons (Top 10 #9), once each per device: first how to play on a TV, at the next
 * visit what Export makes. Focus goes back to the button it is about.
 */
function actionsTip(app: App, quiz: Quiz): HTMLElement | null {
  // On a phone a round's screen keeps the quiz's card hidden: a tip there would count as seen unseen. Right after the
  // guided start the page's one tip is its hand-over (quiz.ts): these wait for a later visit.
  if ((app.route.screen === "round" && !isWide()) || app.view.handOver === quiz.id) return null;
  const at = (hook: string) => () => app.host.querySelector<HTMLElement>(hook);
  return tipBubble(app, "tv", { focusAfter: at("[data-play-quiz]") }) ?? tipBubble(app, "export", { focusAfter: at("[data-export]") });
}

/**
 * Draws the actions of a quiz.
 * @param app - the mounted creator
 * @param quiz - the open quiz
 */
export function quizActions(app: App, quiz: Quiz): HTMLElement {
  const { t } = app;
  if (!canPlay(quiz, app.env.registries)) return h("div", { class: "quiz-actions-box" }, playHint(app, quiz));
  const first = quiz.rounds.flatMap((round) => round.questions)[0];
  const play = labelButton("play", t("quiz.play"), { class: "button button--primary", "data-play-quiz": "", "data-focus": "play" });
  const preview = labelButton("eye", t("quiz.preview"), { class: "button", "data-preview-quiz": "" });
  const { button: exportButton, progress, run: runExport } = exportControl(app, quiz);
  play.addEventListener("click", () => { playQuiz(app); });
  preview.addEventListener("click", () => { if (first) app.go({ screen: "preview", quiz: quiz.id, question: first.id }); });
  exportButton.addEventListener("click", () => { checkUnfinished(app, "export", runExport); });
  const row = h("div", { class: "quiz-actions" }, play, preview, exportButton);
  const box = h("div", { class: "quiz-actions-box" }, row);
  const tip = actionsTip(app, quiz);
  if (tip) box.append(tip);
  box.append(progress);
  celebrateFirstPlayable(app, quiz.id, { row, play });
  const note = unfinishedNote(app, quiz);
  if (note) box.append(note);
  // The music tools come a moment later (screens/quiz-music.ts, its own chunk): the note under the others, the row in the folded tools.
  const noMusic = h("div", { class: "quiz-music-note" });
  box.append(noMusic);
  const made = app.view.exported;
  if (made?.quiz === quiz.id) box.append(h("p", { class: "quiz-hint", "data-exported": "" }, t("export.saved", { name: made.name, size: bytesText(made.bytes, app.lang) })));
  const tools = fileTools(app, quiz);
  box.append(tools);
  const credits = creditsPlace(app, quiz);
  tools.append(credits);
  void import("./quiz-music.ts").then(({ musicNote, musicRow }) => {
    if (app.signal.aborted || !box.isConnected) return;
    const music = musicRow(app, quiz);
    credits.before(music.element);
    const note = musicNote(app, quiz, music);
    if (note) noMusic.replaceWith(note); else noMusic.remove();
  }).catch(() => undefined);
  return box;
}
