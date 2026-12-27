// What can be done with a round from its card, its header and its settings: move it, duplicate it,
// delete it (asks when it has questions, then offers Undo), preview it or play from it. The tiebreak is
// removed the same way, in its own words.
import { MAX_ROUNDS, type Quiz, type Round, deleteRound, duplicateRound, isApart, moveRound } from "@simeonts/quizzard-quiz-core";
import type { Route } from "../app/routes.ts";
import type { App } from "../app/state.ts";
import { drawSliding, isWide, offerUndo, up, withRound } from "./common.ts";
import { shownRoundName } from "./round-name.ts";
import { playQuiz } from "./launch.ts";
import { withUndoTip } from "./tips.ts";

/** The attribute that carries a round's id on its card. */
export const ROUND_ATTRIBUTE = "data-round-card";

/** The open round's title: where the focus goes when a round opens, so it is announced on every width. */
export const ROUND_TITLE = "#quiz-round-title";

/**
 * A round as it is in the quiz right now.
 * @param app - the mounted creator
 * @param roundId - the round
 */
export function liveRound(app: App, roundId: string): { quiz: Quiz; round: Round; index: number } | undefined {
  const quiz = app.current?.quiz;
  const index = quiz ? quiz.rounds.findIndex((candidate) => candidate.id === roundId) : -1;
  const round = quiz?.rounds[index];
  return quiz && round ? { quiz, round, index } : undefined;
}

/**
 * Opens a round: a page of its own on a phone, the right pane on a wide screen (no new history entry there).
 * @param app - the mounted creator
 * @param roundId - the round
 * @param focus - what to focus there; the round's title by default, so the change is announced
 */
export function openRound(app: App, roundId: string, focus = ROUND_TITLE): void {
  const move = roundMove(app, roundId);
  if (move) app.go(move.route, move.mode, focus);
}

/**
 * Opens a round at the person's tap on its card, as {@link openRound}: a move the host may carry a waiting new version
 * on (`App.open`; DECISIONS 2026-12-15) — the round's entry alone restores it after a reload.
 * @param app - the mounted creator
 * @param roundId - the round
 */
export function enterRound(app: App, roundId: string): void {
  const move = roundMove(app, roundId);
  if (move) app.open(move.route, move.mode, ROUND_TITLE);
}

/** The route and history mode of opening a round (a page on a phone, the right pane on a wide screen). */
function roundMove(app: App, roundId: string): { readonly route: Route; readonly mode: "push" | "replace" } | null {
  const quiz = app.current?.quiz;
  if (!quiz) return null;
  app.view.lastRound = roundId;
  const isPane = isWide() || app.route.screen === "round";
  return { route: { screen: "round", quiz: quiz.id, round: roundId }, mode: isPane && app.nav.depth() >= 1 ? "replace" : "push" };
}

/**
 * Moves a round; the cards slide to their new places.
 * @param app - the mounted creator
 * @param roundId - the round
 * @param to - its new index
 * @param focus - what to focus on its card afterwards (a selector inside the card)
 */
export function moveRoundTo(app: App, roundId: string, to: number, focus = "[data-drag]"): void {
  const now = app.current?.quiz;
  if (now && app.change(moveRound(now, roundId, to))) drawSliding(app, ROUND_ATTRIBUTE, `[${ROUND_ATTRIBUTE}="${roundId}"] ${focus}`);
}

/**
 * Duplicates a round and opens the copy.
 * @param app - the mounted creator
 * @param roundId - the round
 */
export function copyRound(app: App, roundId: string): void {
  const now = liveRound(app, roundId);
  if (!now) return;
  const next = duplicateRound(now.quiz, roundId, app.env);
  if (!app.change(next)) {
    app.context.shell.toast(app.t("round.full", { max: MAX_ROUNDS }));
    return;
  }
  const copy = next.rounds[now.index + 1];
  if (copy) openRound(app, copy.id);
}

/** Whether deleting the round asks first: it has questions — for the tiebreak, ones with a text (its new ones are empty). */
function asksFirst(round: Round, isTiebreak: boolean): boolean {
  return isTiebreak ? round.questions.some((question) => question.prompt.trim() !== "") : round.questions.length > 0;
}

/** Asks whether to delete a round (or remove the tiebreak); true when the host agrees. */
function confirmRemove(app: App, quiz: Quiz, round: Round, isTiebreak: boolean): Promise<boolean> {
  const { t } = app;
  const count = round.questions.length;
  return app.context.shell.confirm(isTiebreak
    ? { title: t("tiebreak.removeTitle"), text: t("tiebreak.removeText", { count }), confirm: t("tiebreak.remove"), cancel: t("cancel"), danger: true }
    : { title: t("round.deleteTitle", { name: shownRoundName(app, quiz, round) }), text: t("round.deleteText", { count }), confirm: t("round.deleteConfirm"), cancel: t("cancel"), danger: true });
}

/**
 * Deletes a round: asks first when it has questions, then offers Undo.
 * @param app - the mounted creator
 * @param roundId - the round
 */
export async function removeRound(app: App, roundId: string): Promise<void> {
  const { t } = app;
  const asked = liveRound(app, roundId);
  if (!asked) return;
  const isTiebreak = isApart(asked.round, app.env.registries.rounds);
  if (asksFirst(asked.round, isTiebreak) && (!(await confirmRemove(app, asked.quiz, asked.round, isTiebreak)) || app.signal.aborted)) return;
  // The quiz as it is now: an assistant or a finished download may have changed it while the question was open.
  const now = liveRound(app, roundId);
  if (!now) return;
  const { quiz, round, index } = now;
  if (!app.change(deleteRound(quiz, roundId))) return;
  // The round that took its place is shown (wide) and gets the focus; with none left, "Add round". After the
  // tiebreak, its "Add tiebreak questions" (or "Add round" in a quiz that had nothing else).
  const neighbour = isTiebreak ? undefined : quiz.rounds[index + 1] ?? quiz.rounds[index - 1];
  const wasShown = app.view.lastRound === roundId || (app.route.screen === "round" && app.route.round === roundId);
  if (wasShown) app.view.lastRound = neighbour?.id ?? null;
  const empty = isTiebreak && quiz.rounds.length > 1 ? "[data-add-tiebreak]" : "[data-add-round]";
  const focus = neighbour ? `[data-focus="round:${neighbour.id}"]` : empty;
  if (app.route.screen === "round" && app.route.round === roundId && app.nav.depth() >= 2 && app.view.workspace === null) up(app); // Back in the workspace leaves for the library
  else if (app.route.screen === "round" && app.route.round !== roundId) app.draw(focus);
  else app.go({ screen: "quiz", quiz: quiz.id }, "replace", focus);
  offerUndo(app, withUndoTip(app, isTiebreak ? t("tiebreak.removed") : t("round.deleted", { name: shownRoundName(app, quiz, round) })), (later) => withRound(later, round, index), () => { app.go({ screen: "round", quiz: quiz.id, round: roundId }, "replace"); });
}

/**
 * Opens the preview on a round's first question.
 * @param app - the mounted creator
 * @param round - the round
 */
export function previewRound(app: App, round: Round): void {
  const first = round.questions[0];
  if (app.current && first) app.go({ screen: "preview", quiz: app.current.quiz.id, question: first.id });
}

/**
 * Starts Play at a round.
 * @param app - the mounted creator
 * @param roundId - the round
 */
export function playFromRound(app: App, roundId: string): void {
  playQuiz(app, roundId);
}
