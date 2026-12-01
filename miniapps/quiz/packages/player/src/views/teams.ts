import { MAX_TEAMS, MIN_TEAMS } from "@simeonts/quizzard-quiz-core/play";
import { drawHero } from "../game/cast.ts";
import { TEAM_NAME_MAX, type GameAction, type GameState, type Team } from "../game/state.ts";
import { heroTeamName } from "../game/team-names.ts";
import type { TeamsHeroes } from "../hero-types.ts";
import { h } from "../render/h.ts";
import type { DrawnView, ViewContext, ViewEntry } from "./context.ts";
import { heroMode, heroesApi, heroesOn } from "./heroes.ts";
import { fitName } from "./name-fit.ts";
import { heading, pillButton, roundButton, teamDigest, viewRoot } from "./parts.ts";

/** The words of the remove button of team `index`: "Remove Owls" (an empty name reads "Remove Team 2"). */
function removeLabel(env: ViewContext["env"], name: string, index: number): string {
  return env.t("teams.remove", { name: name.trim() === "" ? env.t("teamName", { n: index + 1 }) : name });
}

/** One team's line: its number (or its hero, the number on its corner) and its name — a field for the host, words for the audience. */
function teamItem({ env, state }: ViewContext, index: number, isEditable: boolean, heroes: TeamsHeroes | undefined): HTMLElement {
  const team = state.teams[index];
  const item = h("li", { class: "qp-team" }, heroes?.slot(index) ?? h("span", { class: "qp-team-number", "aria-hidden": "true" }, String(index + 1)));
  if (!team) return item;
  if (!isEditable) {
    item.append(h("span", { class: "qp-team-name", "data-team-name": team.id }, team.name));
    return item;
  }
  const field = h("input", { type: "text", class: "qp-team-field", maxlength: String(TEAM_NAME_MAX), autocomplete: "off", enterkeyhint: "done", "aria-label": env.t("teams.name", { n: index + 1 }), "data-team-name": team.id, "data-focus": `team:${team.id}` });
  field.value = team.name;
  field.addEventListener("input", () => { env.dispatch({ type: "setTeamName", teamId: team.id, name: field.value }); });
  field.addEventListener("focus", () => { field.select(); });
  field.addEventListener("keydown", (event) => { if (event.key === "Enter") field.blur(); });
  // While the host types, the text scrolls in the field as in any other; the name is fitted once it is left.
  field.addEventListener("blur", () => { fitName(field); });
  item.append(field);
  if (state.teams.length > MIN_TEAMS) {
    const remove = roundButton("x", removeLabel(env, team.name, index), { class: "qp-team-remove", "data-team-remove": team.id, "data-focus": `team-remove:${String(index)}` });
    remove.addEventListener("click", () => { env.dispatch({ type: "removeTeam", teamId: team.id }); });
    item.append(remove);
  }
  return item;
}

/** Brings one team's line up to date after a rename or a hero change (which renames an untyped name): its name and its remove button's words. */
function syncTeam({ env }: ViewContext, list: HTMLElement, team: Team, index: number): void {
  const shown = list.querySelector<HTMLElement>(`[data-team-name="${team.id}"]`);
  if (shown instanceof HTMLInputElement) {
    if (document.activeElement !== shown && shown.value !== team.name) {
      shown.value = team.name;
      fitName(shown);
    }
  } else if (shown && shown.textContent !== team.name) {
    shown.textContent = team.name;
    fitName(shown);
  }
  const remove = list.querySelector(`[data-team-remove="${team.id}"]`);
  if (remove === null) return;
  const label = removeLabel(env, team.name, index);
  remove.setAttribute("aria-label", label);
  remove.setAttribute("title", label);
}

/**
 * The move of "Add team": a hero drawn here, in the host's window, against the teams as they are now (the reducer
 * stays pure; the audience gets the team with its hero), named after its hero with the heroes on, else "Team 5".
 * (A switch of the heroes draws the view again, so `context` knows it; the teams' heroes and names come from sync.)
 */
function newTeam(context: ViewContext, teams: GameState["teams"]): GameAction {
  const hero = drawHero(teams, context.env.random);
  const name = heroesOn(context) ? heroTeamName(hero, teams.map((team) => team.name)) : context.env.t("teamName", { n: teams.length + 1 });
  return { type: "addTeam", name, hero };
}

/** The list of teams and, for the host, "Add team"; with the heroes on, the hint under it says how to change one. */
function teamList(context: ViewContext, isEditable: boolean): DrawnView & { readonly hint: string } {
  const { env, state } = context;
  const heroes = heroesApi(context)?.teams({ lang: env.lang, teams: state.teams, before: context.before?.teams, mode: heroMode(context), canEdit: isEditable, choose: env.dispatch, openDialog: env.openDialog });
  const list = h("ol", { class: "qp-teams", "data-count": String(state.teams.length) }, ...state.teams.map((_team, index) => teamItem(context, index, isEditable, heroes)));
  const box = h("div", { class: "qp-teams-box" }, list);
  // The teams as the last move left them: a hero or a name changed since the list was drawn keeps the list (sync).
  let teams = state.teams;
  if (isEditable && state.teams.length < MAX_TEAMS) {
    const add = pillButton("plus", env.t("teams.add"), { "data-add-team": "", "data-focus": "team-add" });
    add.addEventListener("click", () => { env.dispatch(newTeam(context, teams)); });
    box.append(add);
  }
  const sync = (next: GameState): void => {
    teams = next.teams;
    next.teams.forEach((team, index) => { syncTeam(context, list, team, index); });
    heroes?.sync(next.teams);
  };
  return { element: box, sync, destroy: () => heroes?.destroy(), hint: heroes ? ` ${heroes.hint}` : "" };
}

/** The teams screen: who plays. The host types the names here, or in the host panel. */
export const teamsView: ViewEntry = {
  id: "teams",
  tile: ({ env }) => ({ mark: env.t("teams.title"), name: env.t("teams.title") }),
  structure: teamDigest,
  stage: (context) => {
    const { env, canEdit } = context;
    const list = teamList(context, canEdit);
    const root = viewRoot("teams-view", heading(env.t("teams.title")), list.element);
    if (canEdit) root.append(h("p", { class: "qp-hint" }, env.t("teams.hint", { min: MIN_TEAMS, max: MAX_TEAMS }) + list.hint));
    return { ...list, element: root };
  },
  panel: (context) => teamList(context, true),
};
