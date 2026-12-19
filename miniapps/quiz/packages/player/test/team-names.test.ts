// Default team names with the heroes on (game/team-names.ts, DECISIONS 2026-11-30): a hero's name, numbered with
// the lowest free number; a name the host never typed follows the team's hero, a typed one never changes.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createGame } from "../src/game/create.ts";
import { restore, toSaved } from "../src/game/save.ts";
import type { GameState } from "../src/game/state.ts";
import { step } from "../src/game/step.ts";
import { heroTeamName, isHeroName } from "../src/game/team-names.ts";
import { HERO_IDS } from "../src/mascots.ts";
import { deepFreeze, quizFile } from "./helpers.ts";

/** A frozen new game of `count` teams, the heroes on, whose cast is the draw's first candidates: Quizmage, B1, Resident, Farty … */
const heroGame = (count = 4): GameState => deepFreeze(createGame(quizFile([1], count), { teamName: (n) => `Team ${String(n)}`, random: () => 0, heroes: true }));

const names = (state: GameState): string[] => state.teams.map((team) => team.name);

describe("heroTeamName and isHeroName", () => {
  it("gives the hero's name, then the lowest free number from 2", () => {
    expect(heroTeamName("banana-nerd", [])).toBe("B1");
    expect(heroTeamName("banana-nerd", ["B1"])).toBe("B1 (2)");
    expect(heroTeamName("banana-nerd", ["B1", "B1 (2)", "B1 (4)"])).toBe("B1 (3)");
    expect(heroTeamName("banana-nerd", ["B1 (2)"])).toBe("B1");
    expect(heroTeamName("wizard", ["Farty"])).toBe("Quizmage");
  });

  it("tells a hero's default names from typed ones", () => {
    for (const name of ["B1", "B1 (2)", "B1 (10)"]) expect(isHeroName(name, "banana-nerd"), name).toBe(true);
    for (const name of ["B1 (1)", "B1 (0)", "B1 (02)", "B1(2)", "B10", "B1 (2) ", "b1", "B2", "Team 1", ""]) expect(isHeroName(name, "banana-nerd"), name).toBe(false);
    expect(isHeroName("Farty", "wizard")).toBe(false);
  });

  it("every name it gives is one of the hero's default names and none of the others", () => {
    fc.assert(fc.property(fc.constantFrom(...HERO_IDS), fc.array(fc.string({ maxLength: 16 }), { maxLength: 14 }), (hero, others) => {
      const name = heroTeamName(hero, others);
      expect(isHeroName(name, hero)).toBe(true);
      expect(others).not.toContain(name);
    }));
  });
});

describe("names follow heroes until typed", () => {
  it("a new hero renames a team whose name is still its hero's", () => {
    const game = step(heroGame(), { type: "setHero", teamId: "t3", hero: "unicorn" });
    expect(names(game)).toEqual(["Quizmage", "B1", "Horny", "Farty"]);
  });

  it("a hero another team has is refused; a pair from a game saved before 2026-12-18 parts with each its own name", () => {
    const fresh = heroGame();
    expect(step(fresh, { type: "setHero", teamId: "t3", hero: "banana-nerd" })).toBe(fresh);
    // Saved when two teams could share B1: the second is "B1 (2)". Either may move to a free hero; its name follows.
    let game: GameState = deepFreeze({ ...fresh, teams: fresh.teams.map((team) => (team.id === "t3" ? { ...team, hero: "banana-nerd" as const, name: "B1 (2)" } : team)) });
    game = step(game, { type: "setHero", teamId: "t2", hero: "unicorn" });
    expect(names(game)).toEqual(["Quizmage", "Horny", "B1 (2)", "Farty"]);
    game = step(game, { type: "setHero", teamId: "t3", hero: "alien" });
    expect(names(game)).toEqual(["Quizmage", "Horny", "Resident", "Farty"]);
  });

  it("never touches a typed name, nor an old \"Team 1\" one", () => {
    let game = step(heroGame(), { type: "setTeamName", teamId: "t1", name: "Owls" });
    game = step(game, { type: "setHero", teamId: "t1", hero: "unicorn" });
    expect(game.teams[0]).toMatchObject({ name: "Owls", hero: "unicorn" });
    const plain = deepFreeze(createGame(quizFile([1], 2), { teamName: (n) => `Team ${String(n)}` }));
    expect(step(plain, { type: "setHero", teamId: "t1", hero: "duck" }).teams[0]).toMatchObject({ name: "Team 1", hero: "duck" });
  });

  it("with thirteen teams every hero is in play: no change of hero is taken, whoever asks for whichever", () => {
    const full = heroGame(13);
    expect(new Set(full.teams.map((team) => team.hero))).toEqual(new Set(HERO_IDS));
    for (const team of full.teams) for (const hero of HERO_IDS) expect(step(full, { type: "setHero", teamId: team.id, hero }).teams.map((one) => one.hero)).toEqual(full.teams.map((one) => one.hero));
  });

  it("with twelve teams no run of hero changes ever gives two teams one hero (Moni 2026-12-18), and names stay unique", () => {
    const teamIds = Array.from({ length: 12 }, (_, index) => `t${String(index + 1)}`);
    fc.assert(fc.property(fc.array(fc.record({ teamId: fc.constantFrom(...teamIds), hero: fc.constantFrom(...HERO_IDS) }), { maxLength: 40 }), (moves) => {
      const game = moves.reduce((now, move) => step(now, { type: "setHero", ...move }), heroGame(12));
      expect(new Set(game.teams.map((team) => team.hero)).size).toBe(12);
      expect(new Set(names(game)).size).toBe(12);
    }));
  });

  it("an old save's \"Big Quizzard\" (the duck's name before Farty, 2026-12-01) is kept as a typed name: never renamed", () => {
    const saved = JSON.parse(JSON.stringify(toSaved(heroGame()))) as { teams: { name: string; hero: string }[] };
    const old = { ...saved, teams: saved.teams.map((team) => (team.hero === "duck" ? { ...team, name: "Big Quizzard" } : team)) };
    let game = deepFreeze(restore(heroGame(), old));
    expect(names(game)).toEqual(["Quizmage", "B1", "Resident", "Big Quizzard"]);
    expect(isHeroName("Big Quizzard", "duck")).toBe(false);
    game = step(game, { type: "setHero", teamId: "t4", hero: "stichy" });
    expect(game.teams[3]).toMatchObject({ name: "Big Quizzard", hero: "stichy" });
    game = step(game, { type: "setHero", teamId: "t1", hero: "duck" });
    expect(names(game)).toEqual(["Farty", "B1", "Resident", "Big Quizzard"]);
  });

  it("an added team carries the name and hero its move gives", () => {
    const game = step(heroGame(), { type: "addTeam", name: "Horny", hero: "unicorn" });
    expect(game.teams.at(-1)).toMatchObject({ name: "Horny", hero: "unicorn", colour: 4 });
  });
});
