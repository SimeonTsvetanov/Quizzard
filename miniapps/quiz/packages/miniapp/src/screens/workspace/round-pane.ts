// A round in the workspace (its settings are round-settings.ts, the same parts the phone's strip folds): in the middle its
// name, how it is played and what a new question starts as; at the right the slide that opens it and, in the same place as
// a question's, the rows of its time, points and rules.
// Its foot goes on to its questions; an empty round says so there, where the first question is added.
import { ROUND_NAME_MAX, type Round, canAddQuestion, isApart, playedRounds, renameRound, shapeOf } from "@simeonts/quizzard-quiz-core";
import type { App } from "../../app/state.ts";
import { iconButton, textField } from "../../dom/controls.ts";
import { h } from "../../dom/h.ts";
import { roundKindUis } from "../../round-kinds-ui.ts";
import { roundSummary } from "../common.ts";
import { liveRound } from "../round-moves.ts";
import { fallbackRoundName } from "../round-name.ts";
import { type RoundParts, roundParts } from "../round-settings.ts";
import { taskParts } from "../round-task.ts";
import { roundMore } from "../row-menu.ts";
import type { Desk } from "./desk.ts";
import { type Pane, createRefresh } from "./pane.ts";
import { musicRow } from "./question-rows.ts";
import { roundFoot } from "./round-foot.ts";
import { type RoundSlide, openingSlide, questionSlide, taskSlide } from "./round-slides.ts";
import { type FoldRow, foldRow, lineRow, rowList } from "./rows.ts";

/** "Round 2", "Tiebreak questions"; its questions and minutes beside it, and its "⋯". */
function roundHead(app: App, round: Round): HTMLElement {
  const { t } = app;
  const quiz = app.current?.quiz;
  const { rounds } = app.env.registries;
  const isTiebreak = isApart(round, rounds);
  const n = quiz ? playedRounds(quiz, rounds).indexOf(round) + 1 : 1;
  const title = h("h2", { class: "quiz-desk-title", id: "quiz-round-title", tabindex: "-1", "data-screen-title": "" }, isTiebreak ? t("tiebreak.section") : t("round.number", { n }));
  const more = iconButton("more", isTiebreak ? t("tiebreak.more") : t("round.more", { name: round.name }), { "data-form-more": "", "aria-haspopup": "dialog" });
  more.addEventListener("click", () => { roundMore(app, round.id, more); });
  return h("div", { class: "quiz-desk-form-head" }, title, h("span", { class: "quiz-desk-summary", "data-round-summary": "" }, roundSummary(app, round)), more);
}

/** The round's name, with "Round 2" in its place while it has none. */
function nameOf(app: App, round: Round, onEdit: () => void): HTMLElement {
  const { t } = app;
  const quiz = app.current?.quiz;
  return textField({
    label: t(isApart(round, app.env.registries.rounds) ? "tiebreak.nameLabel" : "desk.roundName"), value: round.name, max: ROUND_NAME_MAX, props: { "data-round-name": "", "data-focus": "round-name" },
    ...(quiz ? { placeholder: fallbackRoundName(app, quiz, round) } : {}),
    onInput: (value) => {
      const now = app.current?.quiz;
      if (now && app.change(renameRound(now, round.id, value))) onEdit();
    },
  });
}

/** The time, the points with their note or a special round's values, the rules and a task's own music, a line each. */
function valueRows(desk: Desk, { time, points, rules, music }: RoundParts & { readonly music: HTMLElement | null }, live: () => Round | undefined): { readonly element: HTMLElement; update(): void } {
  const { t } = desk.app;
  const lines = [lineRow({ mark: "time", label: time.label }, [time.element], time.note)];
  const folds: FoldRow[] = [];
  const none = t("desk.none");
  if ("values" in points) {
    lines.push(...points.values.map(({ label, control, note }, index) => lineRow({ label, ...(index === 0 ? { mark: "points" as const } : {}) }, [control], note)));
  } else {
    lines.push(lineRow({ mark: "points", label: points.label }, [points.fields.stepper()], points.fields.note));
    folds.push(foldRow({ id: "points-note", mark: "note", label: t("points.note"), none, value: () => live()?.defaults.points.note ?? "", body: [points.fields.noteInput, h("p", { class: "quiz-hint" }, t("points.hint"))] }));
  }
  if (rules) folds.push(foldRow({ id: "rules", mark: "file", label: t("desk.rules"), none, value: () => (live()?.rules ?? "").split("\n")[0] ?? "", body: [rules] }));
  if (music) folds.push(musicRow(desk.app, { part: music, question: () => live()?.questions[0] }));
  return { element: rowList(desk, lines, folds), update: () => { for (const row of folds) row.update(); } };
}

