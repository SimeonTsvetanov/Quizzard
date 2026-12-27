// What a question has besides its text and its answers, as rows under its slide: time, points and their note, explanation,
// music, the file shown with the answer, the host's note. The fields are the editor's own (question-parts.ts,
// editor-timing.ts); here they only get their line and the value that line says while it is closed.
import { type MediaEntry, type Question, answerMediaOf, musicOf } from "@simeonts/quizzard-quiz-core";
import type { App } from "../../app/state.ts";
import { h } from "../../dom/h.ts";
import { questionTiming } from "../editor-timing.ts";
import { type CardPlace, placeOf } from "../question-moves.ts";
import type { QuestionParts } from "../question-parts.ts";
import type { Desk } from "./desk.ts";
import { type FoldRow, foldRow, lineRow, rowList } from "./rows.ts";

/** The card of the rows, and how the values follow an edit. */
export interface QuestionRows {
  readonly element: HTMLElement;
  readonly update: () => void;
}

/** Inputs of {@link questionRows}. */
export interface QuestionRowsOptions {
  readonly questionId: string;
  readonly parts: QuestionParts;
  /** Called after the time or the points changed. */
  readonly onEdit: () => void;
}

/** The time and the points: two lines with their steppers, and the note to the points as a row that opens. */
function timingRows(app: App, { questionId, onEdit }: QuestionRowsOptions, place: () => CardPlace | undefined): { readonly lines: HTMLElement[]; readonly note: FoldRow | null } {
  const { t } = app;
  const timing = questionTiming(app, questionId, onEdit);
  if (!timing) return { lines: [], note: null };
  const { time, points } = timing;
  const line = lineRow({ mark: "time", label: t("timing.time") }, [time.origin, time.element], time.note);
  const face = { mark: "points", label: t("timing.points") } as const;
  if ("why" in points) return { lines: [line, lineRow(face, [h("span", { class: "quiz-row-value", "data-fixed": "" }, points.value ?? "")], h("p", { class: "quiz-hint" }, points.why))], note: null };
  const note = foldRow({ id: "points-note", mark: "note", label: t("points.note"), none: t("desk.none"), value: () => place()?.question.points?.note ?? place()?.round.defaults.points.note ?? "", body: [h("div", { class: "quiz-field" }, points.fields.noteInput), h("p", { class: "quiz-hint" }, t("points.hint"))] });
  return { lines: [line, lineRow(face, [points.origin, points.fields.stepper()], points.note)], note };
}

/** The name of a file as its closed row says it. */
function fileName(entry: MediaEntry | undefined, isWaiting: boolean, app: App): string {
  return entry?.name ?? (isWaiting ? app.t("desk.waiting") : "");
}

/** What {@link musicRow} needs: the part of the form with the music, and the question as it is now. */
export interface MusicRowOptions {
  readonly part: HTMLElement;
  readonly question: () => Question | undefined;
}

/**
 * The row of a question's own music. In the phone's steps the part is a fold; here the row is, so the fold stays open and one
 * press is enough.
 * @param app - the texts and the quiz's files
 * @param options - the part and the question
 */
export function musicRow(app: App, { part, question }: MusicRowOptions): FoldRow {
  const { t } = app;
  if (part instanceof HTMLDetailsElement) part.open = true;
  const value = (): string => {
    const now = question();
    return fileName(now && musicOf(now, app.current?.media ?? []), false, app);
  };
  return foldRow({ id: "music", mark: "audio", label: t("desk.song"), none: t("desk.none"), value, body: [part] });
}

/**
 * Draws the rows of a question.
 * @param desk - what the workspace's parts share
 * @param options - the question, its parts and who follows an edit
 */
export function questionRows(desk: Desk, options: QuestionRowsOptions): QuestionRows {
  const { app } = desk;
  const { t } = app;
  const { questionId, parts } = options;
  const place = (): CardPlace | undefined => placeOf(app, questionId);
  const media = (): readonly MediaEntry[] => app.current?.media ?? [];
  const none = t("desk.none");
  const { lines, note: pointsNote } = timingRows(app, options, place);
  const texts = (name: "explanation" | "note"): string => (place()?.question[name] ?? "").split("\n")[0] ?? "";
  const folds = [
    pointsNote,
    parts.explanation && foldRow({ id: "explanation", mark: "hint", label: t("desk.explanation"), none, value: () => texts("explanation"), body: [parts.explanation] }),
    parts.music && musicRow(app, { part: parts.music, question: () => place()?.question }),
    parts.answerFile && foldRow({ id: "answer-file", mark: "picture", label: t("desk.withAnswer"), none, value: () => { const now = place(); return fileName(now && answerMediaOf(now.question, media()), parts.answerWanted !== null, app); }, body: [...(parts.answerWanted ? [parts.answerWanted] : []), parts.answerFile] }),
    foldRow({ id: "note", mark: "pencil", label: t("desk.note"), none, value: () => texts("note"), body: [parts.note] }),
  ].filter((row) => row !== null);
  return { element: rowList(desk, lines, folds, parts.answerWanted ? "answer-file" : null), update: () => { for (const row of folds) row.update(); } };
}
