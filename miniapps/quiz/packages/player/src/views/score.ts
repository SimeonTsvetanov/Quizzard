import { type Round, roundMaxPoints, scoreCap, scoreEntryOf } from "@simeonts/quizzard-quiz-core/play";
import { roundScore, roundsTotal } from "../game/scores.ts";
import { MAX_SCORE, type GameState, type Team, isSolo } from "../game/state.ts";
import { h } from "../render/h.ts";
import { pointsText } from "../render/slide.ts";
import type { DrawnView, PlayEnv, ViewContext, ViewEntry } from "./context.ts";
import { heroHead, hopHead } from "./heroes.ts";
import { fitName, fitTogether } from "./name-fit.ts";
import { scoreHeads } from "./score-heads.ts";
import { heading, kicker, roundLine, shareRows, teamDigest, viewRoot } from "./parts.ts";
import { type Stepper, type StepperWords, stepper } from "./stepper.ts";
import { answerList, breakRow, fitRecap } from "./recap.ts";
import { soloRound, soloScore, soloScoreStage } from "./solo-score.ts";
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

/**
 * A Safe's "5 + 10 bonus" under each total that would be drawn below the stage's least readable size (`--qp-read`,
 * about 13 real px: a crowded or small stage) is not drawn; the points guide beside the table says what the bonus is
 * (0.45.0 review, DECISIONS 2026-12-01).
 * @param table - the score table, in the page
 */
function hideSmallGives(table: HTMLElement): void {
  table.removeAttribute("data-gives-small");
  const gives = table.querySelector(".qp-score-gives");
  if (gives === null) return;
  const style = getComputedStyle(gives);
  // `--qp-read` is 0.3 of `--qp-touch` (styles/stage.css); the host panel has neither and keeps its words.
  const read = parseFloat(style.getPropertyValue("--qp-touch")) * 0.3;
  table.toggleAttribute("data-gives-small", parseFloat(style.fontSize) < read);
}

/**
 * On an upright stage a name with a word that cannot be read whole beside its controls even drawn smaller with the
 * others ("Quizmage" in a phone's 75 px, the 2026-12-11 audit; M-01c) gives every row a line of its own for the name,
 * over the stepper and the total (`data-stacked`, styles/scores.css; views/name-fit.ts `fitTogether`). A wide stage
 * keeps a row a team.
 * @param table - the score table, in the page
 */
function stackNames(table: HTMLElement): void {
  hideSmallGives(table);
  const isTall = table.closest('[data-shape="tall"]') !== null;
  fitTogether([...table.querySelectorAll<HTMLElement>(".qp-score-name")], (isOn) => { table.toggleAttribute("data-stacked", isOn && isTall); });
}

/**
 * What the round's questions are worth (AC3: the note shows at score entry): the round's points for
 * "each question", then every question that has its own.
 */
function pointsGuide({ env, state, round }: ViewContext): HTMLElement {
  if (!round) return h("div");
  const line = (label: string, text: string): HTMLElement => h("li", { class: "qp-guide-line" }, h("span", { class: "qp-guide-label" }, label), h("span", { class: "qp-guide-points" }, text));
  const special = roundStages.get(round.kind)?.guide(env, round, isSolo(state)).map((one) => line(one.label, one.text));
  const own = round.questions.flatMap((question, index) => (question.points === undefined ? [] : [line(env.t("score.question", { n: index + 1 }), pointsText(question.points, env.labels))]));
  const lines = special ?? [line(env.t("score.each"), pointsText(round.defaults.points, env.labels)), ...own];
  return h("aside", { class: "qp-guide", ...(special ? { "data-guide": round.kind } : {}) },
    h("p", { class: "qp-guide-title" }, env.t("score.guide")),
    h("ol", { class: "qp-guide-lines" }, ...lines),
    // A special round's most is a limit ("Up to 8 points"); a standard round's questions add up to a total the host may go past.
    h("p", { class: "qp-guide-max" }, env.t(special ? "score.max" : "score.all", { points: env.labels.points(roundMaxPoints(round)) })));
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
    const titles = h("div", { class: "qp-view-titles" }, kicker(...roundLine(env, round)), title);
    const root = viewRoot("score",
      h("header", { class: "qp-view-head" }, titles, ...(canEdit ? [breakRow(env)] : [])),
      h("div", { class: "qp-score-body" }, ...(round ? [answerList(env, round, env.t("answers.title"))] : []), table.element, pointsGuide(context)));
    root.setAttribute("data-part", state.step >= 1 ? "points" : "answers");
    return { element: root, ...(table.sync ? { sync: table.sync } : {}), layout: () => { fitRecap(root); stackNames(table.element); } };
  },
  panel: (context) => {
    const { env, round } = context;
    const solo = soloRound(context);
    if (solo) {
      const list = soloScore(context, solo);
      return { ...list, element: h("div", { class: "qp-panel-score" }, list.element, h("div", { class: "qp-panel-score-side" }, breakRow(env))) };
    }
    const table = scoreTable(context, true);
    const side = h("div", { class: "qp-panel-score-side" }, ...(round ? [answerList(env, round, env.t("answers.title"))] : []), pointsGuide(context), breakRow(env));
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
    const { env, round, canEdit } = context;
    const table = scoreTable(context, canEdit);
    const titles = h("div", { class: "qp-view-titles" }, kicker(...roundLine(env, round)), heading(env.t("score.title")));
    const root = viewRoot("score", h("header", { class: "qp-view-head" }, titles, ...(canEdit ? [breakRow(env)] : [])), h("div", { class: "qp-score-body" }, table.element, pointsGuide(context)));
    root.setAttribute("data-part", "points");
    root.setAttribute("data-tally", "");
    return { element: root, ...(table.sync ? { sync: table.sync } : {}), layout: () => { stackNames(table.element); } };
  },
  panel: (context) => {
    const table = scoreTable(context, true);
    return { element: h("div", { class: "qp-panel-score" }, table.element, h("div", { class: "qp-panel-score-side" }, pointsGuide(context), breakRow(context.env))), ...(table.sync ? { sync: table.sync } : {}) };
  },
};
