import { formatResult, oneLine, type ResultSummary } from "../game/result-text.ts";
import type { Standing } from "../game/scores.ts";
import { finalStandingsOf, shootoutOutcome } from "../game/shootout.ts";
import { gameMaxPoints, soloQuiz } from "../game/solo.ts";
import { type GameState, isSolo } from "../game/state.ts";
import { brand, siteUrl } from "../ui/brand.ts";
import { keepWordsFitted, releaseWords } from "../ui/bar-words.ts";
import { h, releaseAfterPointer } from "../render/h.ts";
import { icon } from "../render/icons.ts";
import type { PlayEnv, ViewEntry } from "./context.ts";
import { heading, kicker, scoreDigest, shareRows, viewRoot } from "./parts.ts";

/** The places on the podium: every team ranked 1–3 stands on it (H-14). */
const PODIUM_SIZE = 3;

/**
 * The final standings with each name as the screen and the shared text both show it: on one line, and an emptied one as
 * the team's number ("Team 2", as the Teams screen reads it) — never a blank on the podium or "🥇  — 9 points".
 * @param env - the words
 * @param state - the game
 */
function namedStandings(env: PlayEnv, state: GameState): readonly Standing[] {
  return finalStandingsOf(state).map((line) => {
    const name = oneLine(line.team.name) || env.t("teamName", { n: state.teams.findIndex((team) => team.id === line.team.id) + 1 });
    return name === line.team.name ? line : { ...line, team: { ...line.team, name } };
  });
}

/** One team on its step: its mark, name and points. */
function podiumTeam(env: PlayEnv, line: Standing): HTMLElement {
  const isFirst = line.rank === 1;
  return h("span", { class: "qp-podium-team", "data-podium-team": line.team.id, "data-rank": String(line.rank) },
    h("span", { class: "qp-podium-mark", "aria-hidden": "true" }, icon(isFirst ? "trophy" : "points", isFirst ? 64 : 40)),
    h("span", { class: "qp-podium-name" }, line.team.name),
    h("span", { class: "qp-podium-points" }, env.labels.points(line.total)));
}

/** One step of the podium: the teams that share its place side by side on top, the place on the one block. */
function podiumStep(env: PlayEnv, lines: readonly Standing[]): HTMLElement {
  const rank = lines[0]?.rank ?? 1;
  const step = h("li", { class: "qp-podium-step", "data-rank": String(rank), "data-count": String(lines.length) },
    h("span", { class: "qp-podium-teams" }, ...lines.map((line) => podiumTeam(env, line))),
    h("span", { class: "qp-podium-block" }, h("span", { class: "qp-visually-hidden" }, env.t("final.place", { n: rank })), h("span", { "aria-hidden": "true" }, String(rank))));
  step.style.setProperty("--qp-place", String(rank));
  step.style.setProperty("--qp-count", String(lines.length));
  return step;
}

/** The podium's steps: one per place 1–3 that a team holds, its teams in the standings' order. */
function podiumSteps(lines: readonly Standing[]): Standing[][] {
  const steps: Standing[][] = [];
  for (const line of lines) {
    const last = steps.at(-1);
    if (last?.[0]?.rank === line.rank) last.push(line);
    else steps.push([line]);
  }
  return steps;
}

/** A team below the podium: place, name, points. */
function restLine(env: PlayEnv, line: Standing): HTMLElement {
  return h("li", { class: "qp-rest-line" },
    h("span", { class: "qp-rest-rank" }, h("span", { class: "qp-visually-hidden" }, env.t("final.place", { n: line.rank })), h("span", { "aria-hidden": "true" }, String(line.rank))),
    h("span", { class: "qp-rest-name" }, line.team.name),
    h("span", { class: "qp-rest-points" }, env.number(line.total)));
}

/**
 * A game played alone ends with its points out of all its rounds could give: "12 of 30 points" — and its leaderboard
 * says the same of the rounds so far (E-14: one full bar alone said nothing). Points past that total (a round typed by
 * hand before the game became solo) read as the points alone.
 * @param env - the words and the quiz
 * @param state - the game
 * @param points - the one team's points
 * @param upTo - the last round counted; left out = all of them
 */
export function soloResult(env: PlayEnv, state: GameState, points: number, upTo?: string): string {
  const most = gameMaxPoints(state, soloQuiz(env.file.quiz, env.lang), upTo);
  return points > most ? env.labels.points(points) : env.t("solo.outOf", { n: env.number(points), total: env.number(most), count: most });
}

/** The title over the podium: who won ("Winner", "Winners", or that nobody scored); played alone, the points of all there were (S10). */
function finalTitle(env: PlayEnv, state: GameState, lines: readonly Standing[]): string {
  if (isSolo(state)) return soloResult(env, state, lines[0]?.total ?? 0);
  // A game nobody scored in has no winner to name.
  if (!lines.some((line) => line.total > 0)) return env.t("final.none");
  return env.t(lines.filter((line) => line.rank === 1).length > 1 ? "final.winners" : "final.winner");
}

/**
 * C-13: who took first place out of a tie: the shootout's winner, or the team the host named on the tie screen — the
 * words the final screen shows under its title and the shared result under the standings. `null` when first place was
 * won on points.
 */
