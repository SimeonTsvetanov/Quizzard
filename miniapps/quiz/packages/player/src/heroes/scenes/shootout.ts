// The shootout's opening with heroes (TIEBREAK-PLAN §6): above the tracker a gold block "1" with every level team's
// hero squeezed on it, and a chalk line under it with a mark per team. When the live stage arrives they shove each
// other on the block for a moment, then one by one hop down and walk to their marks and turn to the others; the
// caption says who steps up. The heroes stand in their marks in the page all along (the box never changes size):
// the squeeze and the march are transforms off those marks. A first draw shows them on the line; up to five idle,
// more stand still (no loops on a crowded phone stage, heroes PLAN Risk 2). Previews stand still; reduced motion
// shows the end at once. `data-scene` = run | done on the view for tests and e2e.
import type { HeroMode, HeroTeam, Lang, SceneHeroes } from "../../hero-types.ts";
import { heroOf } from "../../game/cast.ts";
import { h } from "../../render/h.ts";
import { type MoveFrame, startMove } from "../director/motion.ts";
import { showCaption } from "../director/stage-ops.ts";
import { HEROES_MARK } from "../mark.ts";
import { type Figure, createFigure } from "../rig/figure.ts";
import { play, prefersReducedMotion, stopAnimation } from "../rig/play.ts";
import { andList, fill, teamName, textOf, wordsOf } from "../words/fill.ts";
import { statusLine } from "../../render/status-line.ts";
import { growReset, growUp } from "./fit.ts";
import { isShootCut } from "./shootout-react.ts";
import { type Timers, createTimers, sceneStart } from "./start.ts";

/** What the opening's heroes are drawn from. */
export interface ShootoutIntroOptions {
  readonly lang: Lang;
  readonly mode: HeroMode;
  /** The game's teams in the order they were entered (their heroes). */
  readonly teams: readonly HeroTeam[];
  /** The teams level on first place, in entry order. */
  readonly contenders: readonly string[];
  /** The opening view's root, with its `.qp-shoot-tracker`. */
  readonly root: HTMLElement;
}

/** The squeeze's shoves start this far apart (at most; closer with many teams). */
const SHOVE_GAP_MS = 150;
/** The march starts here and the last hero sets off by MARCH_END_MS; each walk takes MOVE_MS. */
const MARCH_AT_MS = 1200;
const MARCH_END_MS = 3200;
const MOVE_MS = 900;
/** After the last arrival, the turn to the others; then the scene is done. */
const TURN_MS = 400;
/** Up to this many heroes idle on the line; more stand still. */
const IDLE_MAX = 5;
/** From this many teams on, the line has two rows. */
const TWO_ROWS_FROM = 7;
/** Up to this many teams the caption names them. */
const CAPTION_MAX = 3;
/** How small a hero stands on the block, and how far it hops on stepping off it (of its height). */
const SQUEEZED = 0.8;
const HOP = 0.08;
/** The opening's heroes grow further than an answer's: the line is the screen's picture (Moni 2026-12-18). */
const OPENING_GROW_MAX = 2;

/** One level team's hero and where it stands on the block (px off its mark). */
interface Marcher {
  readonly figure: Figure;
  dx: number;
  dy: number;
}

/** The stage: the block, the line with a mark (and its hero) per team; the heroes in entry order. */
function buildStage({ teams, contenders, mode }: ShootoutIntroOptions): { stage: HTMLElement; block: HTMLElement; marchers: Marcher[] } {
  const entered = new Map(teams.map((team, index) => [team.id, index]));
  const figures = contenders.flatMap((id) => {
    const index = entered.get(id) ?? -1;
    const team = teams[index];
    return team === undefined ? [] : [createFigure({ ...heroOf(team, index), mode: mode === "still" ? "still" : "idle" })];
  });
  const block = h("span", { class: "qh-block qh-shoot-block", "data-place": "1" }, h("b", {}, "1"));
  const line = h("ol", { class: "qh-shoot-line" }, ...figures.map((figure) => h("li", { class: "qh-shoot-mark" }, figure.element)));
  const stage = h("div", { class: mode === "still" ? "qh-shoot qh-still" : "qh-shoot", "data-qh": HEROES_MARK, "aria-hidden": "true" }, block, line);
  const rows = figures.length >= TWO_ROWS_FROM ? 2 : 1;
  stage.style.setProperty("--qh-cols", String(Math.ceil(figures.length / rows)));
  stage.style.setProperty("--qh-count", String(figures.length));
  return { stage, block, marchers: figures.map((figure) => ({ figure, dx: 0, dy: 0 })) };
}

/** Puts each hero still to set off on the block, squeezed side by side (layout px: the canvas's scale does not count). */
function squeeze(marchers: readonly Marcher[], block: HTMLElement): void {
  const width = marchers[0]?.figure.element.offsetWidth ?? 0;
  const room = Math.max(0, block.offsetWidth * 0.9 - width * SQUEEZED);
  const step = marchers.length > 1 ? room / (marchers.length - 1) : 0;
  const middle = block.offsetLeft + block.offsetWidth / 2;
  marchers.forEach((one, index) => {
    const element = one.figure.element;
    one.dx = middle + (index - (marchers.length - 1) / 2) * step - (element.offsetLeft + element.offsetWidth / 2);
    one.dy = block.offsetTop - (element.offsetTop + element.offsetHeight);
    element.style.transform = `translate(${one.dx.toFixed(1)}px, ${one.dy.toFixed(1)}px) scale(${String(SQUEEZED)})`;
    // Alternate facing: they shove each other.
    face(one.figure, index % 2 === 0);
  });
}

