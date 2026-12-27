// The bar's "⋯": what is done with the whole quiz now and then — Export, the quiz file, printing, music, credits, an
// assistant's check, the size of its media. Each opens a window of its own (windows.ts) or does its work at once; nothing
// is folded away on the page.
import { type Quiz, creditsOf, questionsWithoutMusic, usedMediaBytes, wantsMusic } from "@simeonts/quizzard-quiz-core";
import { bytesText } from "../../format.ts";
import type { App } from "../../app/state.ts";
import type { SheetItem } from "../../dom/sheet.ts";
import { openAiLazily } from "../ai-door.ts";
import { printQuiz } from "../quiz-actions.ts";
import type { Desk } from "./desk.ts";
import { openCreditsWindow, openExportWindow, openFileWindow, openMusicWindow } from "./windows.ts";

/** A line whose action closes the menu. */
const run = (action: () => void) => (): undefined => {
  action();
  return undefined;
};

/** What the Music line says under its name: how many questions still have none, while the quiz asks for music. */
function musicDetail(app: App, quiz: Quiz): { readonly detail?: string } {
  const count = wantsMusic(quiz) ? questionsWithoutMusic(quiz, app.env.registries).length : 0;
  return count === 0 ? {} : { detail: app.t("music.missing", { count }) };
}

/** The menu's lines for the quiz as it is now. */
function items(desk: Desk, quiz: Quiz): SheetItem[] {
  const { app } = desk;
  const { t } = app;
  const media = app.current?.media ?? [];
  const isEmpty = quiz.rounds.every((round) => round.questions.length === 0);
  const used = usedMediaBytes(quiz, media);
  return [
    { label: t("quiz.export"), icon: "download", hook: "data-menu-export", isOff: isEmpty, run: run(() => { openExportWindow(desk); }) },
    { label: t("desk.file"), icon: "file", hook: "data-menu-file", ...(used === 0 ? {} : { detail: t("desk.mediaSize", { size: bytesText(used, app.lang) }) }), run: run(() => { openFileWindow(desk); }) },
    { label: t("print.button"), icon: "print", hook: "data-print-answers", isOff: isEmpty, run: run(() => { printQuiz(app); }) },
    { label: t("desk.music"), icon: "audio", hook: "data-menu-music", ...musicDetail(app, quiz), run: run(() => { openMusicWindow(desk); }) },
    { label: t("ai.check"), icon: "ai", hook: "data-ai-open-check", isOff: isEmpty, run: run(() => { void openAiLazily(app, "check"); }) },
    ...(creditsOf(quiz, media).length === 0 ? [] : [{ label: t("desk.credits"), icon: "info" as const, hook: "data-credits-open", run: run(() => { openCreditsWindow(app); }) }]),
  ];
}

/**
 * Opens the menu of the whole quiz.
 * @param desk - what the workspace's parts share
 * @param anchor - the button pressed: the menu opens under it
 */
export function openQuizMenu(desk: Desk, anchor: HTMLElement): void {
  const { app } = desk;
  void import("../../dom/sheet.ts").then(({ openSheet }) => {
    const quiz = app.current?.quiz;
    if (app.signal.aborted || !quiz) return;
    openSheet({ host: app.host, title: app.t("desk.more"), items: items(desk, quiz), closeLabel: app.t("menu.close"), anchor });
  }).catch(() => { if (!app.signal.aborted) app.context.shell.toast(app.t("menu.failed"), { tone: "error" }); });
}
