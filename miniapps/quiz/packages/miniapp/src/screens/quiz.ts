// The quiz (SPEC §4 screen 2): a header card with its name, totals and actions, and its rounds as
// stacked cards — each with its number, name, counts, one dot per question in the kind's colour and
// the row of actions every card has. On a wide screen the open round sits next to the list
// (round.ts) and choosing another round changes no page.
import { MAX_ROUNDS, QUIZ_NAME_MAX, type Quiz, type Round, canAddRound, canPlay, missingTiebreak, playedRounds, renameQuiz, shapeOf, totals } from "@simeonts/quizzard-quiz-core";
import { MUST_READ_ATTRIBUTE } from "../app/must-read.ts";
import type { App } from "../app/state.ts";
import { h } from "../dom/h.ts";
import { adjustedNote } from "./adjusted-note.ts";
import { aiButton } from "./ai-door.ts";
import { nameField } from "../dom/name-field.ts";
import { wholeMinutes } from "../format.ts";
import { actionRow, openMore } from "./card-actions.ts";
import { addButton, backLink, emptyState, isWide, roundSummary, toLibrary } from "./common.ts";
import { stackOf } from "./library.ts";
import { quizActions } from "./quiz-actions.ts";
import { mediaMeter } from "./quiz-files.ts";
import { makeSortable } from "./reorder.ts";
import { roundPane } from "./round.ts";
import { roundMarks } from "./round-marks.ts";
import { shownRoundName } from "./round-name.ts";
import { ROUND_ATTRIBUTE, copyRound, enterRound, liveRound, moveRoundTo, playFromRound, previewRound, removeRound } from "./round-moves.ts";
import { tiebreakSection } from "./tiebreak-card.ts";
import { tipBubble } from "./tips.ts";
import { wantedLine } from "./wanted-lines.ts";

function stat(value: string, label: string, hook: string): HTMLElement {
  return h("div", { class: "quiz-stat" }, h("span", { class: "quiz-stat-value", [hook]: "" }, value), h("span", { class: "quiz-stat-label" }, label));
}

/**
 * "Skip to the questions": on a wide screen the rounds list and all its buttons come before the open round; this goes
 * past them to the round's first question (else its "Add question", else its title). Seen only while it has the focus,
 * right after the screen's title, where the focus starts (audit 2026-12-11, A-02: 55 Tab presses to question 1).
 */
function skipToRound(app: App): HTMLElement {
  const skip = h("button", { type: "button", class: "quiz-skip", "data-skip-round": "" }, app.t("round.skip"));
  skip.addEventListener("click", () => {
    const pane = app.host.querySelector<HTMLElement>(".quiz-pane--round");
    const target = pane?.querySelector<HTMLElement>('[data-focus^="question:"], [data-add-question]') ?? pane?.querySelector<HTMLElement>("[data-screen-title]");
    target?.focus();
  });
  return skip;
}

/** The header card: name (edited in place), totals, the line that asks for the files the quiz waits for, and the quiz's actions; `hasRound` = a round is open beside it. */
function quizHead(app: App, quiz: Quiz, hasRound: boolean): HTMLElement {
  const { t } = app;
  const size = totals(quiz);
  const name = nameField({
    value: quiz.name, max: QUIZ_NAME_MAX, label: t("quiz.nameLabel"), placeholder: t("quiz.namePlaceholder"), props: { "data-focus": "quiz-name", "data-quiz-name": "" },
    onInput: (value) => {
      const now = app.current?.quiz;
      if (now && app.change(renameQuiz(now, value))) app.context.shell.setTitle(value.trim() === "" ? null : value);
    },
  });
  const head = h("header", { class: "quiz-panel quiz-quiz-head" },
    backLink(t("library.title"), () => { toLibrary(app); }),
    h("h1", { class: "visually-hidden", id: "quiz-quiz-title", tabindex: "-1", "data-screen-title": "" }, quiz.name === "" ? t("quiz.unnamed") : quiz.name),
    ...(hasRound ? [skipToRound(app)] : []),
    name,
    h("div", { class: "quiz-stats" },
      stat(String(size.rounds), t("count.roundsLabel", { count: size.rounds }), "data-total-rounds"),
      stat(String(size.questions), t("count.questionsLabel", { count: size.questions }), "data-total-questions"),
      stat(String(wholeMinutes(size.seconds)), t("count.minutesLabel"), "data-total-minutes")));
  const meter = mediaMeter(app, quiz);
  if (meter) head.append(meter);
  // Over the actions, not under them: on a phone the end of this card is below the screen, and here the person must act.
  const wanted = wantedLine(app, quiz);
  if (wanted) head.append(wanted);
  head.append(quizActions(app, quiz));
  return head;
}