/**
 * Turns a hero to look right (`true`) or left. On its art, not the figure: the figure's own `scale` would mirror the
 * moves' translations too (the `scale` property applies before `transform`).
 */
function face(figure: Figure, isRight: boolean): void {
  if (isRight) figure.art.style.removeProperty("scale");
  else figure.art.style.setProperty("scale", "-1 1");
}

/** A hero on its mark: it looks toward the middle of the line; up to five idle, more stand still. */
function settle(marchers: readonly Marcher[], index: number, isStill: boolean): void {
  const figure = marchers[index]?.figure;
  if (figure === undefined) return;
  face(figure, index < marchers.length / 2);
  figure.setMode(isStill || marchers.length > IDLE_MAX ? "still" : "idle");
}

/** One hero's walk from the block to its mark: a small hop off the block's edge, down to the line, then on. */
function march(one: Marcher): Animation {
  const height = one.figure.element.offsetHeight;
  const at = (x: number, y: number, scale: number, offset: number): MoveFrame => ({ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${String(scale)})`, offset });
  face(one.figure, one.dx <= 0);
  void play(one.figure.art, "walk");
  return startMove(one.figure.element, [at(one.dx, one.dy, SQUEEZED, 0), at(one.dx * 0.92, one.dy - height * HOP, SQUEEZED, 0.15), at(one.dx * 0.75, 0, 1, 0.35), { transform: "none", offset: 1 }], MOVE_MS);
}

/**
 * Puts the caption before the tracker ("Tiebreak! A and B step up to the line.") and returns its text for the
 * status line. Up to three teams only: the tracker under it lists more, and twelve long names would crowd it out.
 */
function placeCaption({ lang, contenders, teams, root }: ShootoutIntroOptions, stage: HTMLElement): string {
  const names = contenders.map((id) => teamName(lang, teams.find((team) => team.id === id)?.name ?? ""));
  const words = fill(wordsOf(lang).shootout.line, { list: andList(lang, names) });
  const caption = h("p", { class: "qh-caption qh-shoot-caption", "data-qh": HEROES_MARK, "aria-hidden": "true" });
  showCaption({ caption }, words);
  root.querySelector(".qp-shoot-tracker")?.before(stage, ...(contenders.length <= CAPTION_MAX ? [caption] : []));
  return textOf(words);
}

/** The march once: the shoves on the block, then one walk after another, each hero settling on arrival; then done. */
function runMarch(marchers: readonly Marcher[], root: HTMLElement, timers: Timers, moves: Animation[]): void {
  root.dataset["scene"] = "run";
  const shove = Math.min(SHOVE_GAP_MS, 1000 / Math.max(1, marchers.length));
  const gap = marchers.length > 1 ? (MARCH_END_MS - MARCH_AT_MS - MOVE_MS) / (marchers.length - 1) : 0;
  marchers.forEach((one, index) => {
    timers.later(index * shove, () => { void play(one.figure.art, "pushed", { direction: index < marchers.length / 2 ? 1 : -1 }); });
    timers.later(MARCH_AT_MS + index * gap, () => { moves.push(march(one)); });
    timers.later(MARCH_AT_MS + index * gap + MOVE_MS, () => { settle(marchers, index, false); });
  });
  timers.later(MARCH_AT_MS + (marchers.length - 1) * gap + MOVE_MS + TURN_MS, () => { root.dataset["scene"] = "done"; });
}

/**
 * Creates the heroes of the shootout's opening.
 * @param options - the teams, the level ones, the language, how the heroes move, and the view's root
 */
export function createShootoutIntro(options: ShootoutIntroOptions): SceneHeroes {
  const { mode, root } = options;
  const { stage, block, marchers } = buildStage(options);
  const said = placeCaption(options, stage);
  root.setAttribute("data-heroes", "");
  const timers = createTimers();
  const moves: Animation[] = [];
  const isPlaying = mode === "play" && !prefersReducedMotion();
  let status: HTMLElement | null = null;
  const start = sceneStart(isPlaying, () => {
    // Read out once per arrival, after the view is in the page (a status line that comes with its text is not read).
    status = statusLine(root);
    if (status !== null) status.textContent = said;
    runMarch(marchers, root, timers, moves);
  });
  if (!isPlaying) marchers.forEach((_one, index) => { settle(marchers, index, mode === "still"); });
  if (mode === "play" && !isPlaying) root.dataset["scene"] = "done";
  return {
    // The view draws its body smaller (views/shootout-parts.ts) with the heroes at their least size; they grow into what is left.
    reset: () => { growReset(root); },
    regrow: () => { growUp(root, () => isShootCut(root), OPENING_GROW_MAX); },
    layout() {
      growUp(root, () => isShootCut(root), OPENING_GROW_MAX);
      if (isPlaying && root.dataset["scene"] === undefined) squeeze(marchers, block);
      start.layout();
    },
    destroy() {
      start.stop();
      timers.clear();
      for (const move of moves) move.cancel();
      for (const { figure } of marchers) stopAnimation(figure.art);
      if (status !== null) status.textContent = "";
    },
  };
}
