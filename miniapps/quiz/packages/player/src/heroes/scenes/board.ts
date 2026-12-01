// The board after a round with its heroes (heroes PLAN §3.4): a hero stage beside (or over) the list of
// standings — podium blocks 1–3 and ground spots 4–5 (teams level on points together on their place's block,
// H-14), every hero with its team's name, its points and the points it gained —
// that plays the round's change once when the live stage arrives (board-plan.ts says which scene), shows the end
// state on a first draw or a redraw, and stands still in previews. The scene starts with the first layout after
// the view's first frame (ui/screen-slot.ts lays it out again then, settled); a layout before that frame — a font
// that arrived, a resize — starts nothing; its first move waits for the list's rows to stand (their entrance). The
// stage's status line then reads the standings out.
import type { BoardHeroes, BoardHeroesOptions } from "../../hero-types.ts";
import { type StageTeam, createHeroStage } from "../director/stage.ts";
import { heroOf } from "../../game/cast.ts";
import { fill, numberOf, pointsWord, textOf, wordsOf } from "../words/fill.ts";
import { statusLine } from "../../render/status-line.ts";
import { fitBoard, placeBoard } from "./board-layout.ts";
import { type BoardScene, boardAnnouncement, boardPlaces, boardScene } from "./board-plan.ts";
import { createHeroRow } from "./board-row.ts";
import { sceneStart } from "./start.ts";

/** What the board's heroes stand on: the hero stage, or the row before the first points. */
interface Show {
  readonly element: HTMLElement;
  readonly caption: HTMLElement;
  /** Plays the scene once; its first move waits `after` ms (the list's rows rising into place). */
  start(after: number): void;
  /** Holds the caption at the height of its tallest text to come (before the board's fit). */
  reserve(): void;
  layout(): void;
  destroy(): void;
}

/** The board's teams as the stage draws them, best first: each one's hero (by its place in the game's list when it has none), its points and the points it gained. */
function stageTeams({ lang, teams, lines }: BoardHeroesOptions): StageTeam[] {
  const entered = new Map(teams.map((team, index) => [team.id, index]));
  const words = wordsOf(lang);
  let turn = 0;
  return lines.map((line) => {
    const look = heroOf(line.team, entered.get(line.team.id) ?? 0);
    const points = { value: numberOf(lang, line.total), unit: pointsWord(lang, line.total) };
    const team = { id: line.team.id, name: line.team.name, ...look, points };
    if (line.gained <= 0) return team;
    const gain = { text: textOf(fill(words.gained, { n: numberOf(lang, line.gained) })), order: turn };
    turn += 1;
    return { ...team, gain };
  });
}

/** The order the stage shows before its scene starts and its ranks: nobody for an entrance, the order before the round for a change. */
function firstShown(scene: Exclude<BoardScene, { kind: "row" }>, isPlaying: boolean): { order: readonly string[]; ranks: readonly number[] } {
  if (scene.kind === "rest") return scene;
  if (!isPlaying) return { order: scene.plan.next, ranks: scene.plan.ranks.next };
  return scene.kind === "entrance" ? { order: [], ranks: scene.plan.ranks.next } : { order: scene.plan.prev, ranks: scene.plan.ranks.prev };
}

/** The row of heroes before anyone has a point (the first teams in the order they were entered). */
function rowShow(options: BoardHeroesOptions, order: readonly string[], teams: readonly StageTeam[]): Show {
  const byId = new Map(teams.map((team) => [team.id, team]));
  const shown = order.slice(0, boardPlaces(order.length)).flatMap((id) => byId.get(id) ?? []);
  const row = createHeroRow({ lang: options.lang, teams: shown, mode: options.mode });
  return { element: row.element, caption: row.caption, start: () => { row.play(); }, reserve: () => undefined, layout: () => undefined, destroy: () => { row.destroy(); } };
}