/** The card's actions: the same row as a question card's; `last` = the last played round's index (the tiebreak is not moved). */
function roundActions(app: App, quiz: Quiz, round: Round, index: number, last: number): HTMLElement {
  const { t } = app;
  const name = shownRoundName(app, quiz, round);
  return actionRow({
    labels: { group: t("round.actions", { name }), drag: t("round.drag", { name }), up: t("round.moveUp", { name }), down: t("round.moveDown", { name }), duplicate: t("round.duplicateNamed", { name }), remove: t("round.deleteNamed", { name }), more: t("round.more", { name }) },
    index,
    last,
    onMove: (to, focus) => { moveRoundTo(app, round.id, to, `[data-move="${focus}"]`); },
    onDuplicate: () => { copyRound(app, round.id); },
    onRemove: () => { void removeRound(app, round.id); },
    onMore: () => {
      openMore(app, ({ openRoundMenu }) => {
        const now = liveRound(app, round.id);
        if (!now) return;
        const hasQuestions = now.round.questions.length > 0;
        openRoundMenu(app, { ...now, move: (to) => { moveRoundTo(app, round.id, to); }, preview: hasQuestions ? () => { previewRound(app, now.round); } : null, playFrom: hasQuestions ? () => { playFromRound(app, round.id); } : null });
      });
    },
  });
}

function roundCard(app: App, quiz: Quiz, round: Round, index: number, last: number, openId: string | undefined): HTMLElement {
  const { t } = app;
  const n = index + 1;
  const meta = h("span", { class: "quiz-card-meta", "data-round-card-meta": "" }, roundSummary(app, round));
  const open = h("button", { type: "button", class: "quiz-round-open", "data-focus": `round:${round.id}`, ...(round.id === openId ? { "aria-current": "true" } : {}) },
    h("span", { class: "quiz-round-tile", "aria-hidden": "true", ...(shapeOf(round, app.env.registries) ? { "data-round-kind": round.kind } : {}) }, String(n)),
    h("span", { class: "quiz-round-body" },
      h("span", { class: "visually-hidden" }, `${t("round.number", { n })}: `),
      h("span", { class: "quiz-round-name", "data-round-card-name": "" }, shownRoundName(app, quiz, round)),
      meta,
      roundMarks(app, round)));
  open.addEventListener("click", () => { enterRound(app, round.id); });
  return h("li", { class: "quiz-round-card", [ROUND_ATTRIBUTE]: round.id, "data-stack": String(stackOf(round.questions.length)) }, open, roundActions(app, quiz, round, index, last));
}

/** "Add round", or at the limit a note that says why there is no button. */
function addRoundControl(app: App): HTMLElement {
  const { t } = app;
  const quiz = app.current?.quiz;
  if (quiz && !canAddRound(quiz)) return h("p", { class: "quiz-hint quiz-limit" }, t("round.limit", { max: MAX_ROUNDS }));
  const add = addButton(t("round.add"), "data-add-round");
  // The kind first (Standard, Golden pyramid, Safe): screens/round-chooser.ts, loaded with the first press.
  add.addEventListener("click", () => {
    void import("./round-chooser.ts").then(({ chooseRoundKind }) => { if (!app.signal.aborted) chooseRoundKind(app); }).catch(() => {
      if (!app.signal.aborted) app.context.shell.toast(t("menu.failed"), { tone: "error" });
    });
  });
  return add;
}

/**
 * "Add a round with AI" (while the quiz has room), "Write tiebreak questions with AI" (while it has fewer than 5
 * its shootout can play, a tiebreak or not) and "Check the answers with AI" (once it has questions), side by side.
 */
