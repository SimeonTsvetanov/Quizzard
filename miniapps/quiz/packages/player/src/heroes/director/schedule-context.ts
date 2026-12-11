// What the schedule's step functions share while a plan is turned into timed operations (heroes PLAN §1.2):
// the operation types the stage executes, the running state (where each hero stands, when it is free, who
// threw whom) and the moves several steps use: walking or leaping, arriving at a place, stepping aside. Pure.
import type { AnimationName, PlayOptions } from "../rig/play.ts";
import type { Caption } from "./captions.ts";
import type { Plan, Step } from "./planner.ts";
import { type Segment, type Side, type SlotModel, T, route } from "./route.ts";

/**
 * One operation of a scene, without its time. Positions are slots (route.ts); `id` is a team id.
 * place: stand at slot `s` at once · vis: show or hide · face: look right (1) or left (-1) · anim: play a pack
 * animation (`rate` = speed factor; `quiet` = the rig's own sparks hidden; `toward` = whom a fist is for) ·
 * move: walk the segments · arc: fly from `s0` to `s1` (`leap` = a jump over the others, `low` = a short shove)
 * · proj: the magic of `from` flies to `id` · fx: a burst on `id` · z: stacking order · tag: name tag on or
 * off · say: the caption line.
 */
export type OpBody =
  | { readonly op: "place"; readonly id: string; readonly s: number }
  | { readonly op: "vis"; readonly id: string; readonly on: boolean }
  | { readonly op: "face"; readonly id: string; readonly dir: Side }
  | {
      readonly op: "anim";
      readonly id: string;
      readonly name: AnimationName;
      readonly rate?: number;
      readonly options?: PlayOptions;
      readonly quiet?: boolean;
      readonly toward?: string;
    }
  | { readonly op: "move"; readonly id: string; readonly segs: readonly Segment[] }
  | { readonly op: "arc"; readonly id: string; readonly s0: number; readonly s1: number; readonly dur: number; readonly leap?: boolean; readonly low?: boolean }
  | { readonly op: "proj"; readonly from: string; readonly id: string; readonly dur: number }
  | { readonly op: "fx"; readonly kind: "bonk" | "zap" | "dust"; readonly id: string }
  | { readonly op: "z"; readonly id: string; readonly z: number }
  | { readonly op: "tag"; readonly id: string; readonly on: boolean }
  | { readonly op: "say"; readonly parts: readonly Caption[] };

/** A timed operation: `t` in plan ms (whole numbers, ≥ 0), `n` = order of creation (ties of `t` keep it). */
export type Op = OpBody & { readonly t: number; readonly n: number };

/** A caption operation. */
export type SayOp = Extract<Op, { readonly op: "say" }>;

/** A bystander's reaction, played once the scene's first hit is known. */
type ReactStep = Extract<Step, { readonly kind: "react" }>;

/** A body in the air: from t0 to t1 over the slots a–b (a margin included). */
interface Flight {
  readonly id: string;
  readonly t0: number;
  readonly t1: number;
  readonly a: number;
  readonly b: number;
}

/** A bystander that stepped aside for a pusher, to step back once the pusher has moved on. */
interface Dodge {
  readonly id: string;
  readonly home: number;
  readonly at: number;
}

/** The running state of one schedule() call. */
export interface SceneContext {
  readonly plan: Plan;
  readonly model: SlotModel;
  readonly ops: Op[];
  /** When each team is free for its next step. */
  readonly ready: Map<string, number>;
  /** Where each team stands (slot); null = off the stage. */
  readonly pos: Map<string, number | null>;
  readonly throwAt: Map<string, number>;
  readonly bumpAt: Map<string, number>;
  /** Which way each knocked team flies. */
  readonly flyDir: Map<string, Side>;
  /** Who knocked each team down. */
  readonly attacker: Map<string, string>;
  readonly oldRank: ReadonlyMap<string, number>;
  readonly newRank: ReadonlyMap<string, number>;
  /** Teams that keep their place (or stay off the stage). */
  readonly still: ReadonlySet<string>;
  readonly dodged: Map<string, Dodge>;
  readonly flights: Flight[];
  readonly reacts: ReactStep[];
  /** When the next chain step may start. */
  cursor: number;
  /** The scene's first hit (the bystanders clap from it on). */
  firstHit: number | null;
  /** The first hit of the chain being scheduled (the next chain starts T.cycleGap after it). */
  cycleFirstHit: number | null;
  cycle: number;
}

