// The scene planner (heroes/director/planner.ts), checked by simulate(): the approved prototype's self-test
// ported (every order of 5 and 6 teams, seeded 7/8-team samples on 3–5 places, 600 seeded 7-team changes) in
// all three modes; the prototype's five presets give the steps it recorded; odd ids, bad input, the entrance
// and the scene seed. The prototype's own figures: 3420 cases, all passing.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type How, type Plan, type PlanOptions, type Step, plan, planEntrance, sceneSeed } from "../../src/heroes/director/planner.ts";
import { perms, rng, shuffled } from "./director-helpers.ts";
import { simulate } from "./simulate.ts";

const MODES: readonly How[] = ["push", "magic", "mixed"];

/** One line per step, as the prototype's recordings were written down. */
function describeStep(step: Step): string {
  switch (step.kind) {
    case "enter":
    case "travel":
      return `${step.kind} ${step.team}→${String(step.to)}`;
    case "takeover":
      return `takeover ${step.team} ${String(step.place)} ${step.victim} ${step.how}`;
    case "thrown":
      return `thrown ${step.team} ${String(step.from)}→${String(step.to)}`;
    case "land":
      return `land ${step.team} ${String(step.place)}${step.bumps === null ? "" : ` on ${step.bumps}`}`;
    case "bump":
      return `bump ${step.team} by ${step.by} ${String(step.place)} ${step.up ? "up" : "down"}`;
    case "getup":
      return `getup ${step.team}${step.angry ? " angry" : ""}${step.sulk ? " sulk" : ""}`;
    case "fist":
      return `fist ${step.team} at ${step.at}`;
    case "step-in":
      return `step-in ${step.team} ${String(step.place)}`;
    case "exit":
      return `exit ${step.team} ${String(step.from)} ${step.via}`;
    case "react":
      return `react ${step.team} ${step.anim}`;
    case "settle":
      return "settle";
  }
}

function steps(value: Plan): string {
  return value.steps.map(describeStep).join("; ");
}

/** Plans and simulates; returns the first problem, or null. */
function problem(prev: readonly string[], next: readonly string[], options: PlanOptions): string | null {
  const result = simulate(plan(prev, next, options));
  return result.ok ? null : `${prev.join()} → ${next.join()} ${JSON.stringify(options)}: ${result.errors[0] ?? ""}`;
}

describe("the prototype's self-test", () => {
  it("every order of 5 teams and of 6 teams (one off the stage), all three modes: 2520 plans simulate", () => {
    const five = ["a", "b", "c", "d", "e"];
    const six = [...five, "f"];
    const failures: string[] = [];
    let cases = 0;
    MODES.forEach((how, seed) => {
      for (const next of [...perms(five).map((order) => [five, order]), ...perms(six).map((order) => [six, order])]) {
        cases++;
        const found = problem(next[0] ?? [], next[1] ?? [], { V: 5, how, seed });
        if (found !== null) failures.push(found);
      }
    });
    expect(cases).toBe(2520);
    expect(failures.slice(0, 3)).toEqual([]);
  });

  it("300 seeded changes of 7 and 8 teams on 3–5 places and 600 seeded 7-team changes on 5 places simulate", () => {
    const failures: string[] = [];
    const random = rng(2026);
    for (let index = 0; index < 300; index++) {
      const base = "abcdefgh".slice(0, index % 2 === 1 ? 7 : 8).split("");
      const found = problem(shuffled(base, random), shuffled(base, random), { V: 3 + (index % 3), how: MODES[index % 3] ?? "push", seed: index });
      if (found !== null) failures.push(found);
    }
    const seven = "abcdefg".split("");
    const random7 = rng(7);
    for (let index = 0; index < 600; index++) {
      const found = problem(seven, shuffled(seven, random7), { V: 5, how: MODES[index % 3] ?? "push", seed: index });
      if (found !== null) failures.push(found);
    }
    expect(failures.slice(0, 3)).toEqual([]);
  });

  it("any change of 1–12 teams on 1–7 places, any mode and seed, simulates", () => {
    const change = fc
      .integer({ min: 1, max: 12 })
      .chain((size) => {
        const ids = Array.from({ length: size }, (_, index) => `t${String(index)}`);
        return fc.tuple(fc.shuffledSubarray(ids, { minLength: size }), fc.shuffledSubarray(ids, { minLength: size }));
      });
    fc.assert(
      fc.property(change, fc.integer({ min: 1, max: 7 }), fc.constantFrom(...MODES), fc.integer(), ([prev, next], places, how, seed) => {
        expect(simulate(plan(prev, next, { V: places, how, seed })).errors).toEqual([]);
      }),
    );
  });
});

