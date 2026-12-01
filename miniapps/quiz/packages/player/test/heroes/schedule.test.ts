// The scene schedule (heroes/director/schedule.ts and its parts): operations in time order from 0, every hero
// that moves gets to its new place once and nobody else wanders off, long chains are compressed to T.LIMIT
// (the prototype's longest: about 7.8 s), captions come one or two at a time; the slot model, the walking
// route and the caption merge on their own; the prototype's preset scenes keep their recorded lengths.
import { describe, expect, it } from "vitest";
import { type Caption, type TimedCaption, MAX_CAPTION_PARTS, mergeCaptions } from "../../src/heroes/director/captions.ts";
import { type How, type Plan, plan, planEntrance } from "../../src/heroes/director/planner.ts";
import { T, ranksOf, route, slotModel } from "../../src/heroes/director/route.ts";
import type { Op } from "../../src/heroes/director/schedule-context.ts";
import { type Schedule, schedule } from "../../src/heroes/director/schedule.ts";
import { perms, playedMs, rng, shuffled } from "./director-helpers.ts";

const MODES: readonly How[] = ["push", "magic", "mixed"];

/** Every change of the prototype's self-test that has a schedule worth timing (6 and 7 teams), all modes. */
function corpus(): Plan[] {
  const plans: Plan[] = [];
  const six = ["a", "b", "c", "d", "e", "f"];
  MODES.forEach((how, seed) => {
    for (const next of perms(six)) plans.push(plan(six, next, { V: 5, how, seed }));
  });
  const seven = "abcdefg".split("");
  const random = rng(7);
  for (let index = 0; index < 600; index++) plans.push(plan(seven, shuffled(seven, random), { V: 5, how: MODES[index % 3] ?? "push", seed: index }));
  return plans;
}

interface Actor {
  slot: number | null;
  isVisible: boolean;
  /** Position ops that end on the actor's final slot. */
  arrivals: number;
  /** The farthest from its final slot an op took it (slots). */
  farthest: number;
  hides: number;
}

/** Where an operation leaves its hero (slot), if it moves one. */
function endSlot(item: Op): number | null {
  if (item.op === "place") return item.s;
  if (item.op === "arc") return item.s1;
  if (item.op === "move") return item.segs.at(-1)?.s1 ?? null;
  return null;
}

/** Plays the ops on a model of the stage: where each hero ends, whether it is shown, how often it reached its final slot. */
function replay(scene: Plan, scheduled: Schedule): Map<string, Actor> {
  const { model } = scheduled;
  const finalSlot = (id: string): number | null => {
    const index = scene.next.indexOf(id);
    return index < scene.V ? (model.slotOf[index + 1] ?? null) : null;
  };
  const actors = new Map<string, Actor>(scene.prev.map((id, index) => {
    const isOn = !scene.entrance && index < scene.V;
    return [id, { slot: isOn ? (model.slotOf[index + 1] ?? null) : null, isVisible: isOn, arrivals: 0, farthest: 0, hides: 0 }];
  }));
  for (const item of scheduled.ops) {
    if (!("id" in item) || item.op === "proj" || item.op === "fx") continue;
    const actor = actors.get(item.id);
    if (actor === undefined) throw new Error(`op for an unknown team ${item.id}`);
    const slot = endSlot(item);
    if (slot !== null) {
      actor.slot = slot;
      const final = finalSlot(item.id);
      if (slot === final) actor.arrivals++;
      if (final !== null) actor.farthest = Math.max(actor.farthest, Math.abs(slot - final));
    }
    if (item.op === "vis") {
      actor.isVisible = item.on;
      if (!item.on) actor.hides++;
    }
  }
  return actors;
}