/** Why a round takes no more questions: a special round's fixed set, or the tiebreak that keeps its last one. */
function fixedNote(app: App, round: Round): HTMLElement[] {
  const { t, env } = app;
  const fixed = shapeOf(round, env.registries) ? roundKindUis.get(round.kind)?.fixed : undefined;
  if (fixed !== undefined) return [h("p", { class: "quiz-hint", "data-round-fixed": "" }, t(fixed))];
  const isLastKept = isApart(round, env.registries.rounds) && round.questions.length === 1;
  if (isLastKept) return [h("p", { class: "quiz-hint", "data-tiebreak-keep-one": "" }, t("tiebreak.keepOne"))];
  return canAddQuestion(round) ? [] : [h("p", { class: "quiz-hint" }, t("question.limit", { max: round.questions.length }))];
}

/**
 * Draws a round's pane.
 * @param desk - what the workspace's parts share
 * @param round - the selected round
 */
export function roundPane(desk: Desk, round: Round): Pane {
  const { app } = desk;
  const { id, kind } = round;
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, desk.signal]);
  const middle = h("form", { class: "quiz-desk-form", novalidate: "", "aria-labelledby": "quiz-round-title", "data-round": id });
  const side = h("div", { class: "quiz-desk-side", "data-scroller": "" });
  middle.addEventListener("submit", (event) => { event.preventDefault(); });
  let slides: readonly RoundSlide[] = [];
  const foot = roundFoot(desk, id);
  const opening = isApart(round, app.env.registries.rounds) ? questionSlide(app, id, { side, signal }) : openingSlide(app, id, signal);
  const own = roundKindUis.get(kind)?.ownScreen;
  let rows: ReturnType<typeof valueRows> | null = null;
  const edited = (): void => {
    rows?.update();
    const now = liveRound(app, id);
    if (now) middle.querySelector("[data-round-summary]")?.replaceChildren(roundSummary(app, now.round));
    for (const slide of slides) slide.refresh();
    refresh.seen();
    desk.follow();
  };
  const draw = (): void => {
    const now = liveRound(app, id);
    if (!now) return;
    const { round } = now;
    const parts = roundParts(app, round, edited);
    const task = own ? taskParts(app, round, own, edited) : null;
    rows = valueRows(desk, { ...parts, music: task?.music ?? null }, () => liveRound(app, id)?.round);
    const body = [nameOf(app, round, edited), task?.extra ?? null, ...parts.play, ...(shapeOf(round, app.env.registries) ? [] : parts.defaults), parts.applyAll, ...fixedNote(app, round)].filter((part) => part !== null);
    middle.replaceChildren(roundHead(app, round), h("div", { class: "quiz-desk-form-body", "data-scroller": "" }, ...body), foot.element);
    foot.update();
    // The rows stand where a question has them; a task's opening, the second slide, comes after them.
    const first = task ? taskSlide(app, task) : opening;
    slides = task ? [first, opening] : [first];
    side.replaceChildren(first.element, rows.element, ...(task ? [opening.element] : []));
    opening.refresh();
  };
  const refresh = createRefresh({
    boxes: [middle, side], signal, draw,
    snapshot: () => {
      const now = liveRound(app, id);
      return now ? [now.round, now.index, now.quiz.rounds.length, app.current?.media.length] : [];
    },
  });
  return { middle, side, update: refresh.update, follow: foot.update, go: foot.go, stop: () => { controller.abort(); } };
}