/** The hero stage, showing the standings (or the order before the round, when its scene is about to play). */
function stageShow(options: BoardHeroesOptions, scene: BoardScene, isPlaying: boolean): Show {
  const teams = stageTeams(options);
  if (scene.kind === "row") return rowShow(options, scene.order, teams);
  const places = scene.kind === "rest" ? boardPlaces(teams.length, scene.ranks) : scene.plan.V;
  const stage = createHeroStage({ teams, lang: options.lang, ...firstShown(scene, isPlaying), places });
  // Previews: the end state without a single animation, not even the blink.
  stage.element.classList.toggle("qh-still", options.mode === "still");
  return {
    element: stage.element,
    caption: stage.caption,
    start: (after) => { if (scene.kind !== "rest") void stage.run(scene.plan, after); },
    // The scene's captions only when it will play; else the standings shown.
    reserve: () => { stage.reserveCaption(scene.kind !== "rest" && isPlaying ? scene.plan : null); },
    layout: () => { stage.layout(); },
    destroy: () => { stage.destroy(); },
  };
}

/**
 * Returns how long the board's rows still rise into place (the view's entrance, `qp-rise`), in ms; 0 once they
 * stand. The scene's moves and captions wait for them: a row on its way stands below the list's box (the last one
 * of a full list past it), and every caption comes over a list that stands still — on a slow device as on a fast
 * one. The stage itself is set at once (its heroes are made in the layout that starts it, so their names are fitted).
 * @param list - the board's list of standings
 */
function riseLeft(list: HTMLElement): number {
  let left = 0;
  for (const animation of list.getAnimations({ subtree: true })) {
    if (!(animation instanceof CSSAnimation) || animation.animationName !== "qp-rise" || animation.playState !== "running") continue;
    const end = Number(animation.effect?.getComputedTiming().endTime ?? 0);
    left = Math.max(left, (end - Number(animation.currentTime ?? end)) / animation.playbackRate);
  }
  return left;
}

/** Reads the standings out on the live stage's status line (not before the first points: the list says "No points yet"). */
function announce(options: BoardHeroesOptions, scene: BoardScene): HTMLElement | null {
  const status = scene.kind === "row" ? null : statusLine(options.root);
  // Set after the view is in the page, once per arrival: a status line that comes with its text is not read out.
  if (status !== null) status.textContent = boardAnnouncement(options.lang, options.lines, options.round?.name);
  return status;
}

/**
 * Creates the heroes of a board: places the hero stage beside the list and returns the view's layout and end.
 * @param options - the standings, the teams, the round, the language, how the heroes move, and the view's root and list
 */
export function createBoardHeroes(options: BoardHeroesOptions): BoardHeroes {
  const scene = boardScene(options.teams, options.lines, options.round?.id ?? "");
  const hasArrived = options.mode === "play";
  const show = stageShow(options, scene, hasArrived && scene.kind !== "rest");
  const parts = placeBoard({ root: options.root, list: options.list, stage: show.element, caption: show.caption }, options.lines.length);
  // The points over the heroes wait for the scene, which pops them.
  parts.grid.toggleAttribute("data-waiting", hasArrived);
  let status: HTMLElement | null = null;
  // When the list's rows stand (`performance.now()`), read in the first frame: a layout holds the entrance at its end.
  let standsAt = 0;
  let frame = 0;
  const start = sceneStart(hasArrived, () => {
    parts.grid.removeAttribute("data-waiting");
    show.start(Math.max(0, standsAt - performance.now()));
    status = announce(options, scene);
  });
  return {
    layout() {
      // Asked for before the scene's own frame (sceneStart), so the scene that starts after it knows the time.
      if (hasArrived && frame === 0) frame = requestAnimationFrame(() => { standsAt = performance.now() + riseLeft(parts.list); });
      show.reserve();
      fitBoard(parts);
      show.layout();
      start.layout();
    },
    destroy() {
      start.stop();
      cancelAnimationFrame(frame);
      show.destroy();
      if (status !== null) status.textContent = "";
    },
  };
}