describe("the prototype's presets (7 teams, 5 places, scores 15 12 10 8 6 4 2)", () => {
  const start = ["wiz", "nerd", "grump", "goof", "alien", "duck", "uni"];
  const ranked = (gains: Readonly<Record<string, number>>): string[] => {
    const points = new Map(start.map((id, index) => [id, [15, 12, 10, 8, 6, 4, 2][index] ?? 0]));
    for (const [id, gain] of Object.entries(gains)) points.set(id, (points.get(id) ?? 0) + gain);
    return [...start].sort((a, b) => (points.get(b) ?? 0) - (points.get(a) ?? 0) || start.indexOf(a) - start.indexOf(b));
  };
  const random = rng(172);
  const shuffle = Object.fromEntries(start.map((id) => [id, Math.floor(random() * 12)]));
  const presets: readonly { name: string; gains: Readonly<Record<string, number>>; how: How; next: string; steps: string }[] = [
    { name: "swap12", gains: { nerd: 4 }, how: "push", next: "nerd,wiz,grump,goof,alien,duck,uni", steps: "travel nerd→1; takeover nerd 1 wiz push; thrown wiz 1→2; land wiz 2; getup wiz; react grump clap; react goof clap; react alien clap; settle" },
    { name: "magic31", gains: { grump: 6 }, how: "magic", next: "grump,wiz,nerd,goof,alien,duck,uni", steps: "takeover grump 1 wiz magic; thrown wiz 1→2; land wiz 2 on nerd; bump nerd by wiz 2 down; getup wiz; thrown nerd 2→3; land nerd 3; getup nerd; react goof clap; react alien clap; settle" },
    { name: "intoTop3", gains: { goof: 3 }, how: "push", next: "wiz,nerd,goof,grump,alien,duck,uni", steps: "travel goof→3; takeover goof 3 grump push; thrown grump 3→4; land grump 4; getup grump sulk; react wiz clap; react nerd clap; react alien clap; settle" },
    { name: "dropOut", gains: { duck: 3 }, how: "push", next: "wiz,nerd,grump,goof,duck,alien,uni", steps: "enter duck→5; travel duck→5; takeover duck 5 alien push; thrown alien 5→off; exit alien 5 air; react wiz clap; react nerd clap; react grump clap; react goof clap; settle" },
    { name: "shuffle", gains: shuffle, how: "push", next: "grump,wiz,goof,nerd,duck,alien,uni", steps: "travel grump→1; takeover grump 1 wiz push; thrown wiz 1→2; land wiz 2 on nerd; bump nerd by wiz 2 down; getup wiz; thrown nerd 2→4; land nerd 4 on goof; bump goof by nerd 4 up; getup nerd sulk; getup goof angry; fist goof at nerd; step-in goof 3; enter duck→5; travel duck→5; takeover duck 5 alien push; thrown alien 5→off; exit alien 5 air; settle" },
  ];

  it.each(presets)("$name gives the recorded steps", ({ gains, how, next, steps: recorded }) => {
    const order = ranked(gains);
    expect(order.join()).toBe(next);
    const scene = plan(start, order, { V: 5, how });
    expect(steps(scene)).toBe(recorded);
    expect(simulate(scene).ok).toBe(true);
  });
});

