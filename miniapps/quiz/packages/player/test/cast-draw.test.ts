// The random cast (game/cast.ts drawHero, DECISIONS 2026-11-30): the first teams are one hero of each family
// (one banana at most), then the other bananas, then repeats with the fewest uses first — over many draws of an
// injected random source; and a new game's teams named after their heroes (create.ts with `random`).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Random, drawHero } from "../src/game/cast.ts";
import { createGame, firstTeams } from "../src/game/create.ts";
import { restore, toSaved } from "../src/game/save.ts";
import type { Team } from "../src/game/state.ts";
import { HERO_IDS, type HeroId, MASCOTS, mascotOf } from "../src/mascots.ts";
import { quizFile } from "./helpers.ts";

/** A random source that gives `numbers` in turn, then 0. */
const sequence = (numbers: readonly number[]): Random => {
  let at = 0;
  return () => numbers[at++] ?? 0;
};

/** Numbers a random source may give: [0, 1), plus the odd ones a broken source might (1, NaN). */
const draws = fc.array(fc.oneof(fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), fc.constantFrom(1, Number.NaN, -0.5)), { maxLength: 30 });

/** `count` heroes drawn one after another, each against those before. */
function cast(count: number, random: Random): HeroId[] {
  const heroes: HeroId[] = [];
  for (let n = 0; n < count; n += 1) heroes.push(drawHero(heroes.map((hero) => ({ hero })), random));
  return heroes;
}

const familyOf = (hero: HeroId): string => mascotOf(hero).family;
const FAMILIES = new Set(MASCOTS.map((mascot) => mascot.family));
const uses = (heroes: readonly HeroId[]): number[] => HERO_IDS.map((hero) => heroes.filter((one) => one === hero).length);

describe("drawHero", () => {
  it("draws from eleven families and thirteen heroes (Stichy's bear joins, 2026-12-01; MonkY's monkey and MishiMaus's rat, 2026-12-14; Drago's dragon and Presteak's cow, 2026-12-17; Bóbr Curvy's beaver, 2026-12-19)", () => {
    expect([...FAMILIES]).toEqual(["wizard", "banana", "alien", "duck", "unicorn", "bear", "monkey", "rat", "dragon", "cow", "beaver"]);
    expect(HERO_IDS).toHaveLength(13);
  });

  it("gives the first teams heroes of different families (one banana at most) until every family has one", () => {
    fc.assert(fc.property(draws, fc.integer({ min: 1, max: FAMILIES.size }), (numbers, count) => {
      const heroes = cast(count, sequence(numbers));
      expect(new Set(heroes.map(familyOf)).size).toBe(count);
      expect(heroes.filter((hero) => familyOf(hero) === "banana").length).toBeLessThanOrEqual(1);
    }));
  });

  it("gives the other bananas only after every family has a hero: thirteen draws (one more than a quiz has teams) are the thirteen heroes", () => {
    fc.assert(fc.property(draws, (numbers) => {
      const heroes = cast(HERO_IDS.length, sequence(numbers));
      expect(heroes.slice(0, FAMILIES.size).map(familyOf).sort()).toEqual([...FAMILIES].sort());
      expect(heroes.slice(FAMILIES.size).every((hero) => familyOf(hero) === "banana")).toBe(true);
      expect([...heroes].sort()).toEqual([...HERO_IDS].sort());
    }));
  });

  it("past thirteen draws (more than a quiz has teams) repeats the heroes with the fewest uses: no hero twice before every hero once more", () => {
    fc.assert(fc.property(draws, fc.integer({ min: 14, max: 30 }), (numbers, count) => {
      const counted = uses(cast(count, sequence(numbers)));
      expect(Math.max(...counted) - Math.min(...counted)).toBeLessThanOrEqual(1);
      expect(counted.every((times) => times >= 1)).toBe(true);
    }));
  });

  it("draws a family first, so every family is about as likely for the first team (the bananas are not three times as likely)", () => {
    const counts = new Map<string, number>();
    for (let n = 0; n < 1100; n += 1) {
      const family = familyOf(drawHero([], sequence([n / 1100, 0.5])));
      counts.set(family, (counts.get(family) ?? 0) + 1);
    }
    expect([...counts.values()]).toEqual(Array.from({ length: 11 }, () => 100));
  });

  it("against any teams (the host changed heroes by hand, \"Add team\"): while a family has no team, the drawn hero is of such a family", () => {
    fc.assert(fc.property(fc.array(fc.constantFrom(...HERO_IDS), { maxLength: 13 }), draws, (existing, numbers) => {
      const used = new Set(existing.map(familyOf));
      const hero = drawHero(existing.map((one) => ({ hero: one })), sequence(numbers));
      expect(HERO_IDS).toContain(hero);
      if (used.size < FAMILIES.size) expect(used.has(familyOf(hero))).toBe(false);
    }));
  });

  it("with `() => 0` takes the first candidate in catalogue order: Quizmage, B1, Resident, Farty, Horny, Stichy, MonkY, MishiMaus, Drago, Presteak, Bóbr Curvy, B2, B3", () => {
    expect(cast(13, () => 0)).toEqual(["wizard", "banana-nerd", "alien", "duck", "unicorn", "stichy", "monkey", "rat", "dragon", "cow", "beaver", "banana-grump", "banana-goof"]);
  });
});

