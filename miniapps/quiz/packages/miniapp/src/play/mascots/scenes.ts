// The scenes of the /mascots playground: the player's real stage (its views and the heroes' director and scenes,
// not a copy) on a small fake game of 2–12 teams whose mascots are picked here. Each scene is played by drawing the
// screen before it and then its own screen, as the live stage does when the host moves on (heroes PLAN §3.1);
// "Play again" does it once more.
import { createCast, createEnv, createStage, type Stage } from "@simeonts/quizzard-quiz-player/lab";
import { h } from "../../dom/h.ts";
import { button, chipGroup, selectField, viewHead } from "./controls.ts";
import { SCENES, labFile, labTeams, sceneGames, type LabTeam, type SceneId } from "./fake-game.ts";
import type { LabView } from "./gallery.ts";
import { mascotLabel, type LabContext } from "./lab.ts";

/** The fewest and the most teams of a game (core MIN_TEAMS, MAX_TEAMS). */
const MIN_TEAMS = 2;
const MAX_TEAMS = 12;

/**
 * The first `count` teams: one mascot of each family first (as the random cast gives a game's first teams), then the
 * others, in catalogue order and round again past the last; colours 0, 1, 2 …
 */
function defaultTeams(context: LabContext, count: number): LabTeam[] {
  const { mascots } = context;
  const firsts = mascots.filter((mascot, index) => mascots.findIndex((other) => other.family === mascot.family) === index);
  const order = [...firsts, ...mascots.filter((mascot) => !firsts.includes(mascot))];
  return Array.from({ length: count }, (_, index) => ({ hero: order[index % order.length]?.id ?? "wizard", colour: index }));
}

/** The picker of each team's mascot. */
function teamPickers(context: LabContext, teams: LabTeam[], onChange: () => void): HTMLElement {
  const choices = context.mascots.map((mascot) => ({ value: mascot.id, label: mascotLabel(mascot) }));
  const fields = teams.map((team, index) => selectField(`Team ${String(index + 1)}`, choices, team.hero, (value) => {
    const hero = context.mascots.find((mascot) => mascot.id === value)?.id;
    if (hero !== undefined) teams[index] = { ...team, hero };
    onChange();
  }));
  return h("div", { class: "quiz-lab-teams", "data-lab-teams": "" }, ...fields);
}

/** Plays one scene on the stage: the screen before it at rest, then its own screen, arriving. */
function playScene(context: LabContext, stage: Stage, id: SceneId, teams: readonly LabTeam[]): void {
  const named = labTeams(teams, (hero) => context.mascots.find((mascot) => mascot.id === hero)?.name ?? hero);
  const { before, after } = sceneGames(id, named, context.lab.sceneSeed);
  stage.rest();
  stage.show(before);
  stage.show(after);
}

/**
 * Draws the scenes.
 * @param context - the heroes and the registry
 */
export function scenesView(context: LabContext): LabView {
  const env = createEnv({ file: labFile(), dispatch: () => undefined, cast: createCast(context.heroes) });
  const stage = createStage(env, { canEdit: false, isLive: true });
  let teams = defaultTeams(context, 4);
  let scene: SceneId = SCENES[0].id;
  const about = h("p", { class: "quiz-lab-lead", "data-lab-scene-text": "" });
  const replay = (): void => {
    about.textContent = SCENES.find((one) => one.id === scene)?.text ?? "";
    playScene(context, stage, scene, teams);
  };
  const pickers = h("div", {});
  const drawPickers = (): void => { pickers.replaceChildren(teamPickers(context, teams, replay)); };
  const counts = Array.from({ length: MAX_TEAMS - MIN_TEAMS + 1 }, (_, index) => String(index + MIN_TEAMS)).map((value) => ({ value, label: value }));
  const controls = h("div", { class: "quiz-lab-controls" },
    selectField("Teams", counts, String(teams.length), (value) => {
      const count = Number(value);
      teams = [...teams.slice(0, count), ...defaultTeams(context, count).slice(teams.length)];
      drawPickers();
      replay();
    }, { "data-lab-count": "" }),
    chipGroup("Scene", SCENES.map(({ id, name }) => ({ value: id, label: name })), scene, (value) => {
      scene = SCENES.find((one) => one.id === value)?.id ?? scene;
      replay();
    }),
    button("Play again", replay, { "data-lab-replay-scene": "" }),
    pickers);
  drawPickers();
  const element = h("section", { class: "quiz-lab-view", "data-lab-view": "scenes" },
    viewHead("Scenes", "The player's real stage and scenes on a small fake game: pick the teams and their mascots, then a scene."),
    h("div", { class: "quiz-lab-split quiz-lab-split--wide" }, controls, h("div", { class: "quiz-lab-stagebox" }, h("div", { class: "quiz-lab-stage", "data-lab-stage": "" }, stage.element), about)));
  // The stage measures its box: the first scene plays once the view is in the page.
  const frame = requestAnimationFrame(replay);
  return { element, destroy: () => { cancelAnimationFrame(frame); stage.destroy(); } };
}
