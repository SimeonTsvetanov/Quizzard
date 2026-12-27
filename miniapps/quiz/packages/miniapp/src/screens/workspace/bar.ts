// The workspace's bar, in the shell's own header (one header, not two): the quiz's name, renamed where it stands, its
// totals and "2 to finish"; at the other end Preview, "⋯" (quiz-menu.ts) and Play. Play is the screen's filled button once
// the quiz can be played; until then it is quiet, says what is missing and leads there.
import { QUIZ_NAME_MAX, type Quiz, canPlay, renameQuiz, totals } from "@simeonts/quizzard-quiz-core";
import type { App } from "../../app/state.ts";
import { iconButton, labelButton } from "../../dom/controls.ts";
import { h } from "../../dom/h.ts";
import { wholeMinutes } from "../../format.ts";
import { begunUnfinished } from "../begun.ts";
import { celebrateFirstPlayable } from "../celebrate.ts";
import { playQuiz } from "../launch.ts";
import { toPlayable } from "../quiz-actions.ts";
import { preview } from "../question-moves.ts";
import type { Desk } from "./desk.ts";
import { isTyping } from "./pane.ts";
import { openQuizMenu } from "./quiz-menu.ts";
import { selectQuestion, selectedRound } from "./selection.ts";

/** The bar's two halves live in the shell's header, not in the workspace's element. */
export interface Bar {
  readonly update: () => void;
  /** Takes both halves out of the header. */
  remove(): void;
}

/** The name as a line of text that is a field when it is pressed. */
function nameInput(app: App): HTMLInputElement {
  const { t } = app;
  const name = h("input", { type: "text", class: "quiz-bar-name", maxlength: String(QUIZ_NAME_MAX), autocomplete: "off", enterkeyhint: "done", spellcheck: "false", "aria-label": t("quiz.nameLabel"), title: t("desk.rename"), placeholder: t("quiz.namePlaceholder"), "data-focus": "quiz-name", "data-quiz-name": "" });
  name.addEventListener("input", () => {
    const now = app.current?.quiz;
    fitName(name);
    if (now && app.change(renameQuiz(now, name.value))) app.context.shell.setTitle(name.value.trim() === "" ? null : name.value);
  });
  return name;
}

/** As wide as its words where the browser cannot do that by itself (CSS `field-sizing`). */
function fitName(name: HTMLInputElement): void {
  name.size = Math.max(8, name.value.length + 1);
}

/** The first question to preview: the selected one, else the first of the selected round, else the quiz's first. */
function previewStart(app: App, quiz: Quiz): string | undefined {
  if (app.route.screen === "editor") return app.route.question;
  return (selectedRound(app)?.questions[0] ?? quiz.rounds.flatMap((round) => round.questions)[0])?.id;
}

/** The name, the totals and the way to what is not finished. */
function titleHalf(app: App): { readonly element: HTMLElement; update(quiz: Quiz): void } {
  const { t } = app;
  const name = nameInput(app);
  const line = h("span", { class: "quiz-bar-totals", "data-totals": "" });
  const toFinish = h("button", { type: "button", class: "quiz-bar-finish", title: t("desk.toFinishHint"), "data-quiz-unfinished": "" });
  toFinish.addEventListener("click", () => {
    const first = app.current ? begunUnfinished(app, app.current.quiz)[0] : undefined;
    if (first) selectQuestion(app, first.question.id);
  });
  const total = (hook: string, value: number, word: string): (HTMLElement | string)[] => [h("span", { [hook]: "" }, String(value)), ` ${word}`];
  return {
    element: h("div", { class: "quiz-bar-title" }, name, h("div", { class: "quiz-bar-line" }, line, toFinish)),
    update(quiz) {
      if (document.activeElement !== name) name.value = quiz.name;
      fitName(name);
      const size = totals(quiz);
      line.replaceChildren(
        ...total("data-total-rounds", size.rounds, t("count.roundsLabel", { count: size.rounds })), " · ",
        ...total("data-total-questions", size.questions, t("count.questionsLabel", { count: size.questions })), " · ",
        ...total("data-total-minutes", wholeMinutes(size.seconds), t("unit.minutesShort")));
      const count = begunUnfinished(app, quiz).length;
      toFinish.hidden = count === 0;
      toFinish.dataset["quizUnfinished"] = String(count);
      const words = t("desk.toFinish", { count });
      if (toFinish.textContent !== words) toFinish.textContent = words;
    },
  };
}

/** Play, for a quiz that can be played and for one that cannot yet. */
function playButton(app: App): { readonly element: HTMLButtonElement; update(isPlayable: boolean): void } {
  const { t } = app;
  const play = labelButton("play", t("quiz.play"), { class: "button quiz-bar-play", "data-focus": "play" });
  play.addEventListener("click", () => {
    const quiz = app.current?.quiz;
    if (!quiz) return;
    if (canPlay(quiz, app.env.registries)) {
      playQuiz(app);
      return;
    }
    app.context.shell.toast(t("quiz.playHint"));
    toPlayable(app, quiz)?.();
  });
  return {
    element: play,
    update(isPlayable) {
      play.classList.toggle("button--primary", isPlayable);
      play.toggleAttribute("data-play-quiz", isPlayable);
      play.toggleAttribute("data-play-hint", !isPlayable);
      if (isPlayable) play.removeAttribute("title"); else play.title = t("quiz.playHint");
    },
  };
}

/**
 * Puts the bar into the shell's header.
 * @param desk - what the workspace's parts share
 */
export function deskBar(desk: Desk): Bar {
  const { app, signal } = desk;
  const { t } = app;
  const { headerActions, headerTitle } = app.context.slots;
  const title = titleHalf(app);
  const show = labelButton("eye", t("quiz.preview"), { class: "button quiz-bar-quiet", "data-preview-quiz": "" });
  show.addEventListener("click", () => {
    const start = app.current ? previewStart(app, app.current.quiz) : undefined;
    if (start !== undefined) preview(app, start);
  });
  const more = iconButton("more", t("desk.more"), { "data-quiz-more": "", "aria-haspopup": "dialog" });
  more.addEventListener("click", () => { openQuizMenu(desk, more); });
  const play = playButton(app);
  const row = h("div", { class: "quiz-bar-actions" }, show, more, play.element);
  const actions = h("div", { class: "quiz-bar-box" }, row);
  headerTitle?.append(title.element);
  headerActions.append(actions);
  // The first letter of the first answer makes the quiz playable: said once that field is left, not over the typing.
  const celebrate = (): void => {
    const quiz = app.current?.quiz;
    const isSaid = actions.querySelector("[data-ready-note]") !== null; // several updates can come before it is drawn
    if (quiz && !isSaid && canPlay(quiz, app.env.registries) && !isTyping([document.body])) celebrateFirstPlayable(app, quiz.id, { row, play: play.element });
  };
  const update = (): void => {
    const quiz = app.current?.quiz;
    if (!quiz) return;
    title.update(quiz);
    show.disabled = totals(quiz).questions === 0;
    play.update(canPlay(quiz, app.env.registries));
    celebrate();
  };
  update();
  // Nothing else is brought up to date here: the press that left the field is on its way to a button of this very bar.
  document.addEventListener("change", celebrate, { signal });
  return { update, remove: () => { title.element.remove(); actions.remove(); } };
}
