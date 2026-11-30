// One function per step kind of a plan (heroes PLAN §1.2): each adds the step's timed operations to the
// schedule and moves the running state on. Steps overlap: a thrown hero flies while the chain goes on, get-ups
// run in parallel. Timings and choices are the approved director prototype's, unchanged. Pure.
import type { Step } from "./planner.ts";
import { T } from "./route.ts";
import { type SceneContext, arrive, destinationOf, fly, makeRoom, op, posOf, readyOf, say, walkTo } from "./schedule-context.ts";

/** Schedules one step; `index` = its position in the plan. */
type StepFunction<K extends Step["kind"]> = (context: SceneContext, step: Extract<Step, { kind: K }>, index: number) => void;

/** A value the steps before must have set (a broken invariant otherwise). */
function must<V>(map: ReadonlyMap<string, V>, team: string, what: string): V {
  const value = map.get(team);
  if (value === undefined) throw new Error(`schedule: no ${what} for ${team}`);
  return value;
}

function slotOfPlace(context: SceneContext, place: number): number {
  const slot = context.model.slotOf[place];
  if (slot === undefined) throw new Error(`schedule: place ${String(place)} is not on the stage`);
  return slot;
}

/** Always through the door on the right; waves there. */
const enter: StepFunction<"enter"> = (context, { team }) => {
  context.pos.set(team, context.model.off(1));
  const start = Math.max(readyOf(context, team), context.cursor);
  op(context, start, { op: "place", id: team, s: context.model.off(1) });
  op(context, start, { op: "vis", id: team, on: true });
  op(context, start, { op: "tag", id: team, on: true });
  op(context, start, { op: "z", id: team, z: 30 });
  say(context, start, { key: "scene.enter", a: team });
  const end = walkTo(context, team, start, { s1: context.model.door() });
  op(context, end, { op: "face", id: team, dir: -1 });
  op(context, end, { op: "anim", id: team, name: "wave" });
  context.cursor = end + T.waveCut;
  context.ready.set(team, context.cursor);
};

/**
 * The pusher stands on the far side, so the victim flies AWAY from it towards its new place; a victim that
 * leaves the stage flies away from wherever the pusher comes from.
 */
const travel: StepFunction<"travel"> = (context, { team, to }, index) => {
  const start = Math.max(readyOf(context, team), context.cursor);
  const slot = slotOfPlace(context, to);
  const next = context.plan.steps[index + 1];
  const victim = next?.kind === "takeover" ? next.victim : undefined;
  const flight = victim === undefined ? null : destinationOf(context, victim, index + 1);
  const from = posOf(context, team);
  let side: number;
  if (flight === "off" || flight === null || Math.abs(flight - slot) < 0.01) side = from > slot ? 1 : -1;
  else side = flight < slot ? 1 : -1;
  const target = context.model.inside(slot + T.standoff * side);
  op(context, start, { op: "z", id: team, z: 30 });
  op(context, start, { op: "tag", id: team, on: false });
  context.cursor = walkTo(context, team, start, { s1: target, leap: (from - slot) * (target - slot) < 0 });
  context.ready.set(team, context.cursor);
  makeRoom(context, team, victim, target, Math.max(start, context.cursor - 380));
};

/** Push: the victim, hit, turns to its attacker. Returns when it is hit, when it is thrown and when the attacker is free. */
function push(context: SceneContext, step: Extract<Step, { kind: "takeover" }>, start: number, direction: 1 | -1): { hit: number; free: number } {
  const { team, victim } = step;
  say(context, start, { key: "scene.push", a: team, b: victim, place: step.place });
  op(context, start, { op: "anim", id: team, name: "push" });
  const hit = start + T.pushHit;
  op(context, hit, { op: "face", id: victim, dir: direction === 1 ? -1 : 1 });
  op(context, hit, { op: "anim", id: victim, name: "pushed", options: { direction: 1 } });
  op(context, hit, { op: "fx", kind: "bonk", id: victim });
  context.throwAt.set(victim, hit + T.pushedThrow);
  return { hit, free: start + T.push };
}

