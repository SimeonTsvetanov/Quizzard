// Where the hero stage's actors stand and how they move, in the stage's layout px (heroes PLAN §1.2): slots
// (route.ts) become x, the blocks' heights become y, and walks, hops and flights become Web Animations
// keyframes. Layout px only — clientWidth/offsetHeight from the stage, never getBoundingClientRect: the canvas
// around the stage is scaled with a transform, which a client rect would include. Values of the approved
// director prototype, unchanged.
import type { Segment, SlotModel } from "./route.ts";

/** The stage's measured box, in layout px. */
export interface StageBox {
  readonly width: number;
  readonly height: number;
  /** An actor's height (`--h`); its width is 200/240 of it, like the art's box. */
  readonly actor: number;
  /** The ground strip's height (`--g`). */
  readonly ground: number;
}

/** The stage as px: its box, one slot's width and the blocks' heights. */
export interface Geometry extends StageBox {
  readonly model: SlotModel;
  /** Px per slot. */
  readonly slot: number;
  /** Block height by level (route.ts: ground 0, block 3 = 1, block 2 = 2, block 1 = 3). */
  readonly blocks: readonly number[];
}

/** A point on the stage, in px from its top left corner. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** One keyframe of a move: a transform at an offset (0–1). */
export interface MoveFrame {
  readonly transform: string;
  offset: number;
}

/**
 * Returns the stage's geometry: n places and a wing on each side share the width; block 3 is 0.48 of an actor
 * high (at least 46 px: a hero's name tag and points stand on it over the block's number, H-14), each block above
 * it 0.18 higher (at least 16 px).
 * @param model - the slot model of the stage's places
 * @param box - the measured stage
 */
export function measure(model: SlotModel, box: StageBox): Geometry {
  const third = Math.max(0.48 * box.actor, 46);
  const second = third + Math.max(0.18 * box.actor, 16);
  const first = second + Math.max(0.18 * box.actor, 16);
  return { ...box, model, slot: box.width / (model.hi - model.lo), blocks: [0, third, second, first] };
}

/** Returns the x of a slot's centre. */
export function xOf(geometry: Geometry, slot: number): number {
  return (slot - geometry.model.lo) * geometry.slot;
}

/** Returns how high the feet stand at a slot, from the stage's bottom (ground strip + block). */
export function yOf(geometry: Geometry, slot: number): number {
  return geometry.ground + (geometry.blocks[geometry.model.lvl(slot)] ?? 0);
}

/**
 * Returns the transform that stands an actor (placed at the stage's bottom left) with its feet's centre at x and
 * height y; the art's feet sit 0.05 of its height above its box's bottom.
 */
export function standAt(geometry: Geometry, x: number, y: number): string {
  const { actor } = geometry;
  return `translate(${(x - (actor * 100) / 240).toFixed(1)}px,${(-(y - 0.05 * actor)).toFixed(1)}px)`;
}

/**
 * Returns a point of an actor standing at a slot: its centre line, `fraction` of its height from its top.
 * @param geometry - the stage
 * @param slot - where it stands
 * @param fraction - 0 = the top of its box, 1 = the bottom
 */
export function pointAt(geometry: Geometry, slot: number, fraction: number): Point {
  const top = geometry.height - geometry.actor - (yOf(geometry, slot) - 0.05 * geometry.actor);
  return { x: xOf(geometry, slot), y: top + fraction * geometry.actor };
}

/**
 * Returns the keyframes of a walk: flat parts in a line, each hop over a block edge through a point 0.22 of an
 * actor above the higher side.
 * @param geometry - the stage
 * @param segments - from route() (at least one)
 * @returns the frames and the walk's plan ms
 */
export function moveFrames(geometry: Geometry, segments: readonly Segment[]): { frames: MoveFrame[]; total: number } {
  const total = segments.reduce((sum, segment) => sum + segment.ms, 0);
  const first = segments[0];
  const frames: MoveFrame[] = first === undefined ? [] : [{ transform: standAt(geometry, xOf(geometry, first.s0), yOf(geometry, first.s0)), offset: 0 }];
  let at = 0;
  for (const segment of segments) {
    if (segment.type === "hop") {
      const peak = Math.max(yOf(geometry, segment.s0), yOf(geometry, segment.s1)) + 0.22 * geometry.actor;
      frames.push({ transform: standAt(geometry, (xOf(geometry, segment.s0) + xOf(geometry, segment.s1)) / 2, peak), offset: (at + segment.ms * 0.5) / total });
    }
    at += segment.ms;
    frames.push({ transform: standAt(geometry, xOf(geometry, segment.s1), yOf(geometry, segment.s1)), offset: at / total });
  }
  const last = frames.at(-1);
  if (last !== undefined) last.offset = 1;
  return { frames, total };
}

