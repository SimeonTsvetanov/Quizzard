// What the board's hero stage plays (heroes/scenes/board-plan.ts): a row before any points, an entrance for the first
// points, the change from the order before the round (ties in entry order, as the standings order them), the standings
// scene for an unchanged order, nothing for a round without points; the same scene for the same game on every window;
// and the line the stage reads out.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { standings } from "../../src/game/scores.ts";
import type { GameState } from "../../src/game/state.ts";
import type { HeroStanding, HeroTeam } from "../../src/hero-types.ts";
import { schedule } from "../../src/heroes/director/schedule.ts";
import { simulate } from "./simulate.ts";
import { BOARD_PLACES, boardAnnouncement, boardPlaces, boardScene, orderBefore, ranksOfPoints } from "../../src/heroes/scenes/board-plan.ts";
import { newGame } from "../helpers.ts";

const TEAMS: HeroTeam[] = ["Owls", "Foxes", "Bears", "Moles", "Cats", "Dogs"].map((name, index) => ({ id: `t${String(index + 1)}`, name }));

/** Standings lines from totals before and gains of the round, best first (ties keep entry order). */
function lines(before: readonly number[], gained: readonly number[], teams: readonly HeroTeam[] = TEAMS): HeroStanding[] {
  const rows = teams.map((team, index) => ({ team, gained: gained[index] ?? 0, total: (before[index] ?? 0) + (gained[index] ?? 0) }));
  const sorted = [...rows].sort((a, b) => b.total - a.total);
  return sorted.map((row) => ({ ...row, rank: sorted.findIndex((other) => other.total === row.total) + 1 }));
}

const ids = (list: readonly HeroStanding[]): string[] => list.map((line) => line.team.id);

describe("boardScene", () => {
  it("no points at all → the teams in a row, in the order they were entered", () => {
    expect(boardScene(TEAMS, lines([], []), "r1")).toEqual({ kind: "row", order: ["t1", "t2", "t3", "t4", "t5", "t6"] });
  });

  it("the first points → an entrance of the best five, the leader last", () => {
    const scene = boardScene(TEAMS, lines([], [1, 3, 0, 2, 0, 0]), "r1");
    expect(scene.kind).toBe("entrance");
    if (scene.kind !== "entrance") return;
    expect(scene.plan.entrance).toBe(true);
    expect(scene.plan.V).toBe(BOARD_PLACES);
    expect(scene.plan.next).toEqual(["t2", "t4", "t1", "t3", "t5", "t6"]);
    expect(scene.plan.steps.filter((step) => step.kind === "enter").map((step) => step.team)).toEqual(["t5", "t3", "t1", "t4", "t2"]);
    expect(simulate(scene.plan).ok).toBe(true);
  });

  it("a round without a single point after earlier points → the end state, no scene", () => {
    expect(boardScene(TEAMS, lines([3, 2, 1, 0, 0, 0], []), "r2")).toEqual({ kind: "rest", order: ["t1", "t2", "t3", "t4", "t5", "t6"], ranks: [1, 2, 3, 4, 4, 4] });
  });

  it("an unchanged order → the standings scene: everybody on the stage applauds", () => {
    const scene = boardScene(TEAMS, lines([5, 4, 3, 2, 1, 0], [1, 1, 0, 0, 0, 0]), "r2");
    expect(scene.kind).toBe("standings");
    if (scene.kind !== "standings") return;
    expect(scene.plan.prev).toEqual(scene.plan.next);
    expect(scene.plan.steps.filter((step) => step.kind === "react")).toHaveLength(5);
    expect(simulate(scene.plan).ok).toBe(true);
  });

  it("a change → the plan from the order before the round to the order after it, mixed by the round's seed", () => {
    const scene = boardScene(TEAMS, lines([3, 2, 1, 0, 0, 0], [0, 0, 0, 5, 0, 0]), "r2");
    expect(scene.kind).toBe("change");
    if (scene.kind !== "change") return;
    expect(scene.plan.prev).toEqual(["t1", "t2", "t3", "t4", "t5", "t6"]);
    expect(scene.plan.next).toEqual(["t4", "t1", "t2", "t3", "t5", "t6"]);
    expect(scene.plan.how).toBe("mixed");
    expect(simulate(scene.plan).ok).toBe(true);
    // The same game gives the same scene (host and audience); another round may mix it otherwise.
    expect(boardScene(TEAMS, lines([3, 2, 1, 0, 0, 0], [0, 0, 0, 5, 0, 0]), "r2")).toEqual(scene);
  });

  it("over many rounds both push and magic take places", () => {
    const kinds = new Set<string>();
    for (let round = 0; round < 40; round += 1) {
      const scene = boardScene(TEAMS, lines([3, 2, 1, 0, 0, 0], [0, 0, 0, 5, 0, 0]), `round-${String(round)}`);
      if (scene.kind !== "change") continue;
      for (const step of scene.plan.steps) if (step.kind === "takeover") kinds.add(step.how);
    }
    expect([...kinds].sort()).toEqual(["magic", "push"]);
  });

  it("fewer teams than places → one place per team", () => {
    const two = TEAMS.slice(0, 2);
    const scene = boardScene(two, lines([1, 0], [0, 2], two), "r2");
    expect(scene.kind).toBe("change");
    if (scene.kind === "change") expect(scene.plan.V).toBe(2);
    expect(boardPlaces(12)).toBe(BOARD_PLACES);
    expect(boardPlaces(3)).toBe(3);
  });

  it("teams level with place 5 on a podium place all stand on the stage; level on a ground mark they stay in the list", () => {
    expect(boardPlaces(8, [1, 1, 1, 1, 1, 1, 7, 7])).toBe(6);
    expect(boardPlaces(12, Array.from({ length: 12 }, () => 1))).toBe(12);
    expect(boardPlaces(8, [1, 2, 3, 3, 3, 3, 3, 8])).toBe(7);
    expect(boardPlaces(8, [1, 2, 3, 4, 4, 4, 4, 8])).toBe(BOARD_PLACES);
    expect(boardPlaces(8, [1, 2, 3, 4, 5, 6, 7, 8], [1, 1, 1, 1, 1, 1, 7, 8])).toBe(6); // before or after the round
    const twelve = Array.from({ length: 12 }, (_unused, index) => ({ id: `t${String(index + 1)}`, name: `Team ${String(index + 1)}` }));
    const scene = boardScene(twelve, lines(Array.from({ length: 12 }, () => 1), Array.from({ length: 12 }, () => 1), twelve), "r2");
    expect(scene.kind === "standings" ? scene.plan.V : 0).toBe(12);
    const sixOnFirst = boardScene(twelve, lines([6, 5, 4, 3, 2, 1], [0, 1, 2, 3, 4, 5], twelve), "r2");
    expect(sixOnFirst.kind === "standings" ? sixOnFirst.plan.V : 0).toBe(6);
  });
});