/** The problems of one scheduled plan (empty when it is fine). */
function problems(scene: Plan): string[] {
  const scheduled = schedule(scene);
  const found: string[] = [];
  scheduled.ops.forEach((item, index) => {
    if (!Number.isInteger(item.t) || item.t < 0) found.push(`op ${String(index)} at ${String(item.t)}`);
    const before = scheduled.ops[index - 1];
    if (before !== undefined && (before.t > item.t || (before.t === item.t && before.n > item.n))) found.push(`op ${String(index)} out of order`);
  });
  const actors = replay(scene, scheduled);
  scene.next.forEach((id, index) => {
    const actor = actors.get(id);
    if (actor === undefined) {
      found.push(`${id} has no actor`);
      return;
    }
    const before = scene.entrance ? scene.V : scene.prev.indexOf(id);
    const isMoved = Math.min(before, scene.V) !== Math.min(index, scene.V);
    if (index < scene.V) {
      if (actor.slot !== scheduled.model.slotOf[index + 1] || !actor.isVisible) found.push(`${id} not at place ${String(index + 1)}`);
      if (isMoved && actor.arrivals !== 1) found.push(`${id} arrived ${String(actor.arrivals)} times`);
      // A hero that keeps its place only steps aside for a pusher (makeRoom), and back.
      if (!isMoved && actor.farthest > 0.45) found.push(`${id} stays but wanders`);
      return;
    }
    const isGone = isMoved ? actor.hides === 1 : actor.hides === 0;
    if (!isGone || actor.isVisible) found.push(`${id} is not off the stage`);
  });
  return found;
}

describe("schedule()", () => {
  it("over the self-test's 6- and 7-team changes: ops in time order from 0, every moved hero arrives once, the others only step aside", () => {
    const failures: string[] = [];
    for (const scene of corpus()) {
      const found = problems(scene);
      if (found.length > 0) failures.push(`${scene.next.join()} ${scene.how}: ${found.join(", ")}`);
    }
    expect(failures.slice(0, 3)).toEqual([]);
  });

  it("an entrance of 1–12 teams: everybody walks in and ends at their place", () => {
    for (let size = 1; size <= 12; size++) {
      const ids = Array.from({ length: size }, (_, index) => `t${String(index)}`);
      expect(problems(planEntrance(ids))).toEqual([]);
    }
  });

  it("long chains play faster: nothing plays longer than T.LIMIT / T.BASE; the longest one is compressed to about 7.8 s", () => {
    let longest = { total: 0, rate: 1 };
    for (const scene of corpus()) {
      const scheduled = schedule(scene);
      expect(playedMs(scheduled)).toBeLessThanOrEqual(T.LIMIT / T.BASE + 1e-6);
      if (scheduled.total > longest.total) longest = scheduled;
    }
    expect(longest.total).toBeGreaterThan(T.LIMIT);
    expect(longest.rate).toBeGreaterThan(1);
    expect(Math.round(playedMs(longest))).toBe(7833);
  });

  it("keeps the prototype's scene lengths of its presets", () => {
    const start = ["wiz", "nerd", "grump", "goof", "alien", "duck", "uni"];
    const total = (next: string, how: How): number => schedule(plan(start, next.split(","), { V: 5, how })).total;
    expect(total("nerd,wiz,grump,goof,alien,duck,uni", "push")).toBeCloseTo(3924.35, 1);
    expect(total("grump,wiz,nerd,goof,alien,duck,uni", "magic")).toBeCloseTo(5349.35, 1);
    expect(total("wiz,nerd,goof,grump,alien,duck,uni", "push")).toBeCloseTo(4224.35, 1);
    expect(total("wiz,nerd,grump,goof,duck,alien,uni", "push")).toBeCloseTo(3579.5, 1);
    expect(total("grump,wiz,goof,nerd,duck,alien,uni", "push")).toBeCloseTo(5189.33, 1);
  });

  it("captions come one or two at a time and never before 0", () => {
    for (const scene of corpus()) {
      for (const item of schedule(scene).ops) {
        if (item.op === "say") expect(item.parts.length).toBeGreaterThanOrEqual(1);
        if (item.op === "say") expect(item.parts.length).toBeLessThanOrEqual(MAX_CAPTION_PARTS);
      }
    }
  });

  it("the tail (reactions after the scene) never ends before the scene", () => {
    const scheduled = schedule(plan(["a", "b", "c", "d"], ["d", "c", "b", "a"]));
    expect(scheduled.tailEnd).toBeGreaterThanOrEqual(scheduled.total);
    for (const item of scheduled.ops) expect(item.t).toBeLessThanOrEqual(scheduled.tailEnd);
  });

  it("a grumpy hero claps sourly; the others clap", () => {
    const scene = plan(["a", "b", "c", "d"], ["b", "a", "c", "d"]);
    const claps = (isGrumpy?: (team: string) => boolean): string[] =>
      schedule(scene, isGrumpy === undefined ? {} : { isGrumpy }).ops.flatMap((item) => (item.op === "anim" && (item.name === "clap" || item.name === "clap-grumpy") ? [`${item.id} ${item.name}`] : []));
    expect(claps()).toEqual(["c clap", "d clap"]);
    expect(claps((team) => team === "d")).toEqual(["c clap", "d clap-grumpy"]);
  });

  it("an unchanged order: nobody moves, the bystanders clap at once (a clap never starts after the scene's end)", () => {
    const scheduled = schedule(plan(["a", "b", "c"], ["a", "b", "c"]));
    expect(scheduled.ops.map((item) => `${String(item.t)} ${item.op}`)).toEqual(["0 anim", "0 anim", "0 anim"]);
    expect(scheduled.total).toBe(250);
  });

  it("the same plan gives the same schedule", () => {
    const scene = plan("abcdefg".split(""), "gfedcba".split(""), { how: "mixed", seed: 3 });
    const timing = ({ ops, total, tailEnd, rate }: Schedule): unknown => ({ ops, total, tailEnd, rate });
    expect(timing(schedule(scene))).toEqual(timing(schedule(scene)));
  });
});