/** Magic: the rig's own sparks are hidden, the projectile (proj) carries them. A victim that flies back over the caster makes it wait for the landing. */
function cast(context: SceneContext, step: Extract<Step, { kind: "takeover" }>, start: number, direction: 1 | -1, index: number): { hit: number; free: number } {
  const { team, victim } = step;
  const slot = slotOfPlace(context, step.place);
  const from = posOf(context, team);
  say(context, start, { key: "scene.magic", a: team, b: victim, place: step.place });
  op(context, start, { op: "anim", id: team, name: "cast", quiet: true });
  const flight = 380 + 90 * Math.abs(slot - from);
  op(context, start + T.release, { op: "proj", from: team, id: victim, dur: flight });
  const hit = start + T.release + flight;
  op(context, hit, { op: "face", id: victim, dir: direction === 1 ? -1 : 1 });
  op(context, hit, { op: "anim", id: victim, name: "zapped" });
  op(context, hit, { op: "fx", kind: "zap", id: victim });
  const thrown = hit + T.zapThrow;
  context.throwAt.set(victim, thrown);
  let free = Math.max(start + T.cast, thrown + 150);
  const landing = destinationOf(context, victim, index + 1);
  if (typeof landing === "number" && (landing - slot) * (from - slot) > 0) {
    free = Math.max(free, thrown + Math.min(T.flyMax, T.flyBase + T.flyPerSlot * Math.abs(landing - slot)) + 60);
  }
  return { hit, free };
}

const takeover: StepFunction<"takeover"> = (context, step, index) => {
  const { team, victim } = step;
  const start = Math.max(readyOf(context, team), context.cursor);
  const slot = slotOfPlace(context, step.place);
  const direction = slot > posOf(context, team) ? 1 : -1;
  op(context, start, { op: "face", id: team, dir: direction });
  op(context, start, { op: "z", id: team, z: 30 });
  op(context, start, { op: "z", id: victim, z: 28 });
  op(context, start, { op: "tag", id: team, on: false });
  const { hit, free } = step.how === "push" ? push(context, step, start, direction) : cast(context, step, start, direction, index);
  context.flyDir.set(victim, direction);
  context.attacker.set(victim, team);
  context.firstHit ??= hit;
  context.cycleFirstHit ??= hit;
  const end = walkTo(context, team, free, { s1: slot });
  const dodge = context.dodged.get(team);
  if (dodge !== undefined) {
    op(context, free + 120, { op: "move", id: dodge.id, segs: [{ type: "walk", s0: dodge.at, s1: dodge.home, ms: 300 }] });
    context.dodged.delete(team);
  }
  context.ready.set(team, arrive(context, team, end, step.place));
  context.cursor = hit;
};

const thrown: StepFunction<"thrown"> = (context, step) => {
  const { team } = step;
  const { model } = context;
  const start = must(context.throwAt, team, "throw");
  const s0 = posOf(context, team);
  let s1: number;
  if (typeof step.to === "number") s1 = slotOfPlace(context, step.to);
  else s1 = step.to === "off" ? model.off(context.flyDir.get(team) ?? model.side(s0)) : model.edge();
  const dx = s1 - s0;
  const dur = Math.min(T.flyMax, T.flyBase + T.flyPerSlot * Math.abs(dx));
  op(context, start, { op: "z", id: team, z: 40 });
  op(context, start, { op: "tag", id: team, on: false });
  op(context, start, { op: "face", id: team, dir: dx > 0 ? -1 : 1 });
  op(context, start, { op: "anim", id: team, name: "land", options: { airMs: dur } });
  fly(context, team, start, { s0, s1, dur });
  if (step.to === "off") say(context, start, { key: "scene.off", a: team });
  else if (step.to === "edge") say(context, start, { key: "scene.edge", a: team });
  else say(context, start, { key: "scene.toPlace", a: team, place: step.to });
  context.flyDir.set(team, dx > 0 ? 1 : -1);
  context.pos.set(team, s1);
  if (step.to === "off") {
    op(context, start + dur, { op: "vis", id: team, on: false });
    op(context, start + dur, { op: "anim", id: team, name: "idle" });
    context.ready.set(team, start + dur);
  }
  context.cursor = start + dur + T.impact;
};

const land: StepFunction<"land"> = (context, { team, bumps }) => {
  const impact = context.cursor;
  op(context, impact, { op: "fx", kind: "dust", id: team });
  op(context, impact + 260, { op: "tag", id: team, on: true });
  context.ready.set(team, impact + T.lie);
  if (bumps === null) return;
  context.bumpAt.set(bumps, impact);
  context.attacker.set(bumps, team);
  say(context, impact, { key: "scene.landOn", a: team, b: bumps });
};

/** Free room around slot `x` (-1 = outside the stage): the distance to the nearest other hero on the stage. */
function roomAt(context: SceneContext, x: number, except: readonly string[]): number {
  const { model } = context;
  if (model.inside(x) !== x) return -1;
  let room = 9;
  for (const [id, slot] of context.pos) {
    if (!except.includes(id) && slot !== null && slot > model.lo && slot < model.hi) room = Math.min(room, Math.abs(slot - x));
  }
  return room;
}

