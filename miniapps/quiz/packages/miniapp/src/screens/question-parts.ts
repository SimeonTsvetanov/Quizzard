// The parts of a question's form, each once: its kind, its text, its file, how it is answered, its answers, and what goes
// with it (music, explanation, the answer's file, the host's note). The phone's steps put them one under the other
// (editor.ts), the workspace in a form and a column of rows (workspace/question-pane.ts); neither draws a field of its own.
// Every part saves as it is typed; typing never rebuilds one.
import { EXPLANATION_MAX, HOST_NOTE_MAX, PROMPT_MAX, type Answer, type Quiz, canHaveMusic, editQuestion } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { textField } from "../dom/controls.ts";
import { mediaPicker } from "../kinds-ui/media-picker.ts";
import { questionFiles } from "./editor-files.ts";
import type { CardPlace } from "./question-moves.ts";
import { questionPickers } from "./question-pickers.ts";
import { wantedNote } from "./wanted-lines.ts";

/** A question's parts, in the order they are thought of; `null` = this question has no such part. */
export interface QuestionParts {
  readonly kind: HTMLElement;
  readonly prompt: HTMLElement;
  /** What the question's own file is to be, while it waits for one. */
  readonly wanted: HTMLElement | null;
  /** The kind's own fields: its picture or clip. */
  readonly file: HTMLElement | null;
  readonly answerType: HTMLElement;
  readonly answer: HTMLElement | null;
  /** The song while the time runs. */
  readonly music: HTMLElement | null;
  readonly explanation: HTMLElement | null;
  readonly answerWanted: HTMLElement | null;
  /** The picture or clip shown with the answer. */
  readonly answerFile: HTMLElement | null;
  /** The host's own note: shown on the host panel, never on the stage. */
  readonly note: HTMLElement;
}

/** Inputs of {@link questionParts}. */
export interface QuestionPartsOptions {
  /** Ends what a part starts outside its own element (a paste listener). */
  readonly signal: AbortSignal;
  /** Called after every edit made in a part: the live slide and the notes follow. */
  readonly onEdit: () => void;
}

/** Changes the open quiz and tells who drew the parts; nothing when the edit changed nothing. */
type Edit = (change: (quiz: Quiz) => Quiz) => void;

/** The three texts: the question, its explanation and the host's note. */
function texts(app: App, { question }: CardPlace, edit: Edit, hasAnswer: boolean): Pick<QuestionParts, "prompt" | "explanation" | "note"> {
  const { t } = app;
  const { id } = question;
  return {
    prompt: textField({ label: t("editor.prompt"), value: question.prompt, max: PROMPT_MAX, rows: 3, placeholder: t("editor.promptPlaceholder"), props: { "data-prompt": "", "data-focus": "prompt" }, onInput: (value) => { edit((quiz) => editQuestion(quiz, id, { prompt: value })); } }),
    explanation: hasAnswer ? textField({ label: t("editor.explanation"), value: question.explanation ?? "", max: EXPLANATION_MAX, rows: 2, placeholder: t("editor.explanationPlaceholder"), props: { "data-explanation": "" }, onInput: (value) => { edit((quiz) => editQuestion(quiz, id, { explanation: value })); } }) : null,
    // A task has no answers to accept, so its example speaks of judging (audit A-10).
    note: textField({ label: t("editor.note"), value: question.note ?? "", max: HOST_NOTE_MAX, rows: 2, placeholder: t(hasAnswer ? "editor.notePlaceholder" : "editor.notePlaceholderTask"), hint: t("editor.noteHint"), props: { "data-host-note": "" }, onInput: (value) => { edit((quiz) => editQuestion(quiz, id, { note: value })); } }),
  };
}

/** The answer's own fields, from its type. */
function answerPart(app: App, place: CardPlace, edit: Edit): HTMLElement | null {
  const { t, env, ui } = app;
  const { question, round, index } = place;
  return ui.answers.get(question.answer.type)?.parts?.editor({
    answer: question.answer, t, lang: app.lang, ids: env.ids,
    change: (answer: Answer) => { edit((quiz) => editQuestion(quiz, question.id, { answer })); },
    offerUndo: (message, run) => { app.context.shell.toast(message, { action: { label: t("undo"), run } }); },
    place: { round, index },
  }) ?? null;
}

/**
 * Draws the parts of a question.
 * @param app - the mounted creator
 * @param place - the question, of a kind this version can edit
 * @param options - the end of the visit and who follows an edit
 */
export function questionParts(app: App, place: CardPlace, { signal, onEdit }: QuestionPartsOptions): QuestionParts {
  const { t, env, ui } = app;
  const { question } = place;
  const { id } = question;
  const edit: Edit = (change) => {
    const quiz = app.current?.quiz;
    if (quiz && app.change(change(quiz))) onEdit();
  };
  // A task (answer type `none`) reveals nothing, so it has no text or picture to show with an answer.
  const hasAnswer = env.registries.answers.get(question.answer.type)?.reveals !== false;
  const picker = questionPickers(app, place);
  const files = (slot: "answer" | "music"): HTMLElement | null => mediaPicker({ question, t, lang: app.lang, files: questionFiles(app, id, slot), signal }, slot);
  return {
    ...texts(app, place, edit, hasAnswer),
    kind: picker.kind,
    wanted: wantedNote(app, question, "question"),
    file: ui.kinds.get(question.kind)?.parts?.editor({ question, t, lang: app.lang, files: questionFiles(app, id), signal }) ?? null,
    answerType: picker.answer,
    answer: answerPart(app, place, edit),
    // Music while the time runs: for every question whose own file is not a clip (core music.ts).
    music: canHaveMusic(question, env.registries) ? files("music") : null,
    answerWanted: hasAnswer ? wantedNote(app, question, "answer") : null,
    answerFile: hasAnswer ? files("answer") : null,
  };
}
