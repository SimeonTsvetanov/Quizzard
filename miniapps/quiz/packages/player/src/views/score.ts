import { type Round, roundMaxPoints, scoreCap, scoreEntryOf } from "@simeonts/quizzard-quiz-core/play";
import { roundScore, roundsTotal } from "../game/scores.ts";
import { MAX_SCORE, type GameState, type Team, isSolo } from "../game/state.ts";
import { h } from "../render/h.ts";
import type { DrawnView, PlayEnv, ViewContext, ViewEntry } from "./context.ts";
import { heroHead, hopHead } from "./heroes.ts";
import { fitName } from "./name-fit.ts";
import { pointsGuide, stackNames } from "./score-parts.ts";
import { scoreHeads } from "./score-heads.ts";
import { heading, shareRows, teamDigest, viewRoot } from "./parts.ts";
import { type Stepper, type StepperWords, stepper } from "./stepper.ts";
import { answerList, breakRow, fitRecap } from "./recap.ts";
import { scoreHeader, soloRound, soloScore, soloScoreStage } from "./solo-score.ts";
import { type EntryWords, roundStages } from "./special.ts";

/** From more teams than this the table has two columns on a wide stage. */
const SPLIT_ABOVE = 6;

/** One team's line and how to bring it up to date. */
interface ScoreRow {
  readonly element: HTMLElement;
  readonly sync: (state: GameState) => void;
}

/** The stepper's words: points, or the round kind's own ("Digits right for Team 1"). */
function entryWords(env: PlayEnv, round: Round, team: string): EntryWords {
  return roundStages.get(round.kind)?.entry?.(env, team) ?? { label: env.t("score.points", { team }), less: env.t("score.less", { team }), more: env.t("score.more", { team }) };
}

/**
 * What the field says next to itself (C-06): what it counted, what to type instead, and — in a round whose questions
 * add up to a total the host may go past (a standard round: "All questions" in the guide) — that it is past it.
 */
function fieldWords(env: PlayEnv, round: Round, max: number): StepperWords {
  const all = roundMaxPoints(round);
  const over = roundStages.has(round.kind) ? {} : { over: { from: all, text: env.t("score.over", { points: env.labels.points(all) }) } };
  return { counted: (value) => env.t("score.counted", { n: env.number(value) }), bad: env.t("score.bad", { n: env.number(max) }), ...over };
}

/**
 * A team's line: its hero's head and name, this round's points (a stepper for the host) and the total so far.
 * A round that is entered as something else than points (the Safe's digits) shows the points the entry gives
 * beside it. On the live stage the head hops when the team's points go up (heroes PLAN §3.7).
 */
function scoreRow({ env, state, isLive }: ViewContext, round: Round, team: Team, index: number, isEditable: boolean): ScoreRow {
  const entry = scoreEntryOf(round);
  const toShown = (points: number): number => (entry ? entry.fromPoints(round, points) : points);
  const head = heroHead(env, state, index);
  // The name is a text node of its own: a rename changes it and leaves the head beside it.
  const label = document.createTextNode(team.name);
  const name = h("span", { class: "qp-score-name" }, ...(head ? [head] : []), label);
  let last = roundScore(state, round.id, team.id);
  const total = h("span", { class: "qp-score-total", "data-score-total": team.id });
  const shown = h("span", { class: "qp-score-value", "data-score-value": team.id });
  const gives = h("span", { class: "qp-score-gives", "data-score-gives": team.id });
  let field: Stepper | null = null;
  if (isEditable) {
    const max = entry ? entry.max(round) : scoreCap(round, MAX_SCORE);
    field = stepper({
      ...entryWords(env, round, team.name),
      value: toShown(roundScore(state, round.id, team.id)),
      max,
      ...(entry ? { isWhole: true } : {}),
      words: fieldWords(env, round, max),
      focusKey: `score:${team.id}`,
      onChange: (value) => { env.dispatch({ type: "setScore", roundId: round.id, teamId: team.id, value: entry ? entry.toPoints(round, value) : value }); },
    });
  }
  const sync = (next: GameState): void => {
    const points = roundScore(next, round.id, team.id);
    const named = next.teams.find((candidate) => candidate.id === team.id)?.name ?? team.name;
    if (label.data !== named) {
      label.data = named;
      fitName(name);
    }
    if (isLive && points > last) hopHead(head);
    last = points;
    shown.textContent = env.number(points);
    total.textContent = env.number(roundsTotal(next, team.id, round.id));
    const extra = entry ? points - entry.fromPoints(round, points) : 0;
    gives.textContent = extra > 0 ? env.t("special.withBonus", { digits: env.number(points - extra), bonus: env.number(extra) }) : "";
    field?.set(toShown(points));
  };
  sync(state);
  const value = field ? h("span", { class: "qp-score-entry" }, field.element, gives) : shown;
  const element = h("li", { class: "qp-score-row", "data-score-row": team.id }, name, value, total);
  return { element, sync };
}