describe("plan()", () => {
  it("keeps ids that are names of Object's own members as plain keys", () => {
    for (const ids of [["__proto__", "constructor", "toString", "a"], ["constructor", "__proto__", "hasOwnProperty", "valueOf", "b", "c"]]) {
      for (const how of MODES) {
        expect(simulate(plan(ids, [...ids].reverse(), { V: 5, how })).errors).toEqual([]);
        expect(simulate(plan(ids, [...ids.slice(1), ids[0] ?? ""], { V: 3, how })).errors).toEqual([]);
      }
    }
  });

  it("an unchanged order: the teams on the stage only clap, the rest of the steps is the settle", () => {
    const ids = ["a", "b", "c", "d", "e", "f", "g"];
    expect(steps(plan(ids, ids))).toBe("react a clap; react b clap; react c clap; react d clap; react e clap; settle");
  });

  it("a bystander somebody jumped over claps sourly", () => {
    expect(steps(plan(["a", "b", "c", "d"], ["d", "b", "c", "a"], { V: 5 }))).toContain("react b clap-grumpy");
  });

  it("no teams: only the settle", () => {
    expect(steps(plan([], []))).toBe("settle");
  });

  it("places default to 5; 0, not a number or not finite counts as 5; below 0 → 1, above 12 → 12; fractions round down", () => {
    expect(plan(["a"], ["a"]).V).toBe(5);
    expect(plan(["a"], ["a"], { V: 0 }).V).toBe(5);
    expect(plan(["a"], ["a"], { V: 0.5 }).V).toBe(5);
    expect(plan(["a"], ["a"], { V: Number.NaN }).V).toBe(5);
    expect(plan(["a"], ["a"], { V: Number.POSITIVE_INFINITY }).V).toBe(5);
    expect(plan(["a"], ["a"], { V: Number.NEGATIVE_INFINITY }).V).toBe(5);
    expect(plan(["a"], ["a"], { V: -3 }).V).toBe(1);
    expect(plan(["a"], ["a"], { V: 3.9 }).V).toBe(3);
    expect(plan(["a"], ["a"], { V: 99 }).V).toBe(12);
    expect(planEntrance(["a"], Number.POSITIVE_INFINITY).V).toBe(5);
    expect(planEntrance(["a"], 1e9).V).toBe(12);
  });

  it("refuses a repeated id or lists that do not hold the same teams", () => {
    expect(() => plan(["a", "a"], ["a", "a"])).toThrow("duplicate team id");
    expect(() => plan(["a", "b"], ["a", "c"])).toThrow("the same teams");
    expect(() => plan(["a", "b"], ["a"])).toThrow("the same teams");
  });

  it("mixed alternates push and magic from the seed: an even seed starts with a push, an odd one with magic", () => {
    const hows = (seed: number): string[] => plan(["a", "b", "c", "d"], ["d", "c", "b", "a"], { how: "mixed", seed }).steps.flatMap((step) => (step.kind === "takeover" ? [step.how] : []));
    expect(hows(0)).toEqual(["push", "magic"]);
    expect(hows(1)).toEqual(["magic", "push"]);
    expect(hows(2)).toEqual(hows(0));
  });

  it("copies its inputs: a later change to them does not reach the plan", () => {
    const prev = ["a", "b"];
    const scene = plan(prev, ["b", "a"]);
    prev.reverse();
    expect(scene.prev).toEqual(["a", "b"]);
  });
});

