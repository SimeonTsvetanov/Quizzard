// Who has answered, on the stage (online SPEC B6, O3; screens H3, H3b): along the foot of a question the phones answer,
// each team's hero — grey until its team has answered, then lit with a tick — and the count, which turns into "Everyone
// has answered" (the moment the bar offers "Close the question"). On the host's stage and the audience's alike.
import { type PlayEnv, h, icon } from "@simeonts/quizzard-quiz-player/kit";
import type { GameState } from "@simeonts/quizzard-quiz-player/kit";
import { type HostWords, fill, hostWords } from "../i18n/index.ts";
import { type AnsweredModel, type AnsweredTeam, answeredModel } from "./answered-model.ts";
import { teamFigure, teamNumber } from "./parts.ts";

/** The row on a stage, and how it follows the game. */
export interface AnsweredRow {
  readonly element: HTMLElement;
  sync(state: GameState): void;
}

/** One team: its hero (or its number), the tick, its name cut with "…" (whole in the title). */
function teamItem(env: PlayEnv, team: AnsweredTeam, index: number): HTMLLIElement {
  const figure = teamFigure(env, team.hero, team.colour) ?? teamNumber(index + 1);
  const tick = h("span", { class: "qp-answered-tick", "aria-hidden": "true" }, icon("check", 26));
  return h("li", { class: "qp-answered-team", title: team.name, "data-team": team.id }, figure, tick, h("span", { class: "qp-answered-name" }, team.name));
}

/**
 * The count: "3 of 5 answered", or "Everyone has answered". Drawn only when it changes: it is a live region, and the
 * row is synced on every move of the game (the clock's too) — the same words again would be said again.
 */
function drawCount(count: HTMLElement, model: AnsweredModel, words: HostWords): void {
  const said = `${String(model.answered)}/${String(model.teams.length)}`;
  if (count.dataset["said"] === said) return;
  count.dataset["said"] = said;
  count.toggleAttribute("data-all", model.isAll);
  if (model.isAll) count.replaceChildren(words.allAnswered);
  else count.replaceChildren(h("strong", {}, String(model.answered)), ` ${fill(words.answeredOf, { total: model.teams.length })}`);
}

/** The teams the row was drawn for, in order, with their names and heroes: a change draws the teams again. */
function teamsKey(model: AnsweredModel): string {
  return JSON.stringify(model.teams.map((team) => [team.id, team.name, team.hero, team.colour]));
}

/**
 * Returns the row of who has answered for a live stage; hidden while no question takes the phones' answers.
 * @param env - the game's fixed parts (its words' language, its heroes)
 * @param state - the game drawn
 */
export function answeredRow(env: PlayEnv, state: GameState): AnsweredRow {
  const words = hostWords(env.lang);
  // Polite: a team that answers is said once, after what is being read; never what it wrote.
  const count = h("p", { class: "qp-answered-count", role: "status" });
  const list = h("ol", { class: "qp-answered-teams" });
  const element = h("div", { class: "qp-answered", "data-answered-row": "" }, count, list);
  let drawn = "";
  const sync = (now: GameState): void => {
    const model = answeredModel(now);
    element.hidden = model === null || model.teams.length === 0;
    if (model === null) return;
    const key = teamsKey(model);
    if (key !== drawn) {
      list.replaceChildren(...model.teams.map((team, index) => teamItem(env, team, index)));
      drawn = key;
    }
    model.teams.forEach((team, index) => { list.children[index]?.toggleAttribute("data-answered", team.isAnswered); });
    drawCount(count, model, words);
  };
  sync(state);
  return { element, sync };
}
