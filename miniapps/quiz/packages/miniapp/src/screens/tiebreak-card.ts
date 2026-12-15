// The quiz's tiebreak questions (TIEBREAK-PLAN §2): a section under the rounds and their tools — the
// quiz-level switch Moni asked for "in the quiz settings". Without a tiebreak it says what one is and
// offers "Add tiebreak questions"; with one it shows the tiebreak's card: like a round's, but outside the
// sortable list (it is always last), with Remove and More (Preview) only.
import { type Quiz, type Round, addTiebreak, playedRounds, tiebreakOf } from "@simeonts/quizzard-quiz-core";
import type { App } from "../app/state.ts";
import { iconButton, labelButton } from "../dom/controls.ts";
import { h } from "../dom/h.ts";
import { icon } from "../dom/icons.ts";
import { makeToolbar } from "../dom/toolbar.ts";
import { quizWords } from "../i18n/translate.ts";
import { stackOf } from "./library.ts";
import { openMore } from "./card-actions.ts";
import { roundSummary } from "./common.ts";
import { roundMarks } from "./round-marks.ts";
import { shownRoundName } from "./round-name.ts";
import { ROUND_ATTRIBUTE, enterRound, liveRound, openRound, previewRound, removeRound } from "./round-moves.ts";

/**
 * Adds the tiebreak — three empty Number questions, named in the quiz's language — and opens it.
 * @param app - the mounted creator
 */
export async function addTiebreakQuestions(app: App): Promise<void> {
  const before = app.current?.quiz;
  if (!before) return;
  const { words } = await quizWords(before.language, app.lang);
  const quiz = app.current?.quiz;
  if (!quiz || app.signal.aborted) return;
  const next = addTiebreak(quiz, words("tiebreak.name"), app.env);
  const round = tiebreakOf(next, app.env.registries.rounds);
  if (!app.change(next) || !round) return;
  openRound(app, round.id);
}

/**
 * Opens the "More" list of the tiebreak: its preview (it is never played from, nor moved).
 * @param app - the mounted creator
 * @param roundId - the tiebreak's id
 */
export function tiebreakMore(app: App, roundId: string): void {
  openMore(app, ({ openRoundMenu }) => {
    const now = liveRound(app, roundId);
    if (!now) return;
    openRoundMenu(app, { ...now, move: () => undefined, preview: now.round.questions.length > 0 ? () => { previewRound(app, now.round); } : null, playFrom: null });
  });
}

/** The tiebreak's card: its mark, name, counts and marks; Remove and More beside them. */
function tiebreakCard(app: App, quiz: Quiz, round: Round, openId: string | undefined): HTMLElement {
  const { t } = app;
  const open = h("button", { type: "button", class: "quiz-round-open", "data-focus": `round:${round.id}`, ...(round.id === openId ? { "aria-current": "true" } : {}) },
    h("span", { class: "quiz-round-tile", "aria-hidden": "true", "data-round-kind": round.kind }, icon("tiebreak", 22)),
    h("span", { class: "quiz-round-body" },
      h("span", { class: "quiz-round-name", "data-round-card-name": "" }, shownRoundName(app, quiz, round)),
      h("span", { class: "quiz-card-meta", "data-round-card-meta": "" }, roundSummary(app, round)),
      roundMarks(app, round)));
  open.addEventListener("click", () => { enterRound(app, round.id); });
  const remove = iconButton("trash", t("tiebreak.remove"), { class: "quiz-danger", "data-delete": "" });
  remove.addEventListener("click", () => { void removeRound(app, round.id); });
  const more = iconButton("more", t("tiebreak.more"), { "data-more": "", "aria-haspopup": "dialog" });
  more.addEventListener("click", () => { tiebreakMore(app, round.id); });
  const row = h("div", { class: "quiz-card-row", "data-card-actions": "" }, remove, more);
  makeToolbar(row, t("round.actions", { name: shownRoundName(app, quiz, round) }));
  return h("div", { class: "quiz-round-card", "data-tiebreak-card": "", [ROUND_ATTRIBUTE]: round.id, "data-stack": String(stackOf(round.questions.length)) }, open, row);
}

/** What a tiebreak is, and the button that adds one. */
function addControl(app: App): HTMLElement[] {
  const add = labelButton("plus", app.t("tiebreak.add"), { class: "button", "data-add-tiebreak": "" });
  add.addEventListener("click", () => { void addTiebreakQuestions(app); });
  return [h("p", { class: "quiz-hint" }, app.t("tiebreak.text")), add];
}

/**
 * The section of the tiebreak questions: the card when the quiz has them, else "Add tiebreak questions"
 * once it has a round to break a tie of; nothing in a quiz without either.
 * @param app - the mounted creator
 * @param quiz - the open quiz
 * @param openId - the round on show in the right pane, if any
 */
export function tiebreakSection(app: App, quiz: Quiz, openId: string | undefined): HTMLElement | null {
  const round = tiebreakOf(quiz, app.env.registries.rounds);
  if (!round && playedRounds(quiz, app.env.registries.rounds).length === 0) return null;
  return h("div", { class: "quiz-tiebreak", "data-tiebreak": "" },
    h("h3", { class: "quiz-section" }, app.t("tiebreak.section")),
    ...(round ? [tiebreakCard(app, quiz, round, openId)] : addControl(app)));
}
