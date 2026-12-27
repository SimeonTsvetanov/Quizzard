// The credits of the quiz's free files on its own page (agents media PLAN MD-14; lazy, asked for only by a quiz with a
// credited file): the last row of the folded tools, whose button opens the list in a sheet — the same list the player's
// menu and the exported page show (player credits/).
import "../styles/credits.css";
import { type MediaCredit, type Quiz, creditsOf } from "@simeonts/quizzard-quiz-core";
import { CREDITS_WORDS, creditsList } from "@simeonts/quizzard-quiz-player/credits";
import type { App } from "../app/state.ts";
import { labelButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { openSheet } from "../dom/sheet.ts";

/**
 * Opens the list of the credits of a quiz's files.
 * @param app - the mounted creator, with the quiz open
 * @param quiz - the open quiz
 */
export function openQuizCredits(app: App, quiz: Quiz): void {
  openCredits(app, creditsOf(quiz, app.current?.media ?? []));
}

function openCredits(app: App, credits: readonly MediaCredit[]): void {
  const { title, hint } = CREDITS_WORDS[app.lang];
  openSheet({ host: app.host, title, text: hint, items: [], body: creditsList(credits, app.lang, "quiz-sheet-list quiz-credits"), closeLabel: app.t("menu.close") });
}

/**
 * The credits' row of the quiz's folded tools.
 * @param app - the mounted creator, with the quiz open
 * @param quiz - the open quiz
 * @returns `null` when none of the files the quiz uses has a credit
 */
export function creditsRow(app: App, quiz: Quiz): HTMLElement | null {
  const credits = creditsOf(quiz, app.current?.media ?? []);
  if (credits.length === 0) return null;
  const { title, hint } = CREDITS_WORDS[app.lang];
  const open = labelButton("info", title, { class: "button", "data-credits-open": "" });
  open.addEventListener("click", () => { openCredits(app, credits); });
  return h("div", { class: "quiz-file-row", "data-credits-row": "" }, h("p", { class: "quiz-hint" }, hint), h("div", { class: "quiz-actions quiz-actions--stack" }, open));
}
