// What a question is: the pickers of its kind and of how it is answered, looked up in the registries, and the line that
// says what the round's next new question starts as. Part of both arrangements of the editor (question-parts.ts).
import { editQuestion, freeAnswerTypes, setAnswerType, setQuestionKind, setRoundDefaults, shapeOf } from "@simeonts/quizzard-quiz-core";
import { isDesk } from "../app/room.ts";
import type { App } from "../app/state.ts";
import { chipPicker } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { icon } from "../dom/icons.ts";
import type { TextKey } from "../i18n/translate.ts";
import { roundKindName } from "../round-kinds-ui.ts";
import { type Choice, answerChoices, kindChoices } from "../ui-registry.ts";
import { offerKindUndo } from "./editor-files.ts";
import { type CardPlace, placeOf } from "./question-moves.ts";

/** The one-word names of the answer types, for the workspace's one-line track of choices. */
const SHORT: Readonly<Record<string, TextKey>> = { open: "desk.short.open", choice: "desk.short.choice", trueFalse: "desk.short.trueFalse", number: "desk.short.number" };

/**
 * The answer types a person chooses from, named for the room there is: in a word on the workspace's track, in full in the
 * phone's steps.
 * @param app - the mounted creator
 */
export function answerOptions(app: App): readonly Choice[] {
  const choices = answerChoices(freeAnswerTypes(app.env.registries), app.ui, app.t);
  return isDesk() ? choices.map((choice) => { const short = SHORT[choice.id]; return short === undefined ? choice : { ...choice, label: app.t(short) }; }) : choices;
}

/** "Picture · Number": a kind and an answer type in the words of the pickers. */
function startWords(app: App, kindId: string, typeId: string): { kind: string; answer: string } {
  const kind = app.ui.kinds.get(kindId);
  const answer = app.ui.answers.get(typeId);
  return { kind: kind ? app.t(kind.label) : kindId, answer: answer ? app.t(answer.label) : typeId };
}

/**
 * What a new question of the round starts as, said where it matters (audit 2026-12-11, A-08, B-08): under the picker
 * just changed, "New questions in this round now start as Picture · Number"; on a new question that started as
 * anything but text with an open answer, a line under the kind that says so — no question takes a kind silently.
 */
function startNote(app: App, question: CardPlace["question"], round: CardPlace["round"], pickers: { readonly kind: HTMLElement; readonly answer: HTMLElement }): void {
  const { view, t } = app;
  if (view.stickyFor === question.id) {
    const words = startWords(app, round.defaults.questionKind, round.defaults.answerType);
    pickers[view.stickyPart].append(h("p", { class: "quiz-hint", "data-sticky-note": "" }, t("editor.sticky", words)));
  } else if (view.startedLike === question.id) {
    pickers.kind.append(h("p", { class: "quiz-hint quiz-start-note", "data-started-like": "" }, icon("hint", 18), h("span", {}, t("editor.startsLike", startWords(app, question.kind, question.answer.type)))));
  }
}

/**
 * Kind and answer-type pickers; a change of either redraws the editor, because its parts change — and
 * becomes what the round's next new question starts as (UX review T2), which a line under the picker says.
 * @param app - the mounted creator
 * @param place - the question and its round
 * @returns the two pickers; in a special round, which answers one way, a line in the answer type's place
 */
export function questionPickers(app: App, { question, round }: CardPlace): { kind: HTMLElement; answer: HTMLElement } {
  const { t, env, ui, view } = app;
  const id = question.id;
  const kind = chipPicker({
    legend: t("editor.kind"), name: "quiz-kind", value: question.kind, soon: t("soon"), hint: t("kind.soonHint"),
    options: kindChoices(env.registries.kinds.list().map((entry) => entry.id), ui, t),
    onPick: (kindId) => {
      const now = placeOf(app, id);
      if (!now || !app.change(setRoundDefaults(setQuestionKind(now.quiz, id, kindId, env), round.id, { questionKind: kindId }))) return;
      view.stickyFor = id;
      view.stickyPart = "kind";
      app.draw('input[name="quiz-kind"]:checked');
      // A kind that takes another file (or none) lets the question's file go, and the file it waited for: said, with Undo.
      offerKindUndo(app, now.question);
    },
  });
  const answer = chipPicker({
    legend: t("editor.answerType"), name: "quiz-answer-type", value: question.answer.type, soon: t("soon"),
    options: answerOptions(app),
    onPick: (typeId) => {
      const now = placeOf(app, id);
      if (!now) return;
      // What was typed under the other type is kept for this visit: switching back loses nothing.
      view.drafts.set(now.question.answer.type, now.question.answer);
      const switched = setRoundDefaults(setAnswerType(now.quiz, id, typeId, env), round.id, { answerType: typeId });
      const draft = view.drafts.get(typeId);
      view.stickyFor = id;
      view.stickyPart = "answer";
      if (app.change(draft ? editQuestion(switched, id, { answer: draft }) : switched)) app.draw('input[name="quiz-answer-type"]:checked');
    },
  });
  startNote(app, question, round, { kind, answer });
  // A special round answers all its questions one way: said in a line, no picker (SPEC §10).
  const fixed = shapeOf(round, env.registries);
  if (fixed) {
    const type = ui.answers.get(fixed.answerType);
    return { kind, answer: h("p", { class: "quiz-hint quiz-fixed-line", "data-answer-fixed": "" }, t("roundKind.answerFixed", { type: type ? t(type.label) : fixed.answerType, round: roundKindName(app, round.kind) })) };
  }
  return { kind, answer };
}
