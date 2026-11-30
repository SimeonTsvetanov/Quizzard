// The board after a round with its heroes (heroes PLAN §3.4): a hero stage beside (or over) the list of
// standings — podium blocks 1–3 and ground spots 4–5, every hero with its team's name and the points it gained —
// that plays the round's change once when the live stage arrives (board-plan.ts says which scene), shows the end
// state on a first draw or a redraw, and stands still in previews. The scene starts with the first layout after
// the view's first frame (ui/screen-slot.ts lays it out again then, settled); a layout before that frame — a font
// that arrived, a resize — starts nothing. The stage's status line then reads the standings out.
import type { BoardHeroes, BoardHeroesOptions } from "../../hero-types.ts";
import { type StageTeam, createHeroStage } from "../director/stage.ts";
import { heroOf } from "../resolve.ts";
import { fill, textOf, wordsOf } from "../words/fill.ts";
import { fitBoard, placeBoard, statusLine } from "./board-layout.ts";
import { type BoardScene, boardAnnouncement, boardPlaces, boardScene } from "./board-plan.ts";
import { createHeroRow } from "./board-row.ts";

/** What the board's heroes stand on: the hero stage, or the row before the first points. */
interface Show {
  readonly element: HTMLElement;
  readonly caption: HTMLElement;
  /** Plays the scene once. */
  start(): void;
  layout(): void;
  destroy(): void;
}

/** The board's teams as the stage draws them, best first: each one's hero (by its place in the game's list when it has none) and the points it gained. */
function stageTeams({ lang, teams, lines }: BoardHeroesOptions): StageTeam[] {
  const entered = new Map(teams.map((team, index) => [team.id, index]));
  const gained = wordsOf(lang).gained;
  let turn = 0;
  return lines.map((line) => {
    const look = heroOf(line.team, entered.get(line.team.id) ?? 0);
    if (line.gained <= 0) return { id: line.team.id, name: line.team.name, ...look };
    const gain = { text: textOf(fill(gained, { n: line.gained })), order: turn };
    turn += 1;
    return { id: line.team.id, name: line.team.name, ...look, gain };
  });
}

/** The order the stage shows before its scene starts: nobody for an entrance, the order before the round for a change. */
function firstOrder(scene: BoardScene, isPlaying: boolean): readonly string[] {
  if (scene.kind === "row" || scene.kind === "rest") return scene.order;
  if (!isPlaying) return scene.plan.next;
  return scene.kind === "entrance" ? [] : scene.plan.prev;
}

/** The row of heroes before anyone has a point (the first teams in the order they were entered). */
function rowShow(options: BoardHeroesOptions, order: readonly string[], teams: readonly StageTeam[]): Show {
  const byId = new Map(teams.map((team) => [team.id, team]));
  const shown = order.slice(0, boardPlaces(order.length)).flatMap((id) => byId.get(id) ?? []);
  const row = createHeroRow({ lang: options.lang, teams: shown, mode: options.mode });
  return { element: row.element, caption: row.caption, start: () => { row.play(); }, layout: () => undefined, destroy: () => { row.destroy(); } };
}

/** The hero stage, showing the standings (or the order before the round, when its scene is about to play). */
function stageShow(options: BoardHeroesOptions, scene: BoardScene, isPlaying: boolean): Show {
  const teams = stageTeams(options);
  if (scene.kind === "row") return rowShow(options, scene.order, teams);
  const stage = createHeroStage({ teams, lang: options.lang, order: firstOrder(scene, isPlaying), places: boardPlaces(teams.length) });
  // Previews: the end state without a single animation, not even the blink.
  stage.element.classList.toggle("qh-still", options.mode === "still");
  return {
    element: stage.element,
    caption: stage.caption,
    start: () => { if (scene.kind !== "rest") void stage.run(scene.plan); },
    layout: () => { stage.layout(); },
    destroy: () => { stage.destroy(); },
  };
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
  // "new" before the first layout, "waiting" for the frame after it, "framed" once that frame has passed,
  // "started" once the scene runs (and from the start where nothing plays).
  let phase: "new" | "waiting" | "framed" | "started" = hasArrived ? "new" : "started";
  let frame = 0;
  let status: HTMLElement | null = null;
  return {
    layout() {
      fitBoard(parts);
      show.layout();
      if (phase === "new") {
        phase = "waiting";
        // Asked for before the screen slot's own next-frame layout, so it runs first and that layout starts the scene.
        frame = requestAnimationFrame(() => { phase = "framed"; });
      }
      if (phase !== "framed") return;
      phase = "started";
      parts.grid.removeAttribute("data-waiting");
      show.start();
      status = announce(options, scene);
    },
    destroy() {
      cancelAnimationFrame(frame);
      show.destroy();
      if (status !== null) status.textContent = "";
    },
  };
}