/** A flight between two slots: `low` = a short shove aside, `leap` = a jump over the others onto a place. */
export interface Arc {
  readonly s0: number;
  readonly s1: number;
  readonly low?: boolean;
  readonly leap?: boolean;
}

/** Steps of a flight's keyframes. */
const ARC_STEPS = 24;

/** The parabola's height factor at u (1 at the top). */
function bump(u: number): number {
  return 4 * u * (1 - u);
}

/**
 * Returns how high a flight must rise so the flyer's feet pass above the hat of every actor it crosses (bodies
 * overlapping sideways); take-off and touch-down excepted, capped by the stage's height.
 */
function liftOver(geometry: Geometry, arc: Arc, others: readonly number[], path: { x: (u: number) => number; base: (u: number) => number }): number {
  const { actor } = geometry;
  const isLeap = arc.leap === true;
  let lift = isLeap ? 0.45 * actor : 0.12 * actor + 0.09 * Math.abs(xOf(geometry, arc.s1) - xOf(geometry, arc.s0));
  // The centre distance below which two bodies overlap.
  const reach = 0.62 * ((actor * 200) / 240);
  for (const slot of others) {
    const x = xOf(geometry, slot);
    const clear = yOf(geometry, slot) + 0.97 * actor;
    for (let step = 1; step < ARC_STEPS; step++) {
      const u = step / ARC_STEPS;
      if (Math.abs(path.x(u) - x) > reach || u < 0.1 || u > (isLeap ? 0.78 : 0.9)) continue;
      lift = Math.max(lift, (clear - path.base(u)) / bump(u));
    }
  }
  const top = Math.max(yOf(geometry, arc.s0), yOf(geometry, arc.s1));
  const cap = Math.max(0.05 * actor, geometry.height - 0.96 * actor - top);
  return Math.min(lift, Math.max(cap, isLeap ? 0.2 * actor : 0.05 * actor));
}

/**
 * Returns the keyframes of a flight from s0 to s1 along a parabola. A leap reaches the spot above its target at
 * 80 % of the time and drops onto it, so it never comes down across the head of the one it is about to push.
 * @param geometry - the stage
 * @param arc - from where to where, and what kind of flight
 * @param others - the slots of the other visible actors (the flight clears their heads)
 */
export function arcFrames(geometry: Geometry, arc: Arc, others: readonly number[]): MoveFrame[] {
  const x0 = xOf(geometry, arc.s0);
  const x1 = xOf(geometry, arc.s1);
  const y0 = yOf(geometry, arc.s0);
  const y1 = yOf(geometry, arc.s1);
  const path = {
    x: (u: number): number => x0 + (x1 - x0) * (arc.leap === true ? Math.min(1, u / 0.8) : u),
    base: (u: number): number => y0 + (y1 - y0) * u,
  };
  const lift = arc.low === true ? 0.16 * geometry.actor : liftOver(geometry, arc, others, path);
  const frames: MoveFrame[] = [];
  for (let step = 0; step <= ARC_STEPS; step++) {
    const u = step / ARC_STEPS;
    frames.push({ transform: standAt(geometry, path.x(u), path.base(u) + lift * bump(u)), offset: u });
  }
  return frames;
}

/**
 * Starts a move on an actor's element: it ends where the last frame stands (also once the animation is gone).
 * @param element - the actor
 * @param frames - from moveFrames() or arcFrames()
 * @param ms - real ms (at least 1)
 * @returns the running animation (cancel() stops it where it is)
 */
export function startMove(element: HTMLElement, frames: readonly MoveFrame[], ms: number): Animation {
  const last = frames.at(-1);
  if (last !== undefined) element.style.transform = last.transform;
  return element.animate(frames.map((frame) => ({ ...frame })), { duration: Math.max(1, ms), easing: "linear" });
}

/** Steps of a hop's keyframes. */
const HOP_STEPS = 12;

/**
 * Returns the keyframes of a hop between two places where the feet stand (x, and their height from the stage's
 * bottom): a low parabola a quarter of an actor over the higher end — the regroup of level teams onto their block.
 * @param geometry - the stage
 * @param from - where the feet stand now
 * @param to - where they land
 */
export function hopFrames(geometry: Geometry, from: Point, to: Point): MoveFrame[] {
  const lift = Math.max(from.y, to.y) - Math.min(from.y, to.y) + 0.25 * geometry.actor;
  const frames: MoveFrame[] = [];
  for (let step = 0; step <= HOP_STEPS; step++) {
    const u = step / HOP_STEPS;
    const base = from.y + (to.y - from.y) * u;
    // The rise is measured from the lower end, so the arc clears the higher one by a quarter of an actor.
    const rise = Math.max(0, Math.min(from.y, to.y) + lift - base);
    frames.push({ transform: standAt(geometry, from.x + (to.x - from.x) * u, base + rise * bump(u)), offset: u });
  }
  return frames;
}