describe("a new game with a random cast", () => {
  /** The teams of a new game of `count` teams with `random`, the heroes on (the host's last choice, H-15). */
  const teamsOf = (count: number, random: Random): readonly Team[] => createGame(quizFile([1], count), { teamName: (n) => `Team ${String(n)}`, random, heroes: true }).teams;

  it("names four teams after their heroes, four different families, four colours", () => {
    fc.assert(fc.property(draws, (numbers) => {
      const teams = teamsOf(4, sequence(numbers));
      expect(teams.map((team) => team.name)).toEqual(teams.map((team) => mascotOf(team.hero).name));
      expect(new Set(teams.map((team) => familyOf(team.hero))).size).toBe(4);
      expect(teams.map((team) => team.colour)).toEqual([0, 1, 2, 3]);
    }));
  });

  it("with 12 teams: twelve of the thirteen heroes once each (B3 sits out), named after them, twelve colours (one hero per team since 2026-12-17)", () => {
    const teams = teamsOf(12, () => 0);
    expect(teams.map((team) => team.name)).toEqual(["Quizmage", "B1", "Resident", "Farty", "Horny", "Stichy", "MonkY", "MishiMaus", "Drago", "Presteak", "Bóbr Curvy", "B2"]);
    expect(new Set(teams.map((team) => team.hero)).size).toBe(12);
    expect(new Set(teams.map((team) => team.colour)).size).toBe(12);
  });

  it("with 13 teams: every hero once, the bananas B2 and B3 last, named after them, thirteen colours (thirteen teams since 0.77.0)", () => {
    const teams = teamsOf(13, () => 0);
    expect(teams.map((team) => team.name)).toEqual(["Quizmage", "B1", "Resident", "Farty", "Horny", "Stichy", "MonkY", "MishiMaus", "Drago", "Presteak", "Bóbr Curvy", "B2", "B3"]);
    expect(teams.map((team) => team.colour)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("with 13 teams, whatever the draw: every hero in play once, every name unique, every colour distinct", () => {
    fc.assert(fc.property(draws, (numbers) => {
      const teams = teamsOf(13, sequence(numbers));
      expect(new Set(teams.map((team) => team.hero))).toEqual(new Set(HERO_IDS));
      expect(new Set(teams.map((team) => team.name)).size).toBe(13);
      expect(new Set(teams.map((team) => team.colour)).size).toBe(13);
    }));
  });

  it("with 12 teams: every name unique, every colour distinct, no hero twice, every family in play (only a banana sits out)", () => {
    fc.assert(fc.property(draws, (numbers) => {
      const teams = teamsOf(12, sequence(numbers));
      expect(new Set(teams.map((team) => team.name)).size).toBe(12);
      expect(new Set(teams.map((team) => team.colour)).size).toBe(12);
      expect(uses(teams.map((team) => team.hero)).every((times) => times <= 1)).toBe(true);
      expect(new Set(teams.map((team) => familyOf(team.hero))).size).toBe(FAMILIES.size);
      expect(HERO_IDS.filter((hero) => !teams.some((team) => team.hero === hero)).map(familyOf)).toEqual(["banana"]);
    }));
  });

  it("without `random` keeps the catalogue order and the \"Team 1\" names (a player without heroes)", () => {
    expect(firstTeams(3, (n) => `Team ${String(n)}`).map((team) => `${team.name} ${team.hero}`)).toEqual(["Team 1 wizard", "Team 2 banana-nerd", "Team 3 banana-grump"]);
  });

  it("with the heroes off (a new game's default, H-15) draws the same cast and names the teams \"Team 1\" …", () => {
    fc.assert(fc.property(draws, (numbers) => {
      const off = createGame(quizFile([1], 4), { teamName: (n) => `Team ${String(n)}`, random: sequence(numbers) });
      const on = createGame(quizFile([1], 4), { teamName: (n) => `Team ${String(n)}`, random: sequence(numbers), heroes: true });
      expect(off.heroes).toBeUndefined();
      expect(on.heroes).toBe(true);
      expect(off.teams.map((team) => team.name)).toEqual(["Team 1", "Team 2", "Team 3", "Team 4"]);
      expect(off.teams.map(({ hero, colour }) => ({ hero, colour }))).toEqual(on.teams.map(({ hero, colour }) => ({ hero, colour })));
    }));
  });

  it("survives a save and a reload with its heroes and names", () => {
    const fresh = createGame(quizFile([1], 4), { teamName: (n) => `Team ${String(n)}`, random: sequence([0.9, 0.1, 0.5, 0.3]), heroes: true });
    const other = createGame(quizFile([1], 4), { teamName: (n) => `Team ${String(n)}`, random: () => 0 });
    const reloaded = restore(other, JSON.parse(JSON.stringify(toSaved(fresh))));
    expect(reloaded.teams).toEqual(fresh.teams);
  });
});
