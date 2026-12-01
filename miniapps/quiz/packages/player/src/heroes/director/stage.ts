// The hero stage (heroes PLAN §1.2, §3.2, §3.4): podium blocks 1–3 and ground spots 4–V, the teams' heroes on
// them, and the player of a planned scene. A scene starts only once the stage has its settled layout (the view
// calls layout() after its first frame), and the width read then is the one later layouts compare with: a
// different width skips the running scene to its end (`data-skipped`), so nothing is ever drawn at a stale
// scale. A scene that ends by itself leaves its reactions playing (the tail) before everybody goes idle;
// skip() and reduced motion show the end at once. Teams level on points share a place's block (H-14): a scene's
// steps play on the blocks of the ranks before, then the teams regroup onto those after (regroup.ts). The stage's
// state for tests and e2e: `data-scene` = run | done, `data-skipped` when a scene was cut short, `data-ops` =
// operations played of `data-ops-planned`.
import type { Lang } from "../../hero-types.ts";
import { h } from "../../render/h.ts";
import { HEROES } from "../catalogue.ts";
import { HEROES_MARK } from "../mark.ts";
import { prefersReducedMotion } from "../rig/play.ts";
import { type Part, standingsParts } from "../words/fill.ts";
import { createFx } from "./fx.ts";
import { measure } from "./motion.ts";
import type { Plan } from "./planner.ts";
import { REGROUP_MS, isSameLayout, regroup } from "./regroup.ts";
import { T, placesOn, slotModel } from "./route.ts";
import { schedule } from "./schedule.ts";
import { type StageState, type StageTeam, actorOf, applyOrder, buildPlaces, placeBlocks, releaseTail, settleSoft, snap, stopAll } from "./stage-actors.ts";
import { perform, sayParts, showCaption } from "./stage-ops.ts";

export type { StageTeam } from "./stage-actors.ts";

/** How a scene ended: by itself, or cut short (skip, a new scene, a resize, destroy). */
export interface RunResult {
  readonly skipped: boolean;
}

/** What a hero stage is made of. */
export interface HeroStageOptions {
  /** Every team of the game (only those on the stage or walking on or off it get an actor). */
  readonly teams: readonly StageTeam[];
  readonly lang: Lang;
  /** The order shown first (team ids, best first), at rest. */
  readonly order: readonly string[];
  /** The rank of each of its places (teams level on points share one); none = every place its own. */
  readonly ranks?: readonly number[];
  /** Places on the stage (V; default 5). */
  readonly places?: number;
}

/** A hero stage. */
export interface HeroStage {
  /** The stage's box (`.qh-stage`, hidden from assistive technology). */
  readonly element: HTMLElement;
  /** The caption line under it (`.qh-caption`, also hidden: the view announces the standings itself). */
  readonly caption: HTMLElement;
  /** Measures the stage (in the page, at its final size); the first time with a width starts a waiting scene. */
  layout(): void;
  /** Plays a scene from the order shown to `plan.next`; resolves when everybody stands at their new place. */
  run(plan: Plan): Promise<RunResult>;
  /** Shows an order at rest (with the ranks of its places), ending any scene. */
  show(order: readonly string[], ranks?: readonly number[]): void;
  /**
   * Holds the caption at the height of the tallest text it will show — the standings shown, and a scene's captions
   * and its standings — so no caption resizes the page mid-scene (the board's fit measures it). Call before the fit.
   */
  reserveCaption(plan: Plan | null): void;
  /** Ends a running (or waiting) scene at once in its end state. */
  skip(): void;
  /** The order the stage shows or is playing towards. */
  order(): readonly string[];
  /** Stops every timer, animation and observer; the stage does nothing after. */
  destroy(): void;
}

/** Reactions keep going this long after the last scheduled op of a scene that ended by itself. */
const TAIL_HOLD_MS = 1600;
/** The cross-fade that replaces a scene under reduced motion. */
const FADE_MS = 250;
/** Below this height of a hero on the screen, in px, its name tag is too small to read (a phone; styles/stage.css). */
const SMALL_ACTOR_PX = 80;

/** A scene that waits for the settled layout, runs, or plays its tail. */
interface Scene {
  readonly plan: Plan;
  readonly resolve: (result: RunResult) => void;
  played: number;
}

/** A stage and what plays on it. */
interface Director {
  readonly state: StageState;
  readonly ground: HTMLElement;
  /** An invisible box of an actor's height (`--h`): the size is CSS; the stage reads it even with nobody on it. */
  readonly gauge: HTMLElement;
  readonly timers: Set<ReturnType<typeof setTimeout>>;
  waiting: Scene | null;
  running: Scene | null;
  tail: Scene | null;
  /** The width of the settled layout; null before it. */
  settledWidth: number | null;
  isDestroyed: boolean;
}