function aiTools(app: App, quiz: Quiz): HTMLElement {
  const buttons = [
    ...(canAddRound(quiz) ? [aiButton(app, "round")] : []),
    ...(missingTiebreak(quiz, app.env.registries) > 0 ? [aiButton(app, "tiebreak")] : []),
    ...(quiz.rounds.some((round) => round.questions.length > 0) ? [aiButton(app, "check")] : []),
  ];
  return h("div", { class: "quiz-ai-tools", "data-count": String(buttons.length) }, ...buttons);
}

/**
 * The guided start's hand-over (DECISIONS 2026-12-13): after its first question's "Done", once, between Play and the
 * rounds — the quiz can be played, and its round is where more questions go.
 */
function readyTip(app: App, quiz: Quiz, first: Round | undefined): HTMLElement | null {
  if (app.view.handOver !== quiz.id || !first || !canPlay(quiz, app.env.registries)) return null;
  // The two-pane layout already shows the round and its "Add question": the hint points there, not at opening it.
  const tip = isWide()
    ? tipBubble(app, "ready", { focusAfter: () => app.host.querySelector("[data-add-question]"), words: "tips.readyPane", values: { add: app.t("question.add") } })
    : tipBubble(app, "ready", { focusAfter: () => app.host.querySelector(`[data-focus="round:${first.id}"]`), values: { round: shownRoundName(app, quiz, first) } });
  tip?.setAttribute(MUST_READ_ATTRIBUTE, ""); // said once: a reload would drop it unread (app/must-read.ts)
  return tip;
}

/**
 * The left pane: the header card, the played rounds (numbered and sortable among themselves) and the
 * tiebreak's section under them. A quiz without a played round shows its empty state — and its
 * tiebreak, if it kept one, so that it can still be opened or removed.
 */
function roundsPane(app: App, quiz: Quiz, openId: string | undefined): HTMLElement {
  const { t } = app;
  const pane = h("section", { class: "quiz-pane quiz-pane--rounds", "aria-labelledby": "quiz-quiz-title" }, quizHead(app, quiz, openId !== undefined));
  const played = playedRounds(quiz, app.env.registries.rounds);
  const tiebreak = tiebreakSection(app, quiz, openId);
  if (played.length === 0) {
    pane.append(emptyState({ icon: "deck", title: t("quiz.emptyTitle"), text: t("quiz.emptyText"), action: h("div", { class: "quiz-empty-actions" }, addRoundControl(app), aiButton(app, "round")) }), ...(tiebreak ? [tiebreak] : []));
    return pane;
  }
  // The tiebreak is always last (core normalizeTiebreak): a played round's index in this list is its index in the quiz.
  const list = h("ol", { class: "quiz-rounds" }, ...played.map((round, index) => roundCard(app, quiz, round, index, played.length - 1, openId)));
  makeSortable({ list, attribute: ROUND_ATTRIBUTE, onMove: (id, to) => { moveRoundTo(app, id, to); } });
  const ready = readyTip(app, quiz, played[0]);
  pane.append(...(ready ? [ready] : []), h("h3", { class: "quiz-section" }, t("quiz.rounds")), list, addRoundControl(app), aiTools(app, quiz), ...(tiebreak ? [tiebreak] : []));
  return pane;
}

/**
 * Draws the quiz with its rounds and, when one is open, that round.
 * @param app - the mounted creator; `app.route` is `quiz` or `round`
 * @param quiz - the open quiz
 */
export function quizScreen(app: App, quiz: Quiz): HTMLElement {
  const routeRound = app.route.screen === "round" ? app.route.round : null;
  // Without a round in the route the wide layout shows the one opened last, else the first.
  const shown = quiz.rounds.find((round) => round.id === (routeRound ?? app.view.lastRound)) ?? (routeRound === null ? playedRounds(quiz, app.env.registries.rounds)[0] : undefined);
  const note = adjustedNote(app, quiz);
  const screen = h("div", { class: "quiz-screen quiz-deck", "data-screen": app.route.screen, "data-pane": routeRound === null ? "rounds" : "round" }, ...(note ? [note] : []), roundsPane(app, quiz, shown?.id));
  if (shown) screen.append(roundPane(app, quiz, shown));
  return screen;
}
