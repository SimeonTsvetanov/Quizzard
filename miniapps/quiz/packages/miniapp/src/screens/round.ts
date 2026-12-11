// The open round (SPEC §4 screen 3): its name, what can be done with it, the settings strip and its
// questions — as slide cards or, for a long round, as a compact list (the choice is remembered on
// this device). On a phone it is a screen of its own; on a wide screen it is the right pane next to
// the rounds list.
import { MAX_QUESTIONS_PER_ROUND, ROUND_NAME_MAX, type Quiz, type Round, addQuestion, canAddQuestion, canRemoveQuestion, canReorder, isApart, playedRounds, renameRound, shapeOf, unfinishedCount, unfinishedQuestions } from "@simeonts/quizzard-quiz-core";
import { kindBadge, roundKindUis } from "../round-kinds-ui.ts";
import type { App } from "../app/state.ts";
import { iconButton, labelButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { icon } from "../dom/icons.ts";
import { aiButton } from "./ai-door.ts";
import { nameField } from "../dom/name-field.ts";
import { type ListMode, readListMode, writeListMode } from "../storage/view-prefs.ts";
import { openMore } from "./card-actions.ts";
import { addButton, backLink, emptyState, isWide, roundSummary, syncCounts, up } from "./common.ts";
import { questionCard, questionRow } from "./question-card.ts";
import { findField } from "./question-find.ts";
import { QUESTION_ATTRIBUTE, edit, moveTo } from "./question-moves.ts";
import { makeSortable } from "./reorder.ts";
import { copyRound, liveRound, moveRoundTo, playFromRound, previewRound, removeRound } from "./round-moves.ts";
import { fallbackRoundName, shownRoundName } from "./round-name.ts";
import { roundSettings } from "./round-settings.ts";
import { taskPanel } from "./round-task.ts";
import { tiebreakMore } from "./tiebreak-card.ts";

/** Adds a question with the round's defaults and opens it in the editor (its kind chips come first there). */
export function newQuestion(app: App, roundId: string, mode: "push" | "replace" = "push"): void {
  const quiz = app.current?.quiz;
  if (!quiz) return;
  const next = addQuestion(quiz, roundId, {}, app.env);
  const round = next.rounds.find((one) => one.id === roundId);
  const added = round?.questions.at(-1);
  if (!app.change(next) || !round || !added) return;
  // Started like the round's last change rather than as text with an open answer: the editor says so (B-08). A round
  // whose kind gives its questions their answer type (the tiebreak's number) has nothing to say.
  const isPlain = added.kind === app.env.registries.kinds.list()[0]?.id && added.answer.type === "open";
  const isRoundsOwn = app.env.registries.rounds.get(round.kind)?.newAnswerType !== undefined;
  app.view.startedLike = isPlain || isRoundsOwn ? null : added.id;
  edit(app, added.id, mode, '[data-focus="prompt"]');
}

/** How this device shows a round's questions: the person's choice, else the cards on a wide screen and the list on a phone (B-06). */
function listMode(app: App): ListMode {
  return readListMode(app.context.storage.prefs, isWide() ? "cards" : "list");
}

/** The questions of the round as cards or rows, sortable by their handles — or the round's empty state. */
function questionList(app: App, quiz: Quiz, round: Round, mode: ListMode): HTMLElement {
  const { t } = app;
  if (round.questions.length === 0) return emptyState({ icon: null, title: t("round.emptyTitle"), text: t("round.emptyText") });
  const draw = mode === "list" ? questionRow : questionCard;
  const list = h("ol", { class: mode === "list" ? "quiz-qrows" : "quiz-questions", "data-question-list": mode }, ...round.questions.map((question, index) => draw(app, { quiz, round, question, index })));
  // A filtered list is not reordered (question-find.ts): a drag over hidden questions lands where nobody sees.
  if (canReorder(round, app.env.registries)) makeSortable({ list, attribute: QUESTION_ATTRIBUTE, onMove: (id, to) => { if (!list.hasAttribute("data-filtered")) moveTo(app, id, to); } });
  const find = findField(app, round, list);
  return find ? h("div", { class: "quiz-questions-found" }, find, list) : list;
}

/** "Questions are hidden — tap the eye to show": on show only while they are blurred (round.css), A-01, B-07. */
function hiddenNote(app: App): HTMLElement {
  return h("p", { class: "quiz-hint quiz-hidden-note", "data-hidden-note": "" }, icon("eye", 18), h("span", {}, app.t("round.hiddenNote")));
}

/**
 * "Add question", or a note that says why there is no button: a special round's fixed set, or the limit.
 * The tiebreak's one question left says why it cannot be deleted.
 */
function addControl(app: App, round: Round): HTMLElement[] {
  const { t } = app;
  const fixed = shapeOf(round, app.env.registries) ? roundKindUis.get(round.kind)?.fixed : undefined;
  if (fixed !== undefined) return [h("p", { class: "quiz-hint quiz-limit", "data-round-fixed": "" }, t(fixed))];
  const keepsOne = isApart(round, app.env.registries.rounds) && !canRemoveQuestion(round, app.env.registries) ? [h("p", { class: "quiz-hint quiz-limit", "data-tiebreak-keep-one": "" }, t("tiebreak.keepOne"))] : [];
  if (!canAddQuestion(round)) return [...keepsOne, h("p", { class: "quiz-hint quiz-limit" }, t("question.limit", { max: MAX_QUESTIONS_PER_ROUND }))];
  const add = addButton(t("question.add"), "data-add-question");
  add.addEventListener("click", () => { newQuestion(app, round.id); });
  return [...keepsOne, h("div", { class: "quiz-fab" }, add)];
}

/**
 * "Write questions with AI" under the questions of a standard round that has room, "Write tiebreak questions with
 * AI" under the tiebreak's (DECISIONS 2026-12-02); a special round's questions are fixed.
 */
function aiQuestions(app: App, round: Round): HTMLElement[] {
  if (shapeOf(round, app.env.registries) || !canAddQuestion(round)) return [];
  const button = isApart(round, app.env.registries.rounds) ? aiButton(app, "tiebreak") : aiButton(app, "questions", round.id);
  return [h("div", { class: "quiz-ai-tools", "data-count": "1" }, button)];
}

/** "Cards / List": how the questions are shown; two buttons that say which one is on. */
function viewToggle(app: App, mode: ListMode): HTMLElement {
  const { t } = app;
  const button = (value: ListMode, mark: "cards" | "list"): HTMLButtonElement => {
    const one = labelButton(mark, t(`round.view.${value}`), { class: "quiz-segment", "aria-pressed": String(mode === value), "data-view-mode": value });
    one.addEventListener("click", () => {
      if (listMode(app) === value) return;
      writeListMode(app.context.storage.prefs, value);
      app.draw(`[data-view-mode="${value}"]`);
    });
    return one;
  };
  return h("div", { class: "quiz-segments", role: "group", "aria-label": t("round.view.label") }, button("cards", "cards"), button("list", "list"));
}

/**
 * The round's own buttons in its header: duplicate, delete and "More" (preview, play from here, to the top or bottom).
 * The tiebreak: Remove and More (preview) only.
 */
function headActions(app: App, quiz: Quiz, round: Round): HTMLElement {
  const { t } = app;
  const isTiebreak = isApart(round, app.env.registries.rounds);
  const name = shownRoundName(app, quiz, round);
  const copy = iconButton("copy", t("round.duplicateNamed", { name }), { "data-round-action": "duplicate" });
  copy.addEventListener("click", () => { copyRound(app, round.id); });
  const trash = iconButton("trash", isTiebreak ? t("tiebreak.remove") : t("round.deleteNamed", { name }), { class: "quiz-danger", "data-round-action": "delete" });
  trash.addEventListener("click", () => { void removeRound(app, round.id); });
  const more = iconButton("more", isTiebreak ? t("tiebreak.more") : t("round.more", { name }), { "data-round-action": "more", "aria-haspopup": "dialog" });
  more.addEventListener("click", () => {
    if (isTiebreak) {
      tiebreakMore(app, round.id);
      return;
    }
    openMore(app, ({ openRoundMenu }) => {
      const now = liveRound(app, round.id);
      if (!now) return;
      const hasQuestions = now.round.questions.length > 0;
      openRoundMenu(app, { ...now, move: (to) => { moveRoundTo(app, round.id, to, "[data-drag]"); }, preview: hasQuestions ? () => { previewRound(app, now.round); } : null, playFrom: hasQuestions ? () => { playFromRound(app, round.id); } : null });
    });
  });
  // The questions are blurred until the host asks to see them: the players may be watching this screen (Moni 2026-11-26).
  const peek = iconButton("eye", t("round.showQuestions"), { "data-round-action": "peek", "aria-pressed": String(app.view.showsQuestions) });
  peek.addEventListener("click", () => {
    app.view.showsQuestions = !app.view.showsQuestions;
    peek.setAttribute("aria-pressed", String(app.view.showsQuestions));
    peek.closest("[data-round]")?.toggleAttribute("data-questions-hidden", !app.view.showsQuestions);
  });
  return h("div", { class: "quiz-round-tools" }, peek, ...(isTiebreak ? [] : [copy]), trash, more);
}

/** "2 not finished": a way to the first unfinished question of the round; nothing when all are finished. */
function unfinishedLink(app: App, round: Round): HTMLElement | null {
  const count = unfinishedCount(round, app.env.registries);
  if (count === 0) return null;
  const link = h("button", { type: "button", class: "quiz-badge", "data-unfinished-count": String(count) }, app.t("round.unfinished", { count }));
  link.addEventListener("click", () => {
    const quiz = app.current?.quiz;
    const first = quiz ? unfinishedQuestions(quiz, app.env.registries).find((one) => one.round.id === round.id) : undefined;
    if (first) edit(app, first.question.id);
  });
  return link;
}

/**
 * Draws the pane of one round.
 * @param app - the mounted creator
 * @param quiz - the open quiz
 * @param round - the round to show
 */
export function roundPane(app: App, quiz: Quiz, round: Round): HTMLElement {
  const { t } = app;
  // Numbered among the played rounds; the tiebreak has its mark and its own title instead (TIEBREAK-PLAN §2).
  const isTiebreak = isApart(round, app.env.registries.rounds);
  const number = playedRounds(quiz, app.env.registries.rounds).indexOf(round) + 1;
  const mode = listMode(app);
  // An empty name shows the round's number in its place, as an empty quiz name does (A-09): in the field, as its placeholder.
  const fallback = fallbackRoundName(app, quiz, round);
  const name = nameField({
    value: round.name, max: ROUND_NAME_MAX, label: isTiebreak ? t("tiebreak.nameLabel") : t("round.nameLabel", { n: number }), placeholder: fallback, props: { "data-focus": "round-name", "data-round-name": "" },
    onInput: (value) => {
      const now = app.current?.quiz;
      if (now && app.change(renameRound(now, round.id, value))) app.host.querySelector(`[data-round-card="${round.id}"] [data-round-card-name]`)?.replaceChildren(value.trim() === "" ? fallback : value);
    },
  });
  const summary = h("p", { class: "quiz-sub", "data-round-summary": "" }, roundSummary(app, round));
  // A round that states its own task has no questions to show: its one screen and a field for more text instead.
  const own = shapeOf(round, app.env.registries) ? roundKindUis.get(round.kind)?.ownScreen : undefined;
  const body = (now: Round, inQuiz: Quiz): HTMLElement => (own ? taskPanel(app, now, own) : questionList(app, inQuiz, now, mode));
  const list = h("div", { class: "quiz-questions-box" }, body(round, quiz));
  // After a change of the round's time or points: the cards and the summary follow, nothing else is rebuilt.
  const refresh = (): void => {
    const now = liveRound(app, round.id);
    if (!now) return;
    summary.textContent = roundSummary(app, now.round);
    list.replaceChildren(body(now.round, now.quiz));
    syncCounts(app);
  };
  const badge = unfinishedLink(app, round);
  const head = h("div", { class: "quiz-round-head" },
    h("span", { class: "quiz-round-number", "aria-hidden": "true", ...(shapeOf(round, app.env.registries) || isTiebreak ? { "data-round-kind": round.kind } : {}) }, isTiebreak ? icon("tiebreak", 22) : String(number)),
    h("div", { class: "quiz-round-names" }, h("h2", { class: "visually-hidden", id: "quiz-round-title", tabindex: "-1", "data-screen-title": "" }, isTiebreak ? t("tiebreak.section") : t("round.title", { n: number, name: shownRoundName(app, quiz, round) })), name, h("div", { class: "quiz-round-line" }, ...[kindBadge(app, round)].filter((part) => part !== null), summary, ...(badge ? [badge] : []), headActions(app, quiz, round))));
  const bar = h("div", { class: "quiz-round-bar" }, h("h3", { class: "quiz-section" }, t("round.questions")), ...(round.questions.length > 0 ? [viewToggle(app, mode)] : []));
  return h("section", { class: "quiz-pane quiz-pane--round", "aria-labelledby": "quiz-round-title", "data-round": round.id, ...(app.view.showsQuestions ? {} : { "data-questions-hidden": "" }) },
    backLink(quiz.name === "" ? t("quiz.unnamed") : quiz.name, () => { up(app); }, "quiz-narrow-only"),
    head,
    roundSettings(app, round, refresh),
    // "Write questions with AI" before "Add question": on a phone that bar is sticky and must be the last thing, so it rests under the list at the page's end.
    ...(own ? [list] : [bar, ...(round.questions.length > 0 ? [hiddenNote(app)] : []), list, ...aiQuestions(app, round), ...addControl(app, round)]));
}