describe("slotModel() and route()", () => {
  it("lays places out as 2 · 1 · 3 · 4 · 5 with blocks 2, 3, 1 high and the ground at 0", () => {
    const model = slotModel(5);
    expect(model.order).toEqual([2, 1, 3, 4, 5]);
    expect(model.slotOf.slice(1)).toEqual([1, 0, 2, 3, 4]);
    expect(model.level).toEqual([2, 3, 1, 0, 0]);
    expect([model.lo, model.hi]).toEqual([-1.25, 5.25]);
    expect(model.lvl(-1)).toBe(0);
    expect(model.side(0)).toBe(-1);
    expect(model.side(3)).toBe(1);
    expect(model.inside(-9)).toBeCloseTo(-0.78);
    expect(model.door()).toBeLessThan(model.hi);
    expect(model.edge()).toBeGreaterThan(model.lo);
  });

  it("refuses a count of places that is not a whole number ≥ 1 (Infinity would never end its loop)", () => {
    for (const places of [Number.POSITIVE_INFINITY, Number.NaN, 0, -1, 2.5]) expect(() => slotModel(places), String(places)).toThrow(RangeError);
  });

  it("a stage with fewer places keeps only those", () => {
    expect(slotModel(1).order).toEqual([1]);
    expect(slotModel(2).order).toEqual([2, 1]);
    expect(slotModel(7).order).toEqual([2, 1, 3, 4, 5, 6, 7]);
  });

  it("shared places stand side by side on their rank's block (H-14): 1, 1, 3 · 1, 2, 2 · all level · level on the ground", () => {
    const firsts = slotModel(5, [1, 1, 3, 4, 5]);
    expect(firsts.order).toEqual([2, 1, 3, 4, 5]);
    expect(firsts.level).toEqual([3, 3, 1, 0, 0]);
    expect(firsts.groups).toEqual([{ rank: 1, first: 0, last: 1 }, { rank: 3, first: 2, last: 2 }, { rank: 4, first: 3, last: 3 }, { rank: 5, first: 4, last: 4 }]);
    expect(firsts.rankOf.slice(1)).toEqual([1, 1, 3, 4, 5]);
    const seconds = slotModel(5, [1, 2, 2, 4, 5]);
    expect(seconds.order).toEqual([2, 3, 1, 4, 5]);
    expect(seconds.level).toEqual([2, 2, 3, 0, 0]);
    expect(seconds.mid).toBe(2);
    const all = slotModel(12, Array.from({ length: 12 }, () => 1));
    expect(all.level).toEqual(Array.from({ length: 12 }, () => 3));
    expect(all.groups).toEqual([{ rank: 1, first: 0, last: 11 }]);
    expect(slotModel(5, [1, 2, 3, 4, 4]).groups.at(-1)).toEqual({ rank: 4, first: 3, last: 4 });
    // A route over a shared block is flat: no hop between two places of one rank.
    expect(route(firsts, 0, 1).map((segment) => segment.type)).toEqual(["walk"]);
  });

  it("ranksOf() keeps only ranks the standings can give; anything else is every place its own", () => {
    expect(ranksOf(4, [1, 1, 3, 3])).toEqual([1, 1, 3, 3]);
    expect(ranksOf(4, [1, 1])).toEqual([1, 1, 3, 4]);
    expect(ranksOf(3, [1, 3, 3])).toEqual([1, 2, 3]);
    expect(ranksOf(3, [2, 2, 3])).toEqual([1, 2, 3]);
    expect(ranksOf(2)).toEqual([1, 2]);
  });

  it("a scene whose steps play on shared blocks before the change schedules cleanly", () => {
    for (const next of perms(["a", "b", "c", "d", "e"])) {
      const scene = plan(["a", "b", "c", "d", "e"], next, { V: 5, how: "mixed", seed: next.length, ranks: { prev: [1, 1, 3, 3, 5] } });
      expect(problems(scene), next.join()).toEqual([]);
    }
  });

  it("walks flat and hops at every block edge with a height change", () => {
    const model = slotModel(5);
    expect(route(model, 4, 3)).toEqual([{ type: "walk", s0: 4, s1: 3, ms: T.walk }]);
    const climb = route(model, 3, 1);
    expect(climb.map((segment) => segment.type)).toEqual(["walk", "hop", "walk", "hop", "walk"]);
    expect(climb.flatMap((segment) => (segment.type === "hop" ? [segment.up] : []))).toEqual([true, true]);
    expect(route(model, 2, 2.01)).toEqual([]);
    expect(route(model, 4, 3, T.trudge)[0]?.ms).toBe(T.trudge);
  });
});

