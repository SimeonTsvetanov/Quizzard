// The scores dialog (S): every team's points per round in one table, each one a field — to look at
// the standings at any time and to correct a number of an earlier round. A round played alone and
// scored from its marks is a plain number: its points change only with the marks (SOLO-SPEC S5), and read "–" until
// its score screen counts them (an answer's points would tell whether it is right).
import { cleanRoundPoints } from "@simeonts/quizzard-quiz-core/play";
import { roundIds, roundScore, total } from "../game/scores.ts";
import { isScoredFromMarks, soloQuiz } from "../game/solo.ts";
import { MAX_SCORE, type GameState, isSolo } from "../game/state.ts";
import { h } from "../render/h.ts";
import type { PlayEnv } from "../views/context.ts";
import { heroHead } from "../views/heroes.ts";

/** The table and how to bring it up to date. */
export interface Scoreboard {
  readonly element: HTMLElement;
  readonly sync: (state: GameState) => void;
}

/**
 * A points field of one team in one round. A special round keeps what it can give: a Safe's 6 is its
 * five digits with the bonus, a Golden pyramid stops at 10 (core `cleanRoundPoints`).
 */
function cell(env: PlayEnv, state: GameState, teamId: string, roundId: string, label: string): HTMLInputElement {
  const round = env.file.quiz.rounds.find((candidate) => candidate.id === roundId);
  const field = h("input", { type: "text", inputmode: "decimal", class: "qp-table-field", autocomplete: "off", "aria-label": label, "data-cell": `${teamId}:${roundId}` });
  field.value = String(roundScore(state, roundId, teamId));
  field.addEventListener("input", () => {
    const typed = Number(field.value.trim().replace(",", "."));
    if (field.value.trim() === "" || !Number.isFinite(typed)) return;
    const value = Math.min(MAX_SCORE, Math.max(0, typed));
    env.dispatch({ type: "setScore", roundId, teamId, value: round ? cleanRoundPoints(round, value, MAX_SCORE) : value });
  });
  field.addEventListener("focus", () => { field.select(); });
  return field;
}

/** What a cell of a round scored from the marks reads: its points once counted (game/solo-step.ts), "–" before. */
function fixedText(state: GameState, teamId: string, roundId: string): string {
  const points = state.scores[roundId]?.[teamId];
  return points === undefined ? "–" : String(points);
}

/** A round's points that come from the marks: a number, read only, that says where it comes from. */
function fixedCell(env: PlayEnv, state: GameState, teamId: string, roundId: string): HTMLElement {
  const note = env.t("solo.fromAnswers");
  return h("span", { class: "qp-table-fixed", title: note, "data-cell": `${teamId}:${roundId}` }, fixedText(state, teamId, roundId), h("span", { class: "qp-visually-hidden" }, ` (${note})`));
}

/**
 * The scores table of a game.
 * @param env - the game's fixed parts
 * @param state - the game as the dialog opens
 */
export function createScoreboard(env: PlayEnv, state: GameState): Scoreboard {
  const solo = isSolo(state) ? soloQuiz(env.file.quiz, env.lang) : undefined;
  const rounds = roundIds(state).map((roundId, index) => ({ roundId, number: index + 1, name: env.file.quiz.rounds.find((round) => round.id === roundId)?.name ?? "", isFixed: isScoredFromMarks(state, roundId, solo) }));
  const head = h("tr", {}, h("th", { scope: "col" }, env.t("scores.team")),
    ...rounds.map((round) => h("th", { scope: "col", title: round.name }, String(round.number))),
    h("th", { scope: "col" }, env.t("score.total")));
  const rows = state.teams.map((team, index) => {
    const head = heroHead(env, state, index);
    return h("tr", { "data-table-team": team.id },
      h("th", { scope: "row" }, ...(head ? [head] : []), team.name),
      ...rounds.map((round) => h("td", {}, round.isFixed ? fixedCell(env, state, team.id, round.roundId) : cell(env, state, team.id, round.roundId, env.t("scores.cell", { team: team.name, round: round.name })))),
      h("td", { class: "qp-table-total", "data-table-total": team.id }, env.number(total(state, team.id))));
  });
  const table = h("table", { class: "qp-table" }, h("thead", {}, head), h("tbody", {}, ...rows));
  return {
    element: h("div", { class: "qp-table-box", tabindex: "0", role: "group", "aria-label": env.t("scores.title") }, table),
    sync(next) {
      for (const team of next.teams) {
        table.querySelector(`[data-table-total="${team.id}"]`)?.replaceChildren(env.number(total(next, team.id)));
        for (const round of rounds) {
          const field = table.querySelector(`[data-cell="${team.id}:${round.roundId}"]`);
          if (field instanceof HTMLInputElement && document.activeElement !== field) field.value = String(roundScore(next, round.roundId, team.id));
          else if (field?.firstChild instanceof Text) field.firstChild.data = fixedText(next, team.id, round.roundId);
        }
      }
    },
  };
}
