import { leaders, roundsTotal } from "../game/scores.ts";
import { shootoutAnswers, shootoutOutcome } from "../game/shootout.ts";
import { type GameState, type Team, isSolo } from "../game/state.ts";
import { childrenSpill, partsOverlap } from "../render/fit.ts";
import { h } from "../render/h.ts";
import { icon } from "../render/icons.ts";
import type { DrawnView, ViewContext, ViewEntry } from "./context.ts";
import { fitNames } from "./name-fit.ts";
import { heading, kicker, pillButton, roundButton, scoreDigest, viewRoot } from "./parts.ts";
import { replayButton } from "./shootout-parts.ts";

/** One of the level teams: its name and points; for the host the tiebreak points and "Winner". */
function tieCard({ env, state }: ViewContext, team: Team, isEditable: boolean): HTMLElement {
  const bonus = state.bonus[team.id] ?? 0;
  const isWinner = state.winner === team.id;
  const card = h("li", { class: "qp-tie-card", "data-tie-team": team.id, ...(isWinner ? { "data-winner": "" } : {}) },
    h("span", { class: "qp-tie-crown", "aria-hidden": "true" }, icon("crown", 40)),
    h("span", { class: "qp-tie-name" }, team.name),
    h("span", { class: "qp-tie-points" }, env.number(roundsTotal(state, team.id) + bonus)),
    h("span", { class: "qp-tie-bonus" }, bonus > 0 ? env.t("tie.bonus", { n: env.number(bonus) }) : ""));
  if (!isEditable) {
    if (isWinner) card.append(h("span", { class: "qp-tie-picked" }, env.t("tie.picked")));
    return card;
  }
  const less = roundButton("minus", env.t("tie.less", { team: team.name }), { "data-focus": `tie-less:${team.id}` });
  const more = roundButton("plus", env.t("tie.add", { team: team.name }), { "data-focus": `tie-more:${team.id}` });
  less.disabled = bonus === 0;
  less.addEventListener("click", () => { env.dispatch({ type: "addBonus", teamId: team.id, by: -1 }); });
  more.addEventListener("click", () => { env.dispatch({ type: "addBonus", teamId: team.id, by: 1 }); });
  const pick = pillButton("crown", env.t("tie.pick"), { "aria-pressed": String(isWinner), "aria-label": env.t("tie.pickName", { team: team.name }), "data-pick-winner": team.id, "data-focus": `tie-pick:${team.id}` });
  pick.addEventListener("click", () => { env.dispatch({ type: "pickWinner", teamId: isWinner ? null : team.id }); });
  card.append(h("span", { class: "qp-tie-controls" }, less, more, pick));
  return card;
}

/**
 * The teams the tie is between: those level on first place, less any the tiebreak questions knocked out
 * (after they were used up or skipped).
 */
function tiedTeams(state: GameState): readonly Team[] {
  const { alive, winner } = shootoutOutcome(state);
  const level = leaders(state);
  return winner === null && alive.length > 0 ? level.filter((team) => alive.includes(team.id)) : level;
}

/** The level teams side by side. */
function tieCards(context: ViewContext, isEditable: boolean): HTMLElement {
  const level = tiedTeams(context.state);
  return h("ol", { class: "qp-tie-cards", "data-count": String(level.length) }, ...level.map((team) => tieCard(context, team, isEditable)));
}

/**
 * From this many level teams on, the stage shows a row per team (two columns on a wide stage, one upright) in place of
 * cards: twelve cards were drawn so small that their buttons and words could not be used or read, and at 16:9 the
 * twelfth stood alone on a second line (M-01c, DECISIONS 2026-12-01). The host panel keeps its cards.
 */
const ROWS_FROM = 7;

/** The smallest the cards are drawn at against their normal size, and the step down to it. */
const TIE_FIT_MIN = 0.45;
const TIE_FIT_STEP = 0.05;

/**
 * Whether anything of the tie is lost: a card past the cards' box (their grid is centred, so a full one spills over
 * the heading above as well as the hint below — which no scroll height shows), the view past its own box, parts over
 * each other.
 */
function isTieCut(root: HTMLElement, cards: HTMLElement): boolean {
  return childrenSpill(cards) || root.scrollHeight > root.clientHeight + 1 || partsOverlap(root, [...root.children]);
}

/**
 * Draws the level teams' cards smaller (`zoom`), step by step, until the heading, the cards and the hint all fit
 * the stage: up to six teams level on first place, a long heading in Bulgarian, a phone on its side.
 * @param root - the tie view, in the page
 */
export function fitTie(root: HTMLElement): void {
  const cards = root.querySelector<HTMLElement>(":scope > .qp-tie-cards");
  if (cards === null || root.clientHeight === 0) return;
  // Rows are never drawn smaller: their buttons and words keep the sizes a host can use and read; the list scrolls.
  if (cards.hasAttribute("data-rows")) return;
  // The names are fitted at every size: a smaller card has room for a larger name (name-fit.ts), and so a taller card.
  const isCut = (): boolean => {
    fitNames(cards);
    return isTieCut(root, cards);
  };
  cards.style.removeProperty("zoom");
  for (let fit = 1 - TIE_FIT_STEP; isCut() && fit >= TIE_FIT_MIN - 0.001; fit -= TIE_FIT_STEP) cards.style.setProperty("zoom", fit.toFixed(2));
}

/** After a skip, the host's way back to the tiebreak questions (none without them: the skip cannot be undone then). */
function replayRow({ env, state }: ViewContext): HTMLElement[] {
  const isSkipped = state.shootout?.skipped === true && shootoutAnswers(state).length > 0;
  return isSkipped ? [h("div", { class: "qp-shoot-host" }, replayButton(env))] : [];
}

/** First place is shared (after the tiebreak questions, if any): the host names the winner or adds points. */
export const tieView: ViewEntry = {
  id: "tie",
  // E-11: a game played alone has nobody to be level with; its tie screen is never shown, so no tile leads there.
  tile: ({ env, state }) => (isSolo(state) ? null : { mark: env.t("tile.tie"), name: env.t("tile.tie") }),
  structure: scoreDigest,
  stage: (context) => {
    const { env, state, canEdit } = context;
    const level = tiedTeams(state);
    const points = env.labels.points(roundsTotal(state, level[0]?.id ?? ""));
    const head = h("header", { class: "qp-view-head" }, kicker(env.t("tie.sub", { count: level.length, points })), heading(env.t("tie.title")));
    // Used up: everyone reads why it comes to this, and what the host does now.
    const isRanOut = shootoutOutcome(state).ranOut;
    if (isRanOut) head.append(h("p", { class: "qp-sub", "data-tie-ran-out": "" }, env.t("tie.ranOut")));
    const cards = tieCards(context, canEdit);
    cards.toggleAttribute("data-rows", level.length >= ROWS_FROM);
    const root = viewRoot("tie", head, cards);
    if (canEdit && !isRanOut) root.append(h("p", { class: "qp-hint" }, env.t("tie.hint")));
    if (canEdit) root.append(...replayRow(context));
    return { element: root, layout: () => { fitTie(root); } };
  },
  panel: (context): DrawnView => {
    const cards = tieCards(context, true);
    const replay = replayRow(context);
    return { element: replay.length === 0 ? cards : h("div", { class: "qp-shoot-panel" }, cards, ...replay) };
  },
};