describe("mergeCaptions()", () => {
  const caption = (a: string): Caption => ({ key: "scene.getup", a });
  const at = (t: number, n: number, a: string): TimedCaption => ({ t, n, parts: [caption(a)] });

  it("keeps captions that are far enough apart, in time order", () => {
    expect(mergeCaptions([at(1000, 1, "b"), at(0, 0, "a")]).map((item) => item.t)).toEqual([0, 1000]);
  });

  it("moves one that comes at most T.captionLag too soon to the end of the dwell", () => {
    expect(mergeCaptions([at(0, 0, "a"), at(T.captionDwell - T.captionLag, 1, "b")]).map((item) => item.t)).toEqual([0, T.captionDwell]);
  });

  it("merges one that comes sooner into the caption on screen, at most two together; the next waits T.captionLag", () => {
    const merged = mergeCaptions([at(0, 0, "a"), at(100, 1, "b"), at(200, 2, "c")]);
    expect(merged.map((item) => [item.t, item.parts.map((part) => part.a).join()])).toEqual([[0, "a,b"], [200 + T.captionLag, "c"]]);
  });

  it("returns a new list and leaves its input as it was", () => {
    const input = [at(0, 0, "a"), at(100, 1, "b")];
    mergeCaptions(input);
    expect(input.map((item) => item.parts.length)).toEqual([1, 1]);
  });
});