function createDirector(options: HeroStageOptions): Director {
  const element = h("div", { class: "qh-stage", "data-qh": HEROES_MARK, "aria-hidden": "true" });
  const ground = h("div", { class: "qh-ground" });
  const gauge = h("span", { class: "qh-gauge" });
  const places = placesOn(options.places);
  element.append(ground, gauge);
  const ranks = options.ranks ?? [];
  const state: StageState = {
    element,
    caption: h("p", { class: "qh-caption", "data-qh": HEROES_MARK, "aria-hidden": "true" }),
    lang: options.lang,
    model: slotModel(places, ranks),
    places: buildPlaces(element, places),
    teams: new Map(options.teams.map((team) => [team.id, team])),
    actors: new Map(),
    fx: createFx(element),
    geometry: null,
    shown: [...options.order],
    ranks,
    isRunning: false,
  };
  return { state, ground, gauge, timers: new Set(), waiting: null, running: null, tail: null, settledWidth: null, isDestroyed: false };
}

/** Runs a task after `ms`, unless the timers are cleared first. */
function later(director: Director, ms: number, task: () => void): void {
  const timer = setTimeout(() => {
    director.timers.delete(timer);
    task();
  }, ms);
  director.timers.add(timer);
}

function clearTimers(director: Director): void {
  for (const timer of director.timers) clearTimeout(timer);
  director.timers.clear();
}

/**
 * The caption of an order at rest: its shared places as the list shows them — level teams in the order of the
 * stage's teams (the standings'), not in the order they stand on their block.
 */
function standingsOf(state: StageState, order: readonly string[], ranks: readonly number[]): Part[] {
  const listed = [...state.teams.keys()];
  const lines = order.map((id, index) => ({ id, rank: ranks[index] ?? index + 1 }));
  lines.sort((a, b) => a.rank - b.rank || listed.indexOf(a.id) - listed.indexOf(b.id));
  const names = lines.map((line) => state.teams.get(line.id)?.name ?? line.id);
  return standingsParts(state.lang, names, lines.map((line) => line.rank));
}

/** The caption of the order at rest. */
function sayStandings(state: StageState): void {
  showCaption(state, standingsOf(state, state.shown, state.ranks));
}

function mark(state: StageState, scene: "run" | "done", isSkipped: boolean): void {
  state.element.dataset["scene"] = scene;
  state.element.toggleAttribute("data-skipped", isSkipped);
}

/** Ends a running scene: by itself (soft settle, its tail plays on) or cut short (hard settle at once). */
function end(director: Director, scene: Scene, isNatural: boolean): void {
  const { state } = director;
  if (director.running !== scene) return;
  director.running = null;
  state.isRunning = false;
  if (isNatural) {
    settleSoft(state, scene.plan.next, scene.plan.ranks.next);
    director.tail = scene;
  } else {
    clearTimers(director);
    applyOrder(state, scene.plan.next, scene.plan.ranks.next);
  }
  sayStandings(state);
  mark(state, "done", !isNatural);
  scene.resolve({ skipped: !isNatural });
}

/** Under reduced motion a scene is its end state, faded in. */
function showEnd(state: StageState, scene: Scene): void {
  applyOrder(state, scene.plan.next, scene.plan.ranks.next);
  sayStandings(state);
  state.element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: "ease-out" });
  mark(state, "done", false);
  scene.resolve({ skipped: false });
}

/** Starts a scene from `plan.prev` at rest (nobody on the stage for an entrance). */
function start(director: Director, scene: Scene): void {
  const { state } = director;
  const { plan } = scene;
  applyOrder(state, plan.entrance ? [] : plan.prev, plan.ranks.prev);
  if (prefersReducedMotion()) {
    showEnd(state, scene);
    return;
  }
  // Everybody who will walk on gets an actor now, hidden until its enter op.
  for (const id of plan.next.slice(0, plan.V)) actorOf(state, id);
  const played = schedule(plan, { isGrumpy: (id) => HEROES[state.teams.get(id)?.hero ?? "wizard"].grumpy });
  const rate = T.BASE * played.rate;
  director.running = scene;
  state.isRunning = true;
  state.shown = [...plan.next];
  state.ranks = [...plan.ranks.next];
  mark(state, "run", false);
  state.element.dataset["ops"] = "0";
  state.element.dataset["opsPlanned"] = String(played.ops.length);
  for (const op of played.ops) {
    later(director, op.t / rate, () => {
      if (director.running !== scene && director.tail !== scene) return;
      perform(state, op, rate);
      scene.played += 1;
      state.element.dataset["ops"] = String(scene.played);
    });
  }
  // Then the level teams gather on their blocks (when the ranks change the layout).
  const isRegroup = !isSameLayout(plan.ranks.prev, plan.ranks.next, plan.V);
  if (isRegroup) later(director, played.total / rate, () => { regroup(state, plan.next, plan.ranks.next); });
  const natural = played.total / rate + 30 + (isRegroup ? REGROUP_MS : 0);
  later(director, natural, () => { end(director, scene, true); });
  later(director, natural + Math.max(0, played.tailEnd - played.total) / rate + TAIL_HOLD_MS, () => {
    if (director.tail !== scene) return;
    director.tail = null;
    releaseTail(state);
  });
}

