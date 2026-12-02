// The /mascots playground (brief M-01): its fake game plays each scene from the right screens and scores, and its
// lists come from the registry. "Try a new mascot" is tested in scripts/mascot-try.test.ts (it needs the stylesheets'
// text, which Vitest leaves empty for a `?raw` import).
import { describe, expect, it } from "vitest";
import { MASCOTS, type GameState, type HeroId } from "@simeonts/quizzard-quiz-player/lab";
import { ANIMATIONS, HEROES, sceneSeed } from "@simeonts/quizzard-quiz-player/heroes-lab";
import { SCENES, labFile, labTeams, orderOf, sceneGames, swapRound, type SceneId } from "../src/play/mascots/fake-game.ts";

const nameOf = (hero: HeroId): string => MASCOTS.find((mascot) => mascot.id === hero)?.name ?? hero;
const teamsOf = (count: number): ReturnType<typeof labTeams> => labTeams(Array.from({ length: count }, (_, index) => ({ hero: MASCOTS[index % MASCOTS.length]?.id ?? "wizard", colour: index })), nameOf);
const screenOf = (state: GameState): string => {
  const screen = state.screens[state.index];
  return `${screen?.screen ?? ""}${screen?.roundId === undefined ? "" : `:${screen.roundId}`}`;
};
const totals = (state: GameState): Record<string, number> => Object.fromEntries(state.teams.map((team) => [team.id, Object.values(state.scores).reduce((sum, round) => sum + (round[team.id] ?? 0), 0)]));

describe("the fake game", () => {
  it("is a quiz of six one-question rounds and a closest-number tiebreak", () => {
    const file = labFile();
    expect(file.quiz.rounds.map((round) => round.id)).toEqual(["r1", "r2", "r3", "r4", "r5", "r6", "tb"]);
    expect(file.quiz.rounds.at(-1)?.kind).toBe("tiebreak");
  });

  it("names teams after their heroes, a hero picked twice with a number", () => {
    const teams = labTeams([{ hero: "stichy", colour: 0 }, { hero: "duck", colour: 1 }, { hero: "stichy", colour: 2 }], nameOf);
    expect(teams.map((team) => `${team.id} ${team.name} ${String(team.colour)}`)).toEqual(["t1 Stichy 0", "t2 Farty 1", "t3 Stichy 2 2"]);
  });

  it.each([2, 3, 4, 7, 12])("plays every scene with %i teams from the screen before it, the heroes on", (count) => {
    const teams = teamsOf(count);
    const expected: Record<SceneId, string> = { entrance: "board:r1", push: "board:", magic: "board:", level: "board:r2", tie: "tie", ceremony: "final", march: "shootout:tb" };
    for (const { id } of SCENES) {
      const { before, after } = sceneGames(id, teams, sceneSeed);
      expect(screenOf(after)).toContain(expected[id]);
      expect(before.index).not.toBe(after.index);
      expect(after.heroes).toBe(true);
      expect(after.teams).toBe(teams);
    }
  });

  it("swaps neighbours on the swap scenes and brings two teams level on the level, tie and march scenes", () => {
    const teams = teamsOf(4);
    const swapped = sceneGames("push", teams, sceneSeed).after;
    expect(orderOf(teams, totals(swapped))).toEqual(["t2", "t1", "t4", "t3"]);
    for (const id of ["level", "tie", "march"] as const) {
      const points = totals(sceneGames(id, teams, sceneSeed).after);
      expect(points["t1"]).toBe(points["t2"]);
    }
    expect(new Set(Object.values(totals(sceneGames("ceremony", teams, sceneSeed).after))).size).toBe(4);
  });

  it("seeds the swap so its first takeover is a push (even seed) or magic (odd seed)", () => {
    for (const count of [2, 3, 4, 5, 12]) {
      const teams = teamsOf(count);
      for (const first of ["push", "magic"] as const) {
        const round = swapRound(teams, first, sceneSeed);
        const before = sceneGames(first, teams, sceneSeed).after;
        const prev = teams.map((team) => team.id);
        const next = orderOf(teams, totals(before));
        expect(sceneSeed(round, prev, next) % 2, `${String(count)} teams, ${first}`).toBe(first === "magic" ? 1 : 0);
      }
    }
  });
});

describe("registry-driven lists", () => {
  it("every registered mascot has its drawing, and the rig lists every animation the page offers", () => {
    for (const mascot of MASCOTS) expect(HEROES[mascot.id].art.startsWith("<svg")).toBe(true);
    expect(Object.keys(ANIMATIONS)).toContain("shake-fist");
    expect(Object.keys(ANIMATIONS).length).toBeGreaterThanOrEqual(17);
  });
});