/** Knocked flying: the next step throws it. Going up: shoved aside to the side with more room (never off the stage). */
const bump: StepFunction<"bump"> = (context, { team, by, up }) => {
  const hitAt = must(context.bumpAt, team, "landing");
  if (!up) {
    context.throwAt.set(team, hitAt);
    context.flyDir.set(team, context.flyDir.get(by) ?? 1);
    return;
  }
  const from = posOf(context, team);
  let direction = context.flyDir.get(by) ?? 1;
  if (roomAt(context, from - direction * 0.45, [team, by]) > roomAt(context, from + direction * 0.45, [team, by]) + 0.05) direction = direction === 1 ? -1 : 1;
  const aside = from + direction * 0.45;
  op(context, hitAt, { op: "z", id: team, z: 26 });
  op(context, hitAt, { op: "tag", id: team, on: false });
  op(context, hitAt, { op: "face", id: team, dir: direction > 0 ? -1 : 1 });
  op(context, hitAt, { op: "anim", id: team, name: "land", options: { airMs: 180 } });
  fly(context, team, hitAt, { s0: from, s1: aside, dur: 180, low: true });
  context.pos.set(team, aside);
  context.ready.set(team, hitAt + 180 + T.impact + 100);
};

/** A fist at whoever knocked it down when it stays on the stage lower, then a sulk if it left the podium (reactions: may run on after the scene). */
const getup: StepFunction<"getup"> = (context, { team, angry, sulk }) => {
  const start = readyOf(context, team);
  const rate = angry ? T.angryRate : T.getupRate;
  op(context, start, { op: "anim", id: team, name: "getup", rate });
  if (!angry) say(context, start + 250, { key: "scene.getup", a: team });
  const end = start + T.getup / rate;
  op(context, end, { op: "face", id: team, dir: 1 });
  op(context, end, { op: "tag", id: team, on: true });
  if (!angry) op(context, end, { op: "z", id: team, z: 10 });
  context.ready.set(team, end);
  if (angry) return;
  const attacker = context.attacker.get(team);
  const newRank = context.newRank.get(team) ?? 0;
  if (attacker !== undefined && newRank > (context.oldRank.get(team) ?? 0) && newRank <= context.plan.V) {
    op(context, end, { op: "anim", id: team, name: "shake-fist", options: { direction: 1 }, rate: T.fistRate, toward: attacker });
    if (!sulk) return;
    op(context, end + T.fist / T.fistRate, { op: "face", id: team, dir: 1 });
    op(context, end + T.fist / T.fistRate, { op: "anim", id: team, name: "sulk" });
    say(context, end + 200, { key: "scene.sulk", a: team });
  } else if (sulk) {
    op(context, end, { op: "anim", id: team, name: "sulk" });
    say(context, end, { key: "scene.sulk", a: team });
  }
};

const fist: StepFunction<"fist"> = (context, { team, at }) => {
  const start = readyOf(context, team);
  op(context, start, { op: "anim", id: team, name: "shake-fist", options: { direction: 1 }, rate: T.fistRate, toward: at });
  say(context, start, { key: "scene.fist", a: team, b: at });
  context.ready.set(team, start + T.fistCut);
};

const stepIn: StepFunction<"step-in"> = (context, { team, place }) => {
  const start = Math.max(readyOf(context, team), context.cursor);
  say(context, start, { key: "scene.stepIn", a: team, place });
  const end = walkTo(context, team, start, { s1: slotOfPlace(context, place) });
  context.ready.set(team, arrive(context, team, end, place));
  context.cursor = end;
};

/** Thrown off ("air") is over with the flight; from the edge it trudges off, head down. */
const exit: StepFunction<"exit"> = (context, { team, via }) => {
  if (via === "air") return;
  const start = readyOf(context, team);
  say(context, start, { key: "scene.exit", a: team });
  const end = walkTo(context, team, start, { s1: context.model.off(context.model.side(posOf(context, team))), trudge: true });
  op(context, end, { op: "vis", id: team, on: false });
  op(context, end, { op: "anim", id: team, name: "idle" });
  context.ready.set(team, end);
};

/** The step functions by kind. */
const STEPS: { readonly [K in Step["kind"]]: StepFunction<K> } = {
  enter,
  travel,
  takeover,
  thrown,
  land,
  bump,
  getup,
  fist,
  "step-in": stepIn,
  exit,
  react: (context, step) => {
    context.reacts.push(step);
  },
  settle: () => undefined,
};

/**
 * Schedules one step of the plan.
 * @param context - the running schedule
 * @param step - the step
 * @param index - its position in the plan
 */
export function scheduleStep(context: SceneContext, step: Step, index: number): void {
  // Safe: STEPS maps every step kind to the function of that same kind.
  const run = STEPS[step.kind] as StepFunction<Step["kind"]>;
  run(context, step, index);
}