function ranks(list: readonly string[]): Map<string, number> {
  return new Map(list.map((id, index) => [id, index + 1]));
}

/**
 * Returns the state before the first step: `prev` on its places (nobody on the stage for an entrance).
 * @param plan - from plan() or planEntrance()
 * @param model - the slot model of `plan.V`
 */
export function createContext(plan: Plan, model: SlotModel): SceneContext {
  const oldRank = ranks(plan.prev);
  const newRank = ranks(plan.next);
  const pos = new Map<string, number | null>();
  const ready = new Map<string, number>();
  const still = new Set<string>();
  plan.prev.forEach((id, index) => {
    pos.set(id, !plan.entrance && index < plan.V ? (model.slotOf[index + 1] ?? null) : null);
    ready.set(id, 0);
    const a = oldRank.get(id) ?? 0;
    const b = newRank.get(id) ?? 0;
    if (!plan.entrance && (a === b || (a > plan.V && b > plan.V))) still.add(id);
  });
  return {
    plan,
    model,
    ops: [],
    ready,
    pos,
    throwAt: new Map(),
    bumpAt: new Map(),
    flyDir: new Map(),
    attacker: new Map(),
    oldRank,
    newRank,
    still,
    dodged: new Map(),
    flights: [],
    reacts: [],
    cursor: 0,
    firstHit: null,
    cycleFirstHit: null,
    cycle: -1,
  };
}

/** Adds an operation at plan time `t` (rounded, never below 0). */
export function op(context: SceneContext, t: number, body: OpBody): void {
  context.ops.push({ ...body, t: Math.max(0, Math.round(t)), n: context.ops.length });
}

/**
 * Adds a caption at plan time `t`. A place it names is the rank the list shows for that place, not its slot
 * (C-07: two teams level on 3rd read "3rd place", never "4th").
 */
export function say(context: SceneContext, t: number, caption: Caption): void {
  const named = "place" in caption ? { ...caption, place: context.plan.ranks.next[caption.place - 1] ?? caption.place } : caption;
  op(context, t, { op: "say", parts: [named] });
}

/** Where a team stands now (a broken invariant when it is off the stage). */
export function posOf(context: SceneContext, id: string): number {
  const slot = context.pos.get(id);
  if (slot === undefined || slot === null) throw new Error(`schedule: ${id} is not on the stage`);
  return slot;
}

/** When a team is free (0 = from the start). */
export function readyOf(context: SceneContext, id: string): number {
  return context.ready.get(id) ?? 0;
}

function addFlight(context: SceneContext, id: string, t: number, s0: number, s1: number, duration: number): void {
  context.flights.push({ id, t0: t, t1: t + duration, a: Math.min(s0, s1) - 0.6, b: Math.max(s0, s1) + 0.6 });
}

/** A body in the air: the arc op, and the flight others must not cross. */
export function fly(context: SceneContext, id: string, t: number, arc: { s0: number; s1: number; dur: number; leap?: boolean; low?: boolean }): void {
  op(context, t, { op: "arc", id, ...arc });
  if (arc.low !== true) addFlight(context, id, t, arc.s0, arc.s1, arc.dur);
}

/** The time a leap from s0 to s1 may start at or after `t`: once every flight through the same air has landed (two bodies never cross mid-air). */
function clearAir(context: SceneContext, id: string, t: number, span: { s0: number; s1: number; dur: number }): number {
  const a = Math.min(span.s0, span.s1) - 0.6;
  const b = Math.max(span.s0, span.s1) + 0.6;
  let start = t;
  let isMoved = true;
  for (let round = 0; isMoved && round < 6; round++) {
    isMoved = false;
    for (const flight of context.flights) {
      if (flight.id !== id && flight.t0 < start + span.dur && start < flight.t1 && flight.a < b && a < flight.b) {
        start = flight.t1 + 40;
        isMoved = true;
      }
    }
  }
  return start;
}