describe("shared places (H-14)", () => {
  it("ranksOfPoints() ranks level points alike and skips the next (competition ranking)", () => {
    expect(ranksOfPoints([10, 10, 7, 7, 7, 2])).toEqual([1, 1, 3, 3, 3, 6]);
    expect(ranksOfPoints([5])).toEqual([1]);
    expect(ranksOfPoints([])).toEqual([]);
  });

  it("a team that draws level with the leader joins it on block 1 without a fight: the standings scene, then the regroup", () => {
    const scene = boardScene(TEAMS, lines([5, 4, 3, 2, 1, 0], [0, 1, 0, 0, 0, 0]), "r2");
    expect(scene.kind).toBe("standings");
    if (scene.kind !== "standings") return;
    expect(scene.plan.next).toEqual(["t1", "t2", "t3", "t4", "t5", "t6"]);
    expect(scene.plan.ranks).toEqual({ prev: [1, 2, 3, 4, 5, 6], next: [1, 1, 3, 4, 5, 6] });
    expect(scene.plan.steps.some((step) => step.kind === "takeover")).toBe(false);
  });

  it("the ranks before the round come from the totals before it; the entrance and the rest show the ranks after", () => {
    const change = boardScene(TEAMS, lines([3, 3, 1, 0, 0, 0], [0, 0, 4, 0, 0, 0]), "r2");
    expect(change.kind).toBe("change");
    if (change.kind === "change") expect(change.plan.ranks).toEqual({ prev: [1, 1, 3, 4, 4, 4], next: [1, 2, 2, 4, 4, 4] });
    const entrance = boardScene(TEAMS, lines([], [2, 2, 2, 0, 0, 0]), "r1");
    expect(entrance.kind).toBe("entrance");
    if (entrance.kind === "entrance") expect(entrance.plan.ranks.next).toEqual([1, 1, 1, 4, 4, 4]);
  });
});

describe("the captions name the places the list shows (C-07)", () => {
  it("level teams: the example of the audit (two level on 1st, no caption says 2nd) and any standings", () => {
    const named = (teams: readonly HeroTeam[], list: readonly HeroStanding[]): [string, string, number][] => {
      const scene = boardScene(teams, list, "r1");
      if (!("plan" in scene)) return [];
      return schedule(scene.plan).ops.flatMap((op) => (op.op === "say" ? op.parts.flatMap((caption) => ("place" in caption ? [[caption.key, caption.a, caption.place] as [string, string, number]] : [])) : []));
    };
    const rankOf = (list: readonly HeroStanding[], id: string): number => list.find((line) => line.team.id === id)?.rank ?? 0;
    const example = lines([0, 1, 0], [0, 0, 1], TEAMS.slice(0, 3));
    expect(named(TEAMS.slice(0, 3), example).length).toBeGreaterThan(0);
    const points = fc.array(fc.integer({ min: 0, max: 3 }), { minLength: 6, maxLength: 6 });
    fc.assert(fc.property(fc.integer({ min: 2, max: 6 }), points, points, (count, before, gained) => {
      const teams = TEAMS.slice(0, count);
      const list = lines(before, gained, teams);
      for (const [key, team, place] of named(teams, list)) expect([key, team, place]).toEqual([key, team, rankOf(list, team)]);
    }), { numRuns: 300 });
  });
});