function tieWin(env: PlayEnv, state: GameState, lines: readonly Standing[]): { line: string; isShootout: boolean } | null {
  const [first, second] = lines;
  if (first?.total !== second?.total || first === undefined || second?.rank === 1) return null;
  const isShootout = shootoutOutcome(state).winner === first.team.id;
  return { line: env.t(isShootout ? "shootout.wins" : "final.named", { team: first.team.name }), isShootout };
}

/** The tie's line under the title, where first place was won out of a tie. */
function tieLine(env: PlayEnv, state: GameState, lines: readonly Standing[]): HTMLElement[] {
  const tie = tieWin(env, state, lines);
  return tie === null ? [] : [h("p", { class: "qp-sub", "data-final-tie": "" }, tie.line)];
}

/** What the shared result says (game/result-text.ts): the final screen's own words, ranking and names. */
function resultSummary(env: PlayEnv, state: GameState): ResultSummary {
  const lines = namedStandings(env, state);
  // A quiz with no name goes by the name its title screen showed.
  const quiz = oneLine(env.file.quiz.name) || env.t("title.unnamed");
  if (isSolo(state)) return { kind: "solo", line: env.t("final.shareSolo", { result: soloResult(env, state, lines[0]?.total ?? 0), quiz }) };
  const heading = env.t("final.shareTeams", { quiz });
  if (!lines.some((line) => line.total > 0)) return { kind: "none", heading, line: env.t("final.none") };
  const places = lines.map((line) => ({ rank: line.rank, name: line.team.name, points: env.labels.points(line.total) }));
  return { kind: "teams", heading, places, tie: tieWin(env, state, lines) };
}

/**
 * The result as text to share (E-05, Moni 2026-12-14): "🏆 “Pub night” — final result", every team with its medal or
 * place and its points, who won a tie, "🧙 Played with Quizmage" and the app's address in the quiz's language on the last line; played alone,
 * "🎯 I scored 12 of 30 points in “Pub night”!" instead of the heading and the places.
 * @param env - the words and the quiz
 * @param state - the game
 */
export function resultText(env: PlayEnv, state: GameState): string {
  return formatResult(resultSummary(env, state), env.t("final.played"), siteUrl(env.lang));
}

/**
 * "Share result": one secondary button beside the thanks, never in the bar where "Play again" is; its mark alone where
 * its words do not fit (ui/bar-words.ts). None where the page cannot share (`env.share` left out) or on what the room sees.
 * @param env - the words and the page's share
 * @param read - the game as it is when the button is pressed
 */
function shareButton(env: PlayEnv, read: () => GameState): HTMLButtonElement[] {
  const { share } = env;
  if (share === undefined) return [];
  const label = env.t("final.share");
  const button = h("button", { type: "button", class: "qp-button qp-final-share", "data-final-share": "", "data-words": "", "aria-label": label, title: label },
    icon("share", 22), h("span", { class: "qp-bar-words", "aria-hidden": "true" }, label));
  releaseAfterPointer(button);
  button.addEventListener("click", () => { share(resultText(env, read())); });
  keepWordsFitted(button);
  return [button];
}

/** The podium: places 1–3 on their steps (teams level on points together on one), the others listed beside it. */
export const finalView: ViewEntry = {
  id: "final",
  tile: ({ env }) => ({ mark: env.t("menu.end"), name: env.t("menu.end") }),
  structure: scoreDigest,
  stage: ({ env, state, canEdit }) => {
    const lines = namedStandings(env, state);
    const top = lines.filter((line) => line.rank <= PODIUM_SIZE);
    const rest = lines.filter((line) => line.rank > PODIUM_SIZE);
    const steps = podiumSteps(top);
    const hasPoints = lines.some((line) => line.total > 0);
    let latest = state;
    const others = h("ol", { class: "qp-rest" }, ...rest.map((line) => restLine(env, line)));
    shareRows(others, rest.length, rest.length);
    const root = viewRoot("final",
      h("header", { class: "qp-view-head" }, kicker(env.t("final.title")), heading(finalTitle(env, state, lines)), ...tieLine(env, state, lines)),
      h("div", { class: "qp-final-body", ...(rest.length > 0 ? { "data-rest": "" } : {}) },
        // Document order is 1st, 2nd, 3rd (for reading); the stylesheet puts the first in the middle.
        h("ol", { class: "qp-podium", "data-count": String(steps.length), ...(hasPoints ? {} : { "data-empty": "" }) }, ...steps.map((step) => podiumStep(env, step))),
        ...(rest.length > 0 ? [others] : [])),
      h("footer", { class: "qp-final-foot" }, h("p", { class: "qp-sub" }, env.t("final.thanks")), ...(canEdit ? shareButton(env, () => latest) : []), brand(env, "hero")));
    // With the heroes, the podium's teams are their heroes and play the award ceremony (heroes PLAN §3.6).
    return { element: root, heroes: { lines }, sync: (next) => { latest = next; }, destroy: () => { releaseWords(root); } };
  },
  // Presenting, the host shares from the panel: the room's window never has the button.
  panel: ({ env, state }) => {
    let latest = state;
    const buttons = shareButton(env, () => latest);
    if (buttons.length === 0) return null;
    const element = h("div", { class: "qp-final-host" }, ...buttons);
    return { element, sync: (next) => { latest = next; }, destroy: () => { releaseWords(element); } };
  },
};