/** One big leap over the others instead of walking through them. */
function leap(context: SceneContext, id: string, t: number, s1: number): number {
  const s0 = posOf(context, id);
  const dur = T.leapBase + T.leapPerSlot * Math.abs(s1 - s0);
  const start = clearAir(context, id, t, { s0, s1, dur });
  op(context, start, { op: "face", id, dir: s1 > s0 ? 1 : -1 });
  op(context, start, { op: "anim", id, name: "climb", rate: 900 / dur });
  fly(context, id, start, { s0, s1, dur, leap: true });
  context.pos.set(id, s1);
  return start + dur;
}

/**
 * Moves a team to slot `s1` from `t` on: far on the stage (or when told) one leap, else a walk (or a trudge)
 * with a climb at every step up.
 * @returns when it stands there
 */
export function walkTo(context: SceneContext, id: string, t: number, to: { s1: number; trudge?: boolean; leap?: boolean }): number {
  const { model } = context;
  const s0 = posOf(context, id);
  const isTrudge = to.trudge === true;
  if (!isTrudge && s0 > model.lo && s0 < model.hi && (to.leap === true || Math.abs(to.s1 - s0) > 1.2)) return leap(context, id, t, to.s1);
  const segs = route(model, s0, to.s1, isTrudge ? T.trudge : T.walk);
  context.pos.set(id, to.s1);
  if (segs.length === 0) return t;
  const name = isTrudge ? "trudge" : "walk";
  op(context, t, { op: "face", id, dir: to.s1 > s0 ? 1 : -1 });
  op(context, t, { op: "anim", id, name });
  op(context, t, { op: "move", id, segs });
  let at = t;
  for (const segment of segs) {
    if (segment.type === "hop" && segment.up && !isTrudge) {
      op(context, at, { op: "anim", id, name: "climb", rate: 2 });
      op(context, at + segment.ms, { op: "anim", id, name });
    }
    at += segment.ms;
  }
  return at;
}

/** Stands at its new place: a cheer when it climbed onto the podium (longer on block 1), else idle. */
export function arrive(context: SceneContext, id: string, t: number, place: number): number {
  op(context, t, { op: "face", id, dir: 1 });
  op(context, t, { op: "z", id, z: 10 });
  op(context, t, { op: "tag", id, on: true });
  if (place <= 3 && (context.oldRank.get(id) ?? 0) > place) {
    op(context, t, { op: "anim", id, name: "cheer" });
    op(context, t + (place === 1 ? T.cheer + 300 : T.cheer), { op: "anim", id, name: "idle" });
  } else op(context, t, { op: "anim", id, name: "idle" });
  return t;
}

/**
 * A bystander next to the spot where a pusher will stand steps aside for the moment, so the pusher does not
 * cover its face; it steps back once the pusher has gone on to its new place (takeover).
 */
export function makeRoom(context: SceneContext, attacker: string, victim: string | undefined, spot: number, t: number): void {
  const { model, pos } = context;
  let nearest: string | null = null;
  let nearestSlot = 0;
  for (const id of context.still) {
    const slot = pos.get(id);
    if (id === attacker || id === victim || slot === undefined || slot === null || Math.abs(slot - spot) >= 0.75) continue;
    if (nearest === null || Math.abs(slot - spot) < Math.abs(nearestSlot - spot)) {
      nearest = id;
      nearestSlot = slot;
    }
  }
  if (nearest === null) return;
  const direction = nearestSlot > spot ? 1 : -1;
  let to = nearestSlot + 0.3 * direction;
  // It stays on its block: a step over the block's edge would drop it to the next level.
  if (model.lvl(to) !== model.lvl(nearestSlot) && Math.abs(to - Math.round(nearestSlot)) > 0.45) to = Math.round(nearestSlot) + 0.42 * direction;
  to = model.inside(to);
  if (Math.abs(to - nearestSlot) < 0.05) return;
  op(context, t, { op: "move", id: nearest, segs: [{ type: "walk", s0: nearestSlot, s1: to, ms: 260 }] });
  context.dodged.set(attacker, { id: nearest, home: nearestSlot, at: to });
}

/**
 * Returns where a victim will fly, from the plan's steps after `from`: a slot, "off", or null when it does not fly.
 */
export function destinationOf(context: SceneContext, victim: string, from: number): number | "off" | null {
  const { model, plan } = context;
  for (const step of plan.steps.slice(from)) {
    if (step.kind !== "thrown" || step.team !== victim) continue;
    if (typeof step.to === "number") return model.slotOf[step.to] ?? null;
    return step.to === "edge" ? model.edge() : "off";
  }
  return null;
}
