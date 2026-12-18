// The tiebreak with heroes (heroes PLAN §3.5): each level team's card gets its hero at the top, above the name, and
// the crown moves onto the picked winner's hero (the other cards show none). The heroes face each other — a card
// left of the middle looks right, one right of it looks left (one column: in turns). When the live stage arrives
// each shakes a fist at its neighbour, one after another, then sulks. A redraw after a move on this screen is a
// reaction: a team that got a tiebreak point cheers for a moment; once a winner is picked it cheers on and the
// others sulk. Previews stand still. `data-scene` = run | done on the view for tests and e2e.
import type { HeroGame, HeroMode, SceneHeroes } from "../../hero-types.ts";
import { childrenSpill } from "../../render/fit.ts";
import { h } from "../../render/h.ts";
import { type Figure, createFigure } from "../rig/figure.ts";
import { type AnimationName, play, prefersReducedMotion, stopAnimation } from "../rig/play.ts";
import { heroOf } from "../../game/cast.ts";
import { fitDown, growReset, growUp, overflows } from "./fit.ts";
import { createTimers, sceneStart } from "./start.ts";

/** What the standoff is drawn from. */
export interface StandoffOptions {
  readonly mode: HeroMode;
  /** The game now, and as this stage showed it last (`null` on a first draw). */
  readonly state: HeroGame;
  readonly before: HeroGame | null;
  /** The tie view's root, with a `.qp-tie-card` per level team (`data-tie-team`). */
  readonly root: HTMLElement;
}

/** One fist after another this far apart; then the sulk. */
const FIST_GAP_MS = 300;
const FIST_MS = 1400;
/** A team that got a tiebreak point cheers this long. */
const CHEER_MS = 1600;
/** The smallest the heroes are drawn at against their normal size (`--qh-fit`), and the step down to it. */
const FIT_MIN = 0.4;
const FIT_STEP = 0.05;
/** The most the heroes grow (`--qh-grow`) into the room the cards leave (Moni 2026-12-18: the heroes are the accent). */
const GROW_MAX = 1.8;

/** One level team's hero. */
interface Contender {
  readonly id: string;
  readonly card: HTMLElement;
  readonly figure: Figure;
}

/** Puts a hero at the top of every card (the crown moves onto it) and returns them in card order. */
function placeContenders({ state, root, mode }: StandoffOptions): Contender[] {
  const entered = new Map(state.teams.map((team, index) => [team.id, index]));
  return [...root.querySelectorAll<HTMLElement>(".qp-tie-card")].flatMap((card) => {
    const id = card.dataset["tieTeam"] ?? "";
    const index = entered.get(id);
    const team = index === undefined ? undefined : state.teams[index];
    if (team === undefined || index === undefined) return [];
    const figure = createFigure({ ...heroOf(team, index), mode: mode === "still" ? "still" : "idle" });
    const slot = h("span", { class: "qh-tie-hero" }, figure.element);
    const crown = card.querySelector(".qp-tie-crown");
    if (crown !== null) slot.append(crown);
    card.querySelector(".qp-tie-name")?.before(slot);
    return [{ id, card, figure }];
  });
}

/**
 * Turns each hero toward the others: by the card's place against the middle of the cards. Screen boxes, not
 * offsets: the list is the cards' offset parent on some stages and not on others; the canvas's scale only
 * stretches both sides of the comparison alike.
 */
function face(contenders: readonly Contender[]): void {
  contenders.forEach(({ card, figure }, index) => {
    const list = card.parentElement?.getBoundingClientRect();
    const box = card.getBoundingClientRect();
    const middle = list === undefined ? 0 : list.left + list.width / 2;
    const centre = box.left + box.width / 2;
    const isLeft = Math.abs(centre - middle) < 1 ? index % 2 === 0 : centre < middle;
    if (isLeft) figure.element.style.removeProperty("scale");
    else figure.element.style.setProperty("scale", "-1 1");
  });
}

/** Whether anything of the tie is lost: cards past their box (above it too: render/fit.ts), or the view's texts past its bottom. */
function isCut(root: HTMLElement): boolean {
  const cards = root.querySelector<HTMLElement>(".qp-tie-cards");
  return overflows(root) || overflows(cards) || (cards !== null && childrenSpill(cards));
}

/**
 * Grows the heroes into the room the cards leave; not on a low stage (a phone on its side): there taller cards reach
 * under the Undo strip over the bar, which then steps the heading down and the cards would scroll.
 */
function grow(root: HTMLElement): void {
  if (root.closest("[data-compact]") === null) growUp(root, () => isCut(root), GROW_MAX);
  else growReset(root);
}

/** What a hero does at rest: with a winner picked, the winner cheers and the others sulk; before that all sulk. */
function restPose(state: HeroGame, id: string): AnimationName {
  return state.winner === id ? "cheer" : "sulk";
}

/** The teams that got a tiebreak point since the stage showed the game last. */
function gainers(state: HeroGame, before: HeroGame | null): ReadonlySet<string> {
  if (before === null) return new Set();
  return new Set(Object.keys(state.bonus).filter((id) => (state.bonus[id] ?? 0) > (before.bonus[id] ?? 0)));
}

/**
 * Creates the heroes of the tiebreak.
 * @param options - the game now and before, how the heroes move, and the view's root
 */
export function createStandoff(options: StandoffOptions): SceneHeroes {
  const { mode, state, before, root } = options;
  const contenders = placeContenders(options);
  root.setAttribute("data-heroes", "");
  const timers = createTimers();
  const rest = (one: Contender): void => { void play(one.figure.art, restPose(state, one.id)); };
  // The fists of an arrival: one after another, each then sulks; the last one ends the scene.
  const standoff = (): void => {
    root.dataset["scene"] = "run";
    contenders.forEach((one, index) => {
      timers.later(index * FIST_GAP_MS, () => { void play(one.figure.art, "shake-fist", { direction: 1 }).then(() => { rest(one); }); });
    });
    timers.later((contenders.length - 1) * FIST_GAP_MS + FIST_MS, () => { root.dataset["scene"] = "done"; });
  };
  // A first draw or a redraw: the rest poses, and a moment's cheer for each new tiebreak point (no winner yet).
  const settle = (): void => {
    const gained = state.winner === null ? gainers(state, before) : new Set<string>();
    for (const one of contenders) {
      if (!gained.has(one.id)) rest(one);
      else {
        void play(one.figure.art, "cheer");
        timers.later(CHEER_MS, () => { rest(one); });
      }
    }
  };
  const isArrival = mode === "play" && state.winner === null && !prefersReducedMotion();
  const start = sceneStart(isArrival, standoff);
  if (mode !== "still" && !isArrival) settle();
  return {
    // The view draws its cards smaller (views/tie.ts) with the heroes at their least size; they grow into what is left.
    reset: () => { growReset(root); },
    regrow: () => { grow(root); },
    layout() {
      fitDown(root, () => isCut(root), FIT_MIN, FIT_STEP);
      grow(root);
      face(contenders);
      start.layout();
    },
    destroy() {
      start.stop();
      timers.clear();
      for (const one of contenders) stopAnimation(one.figure.art);
    },
  };
}