describe("simulate()", () => {
  it("finds a plan that does not end in the new order", () => {
    const scene = plan(["a", "b", "c"], ["b", "a", "c"]);
    const broken: Plan = { ...scene, steps: scene.steps.filter((step) => step.kind !== "land") };
    const result = simulate(broken);
    expect(result.ok).toBe(false);
    expect(result.errors).toContain("a ends at air, expected 2");
  });

  it("finds a takeover of a place its victim does not hold, and a team that does not move", () => {
    const scene = plan(["a", "b", "c"], ["b", "a", "c"]);
    const steps: Step[] = scene.steps.map((step) => (step.kind === "takeover" ? { ...step, victim: "c" } : step));
    steps.unshift({ kind: "travel", team: "c", to: 3, cycle: 0 });
    const errors = simulate({ ...scene, steps }).errors;
    expect(errors).toContain("#0 travel c: refers to a team that does not move");
    expect(errors.some((error) => error.includes("is held by a, not c"))).toBe(true);
  });
});

describe("planEntrance()", () => {
  it("walks the teams in from place 5 up to the leader, each through the door into its place", () => {
    const scene = planEntrance(["a", "b", "c", "d", "e", "f", "g"]);
    expect(steps(scene)).toBe("enter e→5; step-in e 5; enter d→4; step-in d 4; enter c→3; step-in c 3; enter b→2; step-in b 2; enter a→1; step-in a 1; settle");
    expect(scene.entrance).toBe(true);
    expect(simulate(scene).errors).toEqual([]);
  });

  it("simulates for 0–12 teams on 1–7 places", () => {
    for (let size = 0; size <= 12; size++) {
      for (let V = 1; V <= 7; V++) {
        const ids = Array.from({ length: size }, (_, index) => `t${String(index)}`);
        expect(simulate(planEntrance(ids, V)).errors).toEqual([]);
      }
    }
  });

  it("refuses a repeated id", () => {
    expect(() => planEntrance(["a", "a"])).toThrow("duplicate team id");
  });
});

describe("sceneSeed()", () => {
  /** FNV-1a 32 in BigInt, apart from the code under test (its known values: "a" → e40c292c, "foobar" → bf9cf968). */
  function fnv1a(text: string): number {
    let hash = 0x811c9dc5n;
    for (const char of text) hash = ((hash ^ BigInt(char.charCodeAt(0))) * 0x01000193n) & 0xffffffffn;
    return Number(hash);
  }

  it("is FNV-1a of round|prev|next: stable, unsigned, and changes with each part", () => {
    expect(fnv1a("a")).toBe(0xe40c292c);
    expect(fnv1a("foobar")).toBe(0xbf9cf968);
    expect(sceneSeed("", [], [])).toBe(0x5558edc5);
    expect(sceneSeed("r1", ["a", "b"], ["b", "a"])).toBe(fnv1a("r1|a,b|b,a"));
    expect(sceneSeed("Runde 2", ["Ш", "é"], ["é", "Ш"])).toBe(fnv1a("Runde 2|Ш,é|é,Ш"));
    expect(sceneSeed("r1", ["a", "b"], ["b", "a"])).toBe(sceneSeed("r1", ["a", "b"], ["b", "a"]));
    const seeds = new Set([sceneSeed("r1", ["a", "b"], ["b", "a"]), sceneSeed("r2", ["a", "b"], ["b", "a"]), sceneSeed("r1", ["b", "a"], ["a", "b"])]);
    expect(seeds.size).toBe(3);
    for (const seed of seeds) expect(seed).toBeGreaterThanOrEqual(0);
  });

  it("the same round and change give the same scene; over many rounds both push and magic open the scene", () => {
    const prev = ["owls", "foxes", "bears", "moles"];
    const next = ["foxes", "owls", "bears", "moles"];
    const first = new Set<string>();
    for (let round = 0; round < 40; round++) {
      const seed = sceneSeed(`round-${String(round)}`, prev, next);
      const scene = plan(prev, next, { how: "mixed", seed });
      expect(plan(prev, next, { how: "mixed", seed })).toEqual(scene);
      const takeover = scene.steps.find((step) => step.kind === "takeover");
      if (takeover !== undefined) first.add(takeover.how);
    }
    expect([...first].sort()).toEqual(["magic", "push"]);
  });
});
