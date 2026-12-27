// A round whose own screen states the task ("Make the quizmaster laugh"): it has no questions to make.
// In their place the round shows what the teams will see — the kind's own explanation, in the quiz's
// language while it is played — and one optional field for a text of the host's own under it. The round
// keeps one question as the carrier of that text and of the timer; it is never shown as a question.
import { PROMPT_MAX, type Round, editQuestion } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { textField } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import type { RoundKindUi } from "../round-kinds-ui.ts";
import { mediaPicker } from "../kinds-ui/media-picker.ts";
import { renderSlide } from "../render/slide.ts";
import { questionFiles } from "./editor-files.ts";
import { roundPlace, thumbProps } from "./slide-props.ts";

/** The round's one screen as a small slide. */
function screenOf(app: App, round: Round): HTMLElement | null {
  const [question] = round.questions;
  return question ? renderSlide({ question, round, number: 1, reveal: false, ...thumbProps(app), ...roundPlace(app, round) }) : null;
}

/** The parts of a round that states its own task, each once: the phone's steps put them in one panel, the workspace in its columns. */
export interface TaskParts {
  /** The task's screen as the teams see it. */
  readonly screen: HTMLElement;
  /** The optional text of the host's own. */
  readonly extra: HTMLElement | null;
  /** Music for the long wait: it goes round until the round's time is up. */
  readonly music: HTMLElement | null;
}

/**
 * Builds the parts of a round that states its own task.
 * @param app - the mounted creator
 * @param round - the round as it is now
 * @param own - the kind's texts
 * @param onEdit - called after the text changed
 */
export function taskParts(app: App, round: Round, own: NonNullable<RoundKindUi["ownScreen"]>, onEdit: () => void = () => undefined): TaskParts {
  const { t } = app;
  const [question] = round.questions;
  const screen = h("div", { class: "quiz-thumb quiz-task-thumb", "aria-hidden": "true", "data-round-task-screen": "" }, screenOf(app, round) ?? "");
  if (question === undefined) return { screen, extra: null, music: null };
  const redraw = (): void => {
    const now = app.current?.quiz.rounds.find((candidate) => candidate.id === round.id);
    const slide = now ? screenOf(app, now) : null;
    if (slide) screen.replaceChildren(slide);
  };
  const extra = textField({
    label: t(own.extra), value: question.prompt, max: PROMPT_MAX, rows: 3, placeholder: t(own.placeholder), hint: t(own.extraHint), props: { "data-round-task-text": "" },
    onInput: (value) => {
      const quiz = app.current?.quiz;
      if (!quiz || !app.change(editQuestion(quiz, question.id, { prompt: value }))) return;
      redraw();
      onEdit();
    },
  });
  return { screen, extra, music: mediaPicker({ question, t, lang: app.lang, files: questionFiles(app, question.id, "music"), signal: app.signal }, "music") };
}

/**
 * What stands in the place of a round's questions when the round states its own task.
 * @param app - the mounted creator
 * @param round - the round as it is now
 * @param own - the kind's texts for this panel
 */
export function taskPanel(app: App, round: Round, own: NonNullable<RoundKindUi["ownScreen"]>): HTMLElement {
  const { screen, extra, music } = taskParts(app, round, own);
  return h("div", { class: "quiz-panel quiz-task", "data-round-task": round.kind },
    h("h3", { class: "quiz-section" }, app.t(own.title)),
    h("p", { class: "quiz-task-note" }, app.t(own.note)),
    screen,
    ...[extra, music].filter((part) => part !== null));
}