/** The table of teams with its column heads (one over each column of teams: views/score-heads.ts). */
function scoreTable(context: ViewContext, isEditable: boolean): DrawnView {
  const { env, state, round } = context;
  if (!round) return { element: h("div") };
  const rows = state.teams.map((team, index) => scoreRow(context, round, team, index, isEditable));
  const list = h("ol", { class: "qp-score-rows" }, ...rows.map((row) => row.element));
  const heads = scoreHeads(list, { round: env.t("score.round"), total: env.t("score.total") });
  // A round entered as something else than points (the Safe) shows under each total what the entry gives (`data-gives`).
  const marks = isEditable ? { "data-editable": "", ...(scoreEntryOf(round) ? { "data-gives": "" } : {}) } : {};
  const element = h("div", { class: "qp-score-table", ...marks }, heads, list);
  shareRows(element, rows.length, SPLIT_ABOVE);
  return { element, sync: (next) => { for (const row of rows) row.sync(next); } };
}

/** The breaks in the host panel: none when playing alone (E-09). */
function hostBreaks({ env, state }: ViewContext): HTMLElement[] {
  return isSolo(state) ? [] : [breakRow(env)];
}

/**
 * After a round's answers were shown one by one: all of them in one list, and the points entry — a
 * number per team, the questions' points and notes with it. A wide stage shows the list beside the
 * entry; an upright screen has no room for both, so there the list is the screen's first part and the
 * entry its second (`data-part`, the game's reveal step: game/kinds.ts `upright`). The host can start
 * a break from here.
 */
export const scoreView: ViewEntry = {
  id: "score",
  tile: ({ env }) => ({ mark: env.t("score.title"), name: env.t("score.title") }),
  structure: teamDigest,
  stage: (context) => {
    const solo = soloRound(context);
    if (solo) return soloScoreStage(context, solo);
    const { env, round, canEdit, state } = context;
    const table = scoreTable(context, canEdit);
    // One heading, two words: "Scores" — and "Answers" where the answers are a part of their own.
    // A round that shows its answers here and nowhere else says so: "Answers and scores" (Moni 2026-11-26).
    const word = env.t(round?.answersTogether === true ? "score.withAnswers" : "score.title");
    const title = heading(word);
    title.replaceChildren(h("span", { class: "qp-score-word" }, word), h("span", { class: "qp-recap-word" }, env.t("answers.title")));
    const root = viewRoot("score",
      scoreHeader(context, title, "solo.selfCheck"),
      h("div", { class: "qp-score-body" }, ...(round ? [answerList(env, round, env.t("answers.title"))] : []), table.element, pointsGuide(context)));
    root.setAttribute("data-part", state.step >= 1 ? "points" : "answers");
    return { element: root, ...(table.sync ? { sync: table.sync } : {}), layout: () => { fitRecap(root); stackNames(table.element); } };
  },
  panel: (context) => {
    const { env, round } = context;
    const solo = soloRound(context);
    if (solo) {
      const list = soloScore(context, solo);
      return { ...list, element: h("div", { class: "qp-panel-score" }, list.element) };
    }
    const table = scoreTable(context, true);
    const side = h("div", { class: "qp-panel-score-side" }, ...(round ? [answerList(env, round, env.t("answers.title"))] : []), pointsGuide(context), ...hostBreaks(context));
    return { element: h("div", { class: "qp-panel-score" }, table.element, side), ...(table.sync ? { sync: table.sync } : {}) };
  },
};

/**
 * The points of a round without answers (a task, "Make the quizmaster laugh"): the entry and the
 * guide, with no list of answers and so one part on any screen.
 */
export const tallyView: ViewEntry = {
  id: "tally",
  tile: ({ env }) => ({ mark: env.t("score.title"), name: env.t("score.title") }),
  structure: teamDigest,
  stage: (context) => {
    const { env, canEdit } = context;
    const table = scoreTable(context, canEdit);
    const root = viewRoot("score", scoreHeader(context, heading(env.t("score.title")), "solo.selfScore"), h("div", { class: "qp-score-body" }, table.element, pointsGuide(context)));
    root.setAttribute("data-part", "points");
    root.setAttribute("data-tally", "");
    return { element: root, ...(table.sync ? { sync: table.sync } : {}), layout: () => { stackNames(table.element); } };
  },
  panel: (context) => {
    const table = scoreTable(context, true);
    return { element: h("div", { class: "qp-panel-score" }, table.element, h("div", { class: "qp-panel-score-side" }, pointsGuide(context), ...hostBreaks(context))), ...(table.sync ? { sync: table.sync } : {}) };
  },
};