/** Ends whatever plays at once: a waiting or running scene in its end state, a tail at rest. */
function skip(director: Director): void {
  const { state, waiting, running, tail } = director;
  if (waiting !== null) {
    director.waiting = null;
    applyOrder(state, waiting.plan.next, waiting.plan.ranks.next);
    sayStandings(state);
    mark(state, "done", true);
    waiting.resolve({ skipped: true });
  }
  if (running !== null) end(director, running, false);
  if (tail !== null) {
    director.tail = null;
    clearTimers(director);
    applyOrder(state, state.shown);
  }
}

/** Every text the caption shows for a scene: the standings now, the scene's captions and the standings after it. */
function captionTexts(state: StageState, plan: Plan | null): Part[][] {
  const texts = [standingsOf(state, state.shown, state.ranks)];
  if (plan === null) return texts;
  texts.push(standingsOf(state, plan.next, plan.ranks.next));
  for (const op of schedule(plan).ops) if (op.op === "say") texts.push(sayParts(state, op));
  return texts;
}

/** Sets the caption's least height to that of its tallest text (laid out, at its width); what it shows stays. */
function reserveCaption(state: StageState, plan: Plan | null): void {
  const { caption } = state;
  if (caption.clientWidth === 0) return;
  const shown = [...caption.childNodes];
  caption.style.removeProperty("min-block-size");
  let tallest = 0;
  for (const parts of captionTexts(state, plan)) {
    showCaption(state, parts);
    tallest = Math.max(tallest, caption.offsetHeight);
  }
  caption.replaceChildren(...shown);
  caption.style.setProperty("min-block-size", `${String(tallest)}px`);
}

/** Measures the stage; the first width starts a waiting scene, a later different one skips to the end. */
function layout(director: Director): void {
  const { state } = director;
  const width = state.element.clientWidth;
  // Not in the page, or hidden: nothing to measure, and no scene may start (heroes PLAN, Risk 8).
  if (director.isDestroyed || width <= 0) return;
  state.geometry = measure(state.model, { width, height: state.element.clientHeight, actor: director.gauge.offsetHeight, ground: director.ground.offsetHeight });
  state.element.style.setProperty("--qh-slot", `${state.geometry.slot.toFixed(1)}px`);
  // On the real screen (the canvas is scaled): a hero this small has a name tag too small to read; it is left out.
  state.element.toggleAttribute("data-small", director.gauge.getBoundingClientRect().height < SMALL_ACTOR_PX);
  placeBlocks(director.state);
  if (director.settledWidth !== null && width !== director.settledWidth) {
    // Never drawn at a stale scale: the scene ends, everybody stands at the new places.
    director.settledWidth = width;
    skip(director);
    applyOrder(state, state.shown);
    return;
  }
  for (const actor of state.actors.values()) if (actor.s !== null && actor.move === null) snap(state, actor, actor.s);
  if (director.settledWidth !== null) return;
  director.settledWidth = width;
  const { waiting } = director;
  director.waiting = null;
  if (waiting !== null) start(director, waiting);
}

/**
 * Creates a hero stage showing `options.order` at rest.
 * @param options - the teams, the language, the first order and the places
 */
export function createHeroStage(options: HeroStageOptions): HeroStage {
  const director = createDirector(options);
  const { state } = director;
  const observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => { layout(director); }) : null;
  observer?.observe(state.element);
  applyOrder(state, options.order, state.ranks);
  sayStandings(state);
  return {
    element: state.element,
    caption: state.caption,
    layout: () => { layout(director); },
    run(plan) {
      skip(director);
      if (director.isDestroyed) return Promise.resolve({ skipped: true });
      return new Promise<RunResult>((resolve) => {
        const scene: Scene = { plan, resolve, played: 0 };
        if (director.settledWidth === null) director.waiting = scene;
        else start(director, scene);
      });
    },
    show(order, ranks = []) {
      if (director.isDestroyed) return;
      skip(director);
      applyOrder(state, order, ranks);
      sayStandings(state);
      mark(state, "done", false);
    },
    reserveCaption: (plan) => { reserveCaption(state, plan); },
    skip: () => { skip(director); },
    order: () => [...state.shown],
    destroy() {
      if (director.isDestroyed) return;
      skip(director);
      director.isDestroyed = true;
      clearTimers(director);
      observer?.disconnect();
      stopAll(state);
    },
  };
}