describe("orderBefore", () => {
  it("orders by the totals before the round; level teams keep the order they were entered in", () => {
    expect(orderBefore(TEAMS, lines([1, 3, 1, 0, 3, 0], [9, 0, 0, 0, 0, 0]))).toEqual(["t2", "t5", "t1", "t3", "t4", "t6"]);
  });

  it("agrees with the game's own standings of the round before", () => {
    const game = newGame([1, 1, 1], 5);
    const [r1 = "", r2 = "", r3 = ""] = game.screens.flatMap((screen) => (screen.screen === "board" && screen.roundId !== undefined ? [screen.roundId] : []));
    const [a = "", b = "", c = "", d = "", e = ""] = game.teams.map((team) => team.id);
    const state: GameState = { ...game, scores: { [r1]: { [a]: 2, [c]: 2, [d]: 1 }, [r2]: { [b]: 4, [e]: 1 }, [r3]: { [e]: 6 } } };
    expect(ids(standings(state, r2))).toEqual([b, a, c, d, e]);
    expect(orderBefore(state.teams, standings(state, r3))).toEqual(ids(standings(state, r2)));
    expect(orderBefore(state.teams, standings(state, r2))).toEqual(ids(standings(state, r1)));
  });
});

describe("boardAnnouncement", () => {
  it("reads the podium after the round, with shared places", () => {
    expect(boardAnnouncement("en", lines([], [3, 3, 1, 0, 0, 0]), "History")).toBe("After History: 1. Owls, 1. Foxes, 3. Bears");
  });

  it("quotes the names in Bulgarian", () => {
    expect(boardAnnouncement("bg", lines([], [3, 2, 1, 0, 0, 0]), "История")).toBe("След История: 1. „Owls“, 2. „Foxes“, 3. „Bears“");
  });

  it("names three of the podium and counts the other teams that share a podium place", () => {
    const six = lines([], [2, 2, 2, 2, 2, 2]);
    expect(boardAnnouncement("en", six, "History")).toBe("After History: 1. Owls, 1. Foxes, 1. Bears, +3 more");
    expect(boardAnnouncement("bg", six, "История")).toBe("След История: 1. „Owls“, 1. „Foxes“, 1. „Bears“, и още 3");
    expect(boardAnnouncement("en", lines([], [3, 2, 1, 1, 0, 0]), "History")).toBe("After History: 1. Owls, 2. Foxes, 3. Bears, +1 more");
  });

  it("says Standings without a round, and names fewer places with fewer teams", () => {
    expect(boardAnnouncement("en", lines([], [1, 2], TEAMS.slice(0, 2)), undefined)).toBe("Standings: 1. Foxes, 2. Owls");
  });
});

describe("boardScene, any standings", () => {
  it("never throws; a scene to play ends in the standings' order (level teams in their order before the round, H-14) and simulates cleanly", () => {
    const game = fc.integer({ min: 2, max: 12 }).chain((count) => fc.record({
      before: fc.array(fc.integer({ min: 0, max: 20 }), { minLength: count, maxLength: count }),
      gained: fc.array(fc.integer({ min: 0, max: 10 }), { minLength: count, maxLength: count }),
      round: fc.string({ maxLength: 8 }),
    }));
    fc.assert(fc.property(game, ({ before, gained, round }) => {
      const teams = before.map((_points, index): HeroTeam => ({ id: `t${String(index)}`, name: `Team ${String(index)}` }));
      const standing = lines(before, gained, teams);
      const scene = boardScene(teams, standing, round);
      expect([...orderBefore(teams, standing)].sort()).toEqual(teams.map((team) => team.id).sort());
      if (scene.kind === "row" || scene.kind === "rest") return;
      // Each place keeps the standings' rank; among level teams nobody overtakes: their order before the round.
      expect(scene.plan.ranks.next).toEqual(standing.map((line) => line.rank));
      const rankOf = new Map(standing.map((line) => [line.team.id, line.rank]));
      expect(scene.plan.next.map((id) => rankOf.get(id))).toEqual(standing.map((line) => line.rank));
      const prev = scene.plan.prev;
      scene.plan.next.forEach((id, index) => {
        const after = scene.plan.next[index + 1];
        if (after !== undefined && rankOf.get(after) === rankOf.get(id)) expect(prev.indexOf(id)).toBeLessThan(prev.indexOf(after));
      });
      expect(simulate(scene.plan).errors).toEqual([]);
    }));
  });
});
