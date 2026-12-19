// Who plays whom (game/cast.ts, heroes PLAN §2): the lowest free colour, and castTeams() keeping what is valid
// and filling the rest in team order (the random draw: cast-draw.test.ts).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { TEAM_COLOUR_COUNT, castTeams, isTeamColour, nextColour } from "../src/game/cast.ts";
import { firstTeams } from "../src/game/create.ts";
import { TEAM_COLOURS } from "../src/heroes/catalogue.ts";
import { HERO_IDS, isHeroId } from "../src/mascots.ts";
import { castOf } from "./helpers.ts";

/** Drafts `t1 … tN` without heroes or colours. */
const drafts = (count: number): { id: string; name: string }[] => Array.from({ length: count }, (_, index) => ({ id: `t${String(index + 1)}`, name: `Team ${String(index + 1)}` }));

describe("the cast", () => {
  it("knows the thirteen heroes in catalogue order and thirteen colours — one of each per team of a quiz (at most 13)", () => {
    expect(HERO_IDS).toEqual(["wizard", "banana-nerd", "banana-grump", "banana-goof", "alien", "duck", "unicorn", "stichy", "monkey", "rat", "dragon", "cow", "beaver"]);
    expect(TEAM_COLOUR_COUNT).toBe(13);
    expect(TEAM_COLOURS).toHaveLength(TEAM_COLOUR_COUNT);
  });

  it("tells heroes and colours from anything else", () => {
    expect(HERO_IDS.every(isHeroId)).toBe(true);
    for (const value of ["", "Wizard", "griffin", "__proto__", "toString", 3, null, undefined, {}]) expect(isHeroId(value)).toBe(false);
    expect([0, 5, 11, 12].every(isTeamColour)).toBe(true);
    for (const value of [-1, 13, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "3", null]) expect(isTeamColour(value)).toBe(false);
  });

  it("a new team gets the lowest colour nobody has", () => {
    expect(nextColour([])).toBe(0);
    expect(nextColour([{ colour: 0 }, { colour: 2 }])).toBe(1);
    expect(nextColour(Array.from({ length: 11 }, (_, colour) => ({ colour })))).toBe(11);
    expect(nextColour(Array.from({ length: 12 }, (_, colour) => ({ colour })))).toBe(12);
  });

  it("first teams without a draw get the prototype's pairs; thirteen teams are the thirteen heroes in thirteen colours, a 14th list entry is the wizard again", () => {
    expect(castOf(firstTeams(12, String))).toEqual(["wizard 0", "banana-nerd 1", "banana-grump 2", "banana-goof 3", "alien 4", "duck 5", "unicorn 6", "stichy 7", "monkey 8", "rat 9", "dragon 10", "cow 11"]);
    const thirteen = firstTeams(13, String);
    expect(thirteen.map((team) => team.colour)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(thirteen.map((team) => team.hero)).toEqual(HERO_IDS);
    expect(firstTeams(14, String)).toHaveLength(13);
    expect(castOf(castTeams(drafts(13))).at(-1)).toBe("beaver 12");
    expect(castTeams(drafts(14)).at(-1)?.hero).toBe("wizard");
  });

  it("castTeams keeps valid heroes and colours and fills the rest by the same rule", () => {
    const teams = castTeams([{ id: "a", name: "A", hero: "duck", colour: 3 }, { id: "b", name: "B" }, { id: "c", name: "C", hero: "unicorn" }]);
    expect(teams).toEqual([
      { id: "a", name: "A", hero: "duck", colour: 3 },
      { id: "b", name: "B", hero: "wizard", colour: 0 },
      { id: "c", name: "C", hero: "unicorn", colour: 1 },
    ]);
  });

  it("castTeams counts the kept heroes before it fills a gap, so a fill does not copy one", () => {
    expect(castOf(castTeams([{ id: "a", name: "A" }, { id: "b", name: "B", hero: "wizard", colour: 0 }]))).toEqual(["banana-nerd 1", "wizard 0"]);
  });

  it("castTeams dedupes colours: the first team keeps one, a later one gets a free colour; unknown heroes are replaced", () => {
    const teams = castTeams([
      { id: "a", name: "A", hero: "alien", colour: 2 },
      { id: "b", name: "B", hero: "alien", colour: 2 },
      { id: "c", name: "C", hero: "griffin", colour: 13 },
      { id: "d", name: "D", hero: "duck", colour: 1.5 },
    ]);
    expect(castOf(teams)).toEqual(["alien 2", "alien 0", "wizard 1", "duck 3"]);
  });

  it("castTeams gives any 2–13 teams known heroes and distinct colours, keeps their ids and names, and is stable", () => {
    const draft = fc.record({ hero: fc.option(fc.oneof(fc.constantFrom(...HERO_IDS), fc.string()), { nil: undefined }), colour: fc.option(fc.oneof(fc.integer({ min: -2, max: 14 }), fc.double()), { nil: undefined }) });
    fc.assert(fc.property(fc.array(draft, { minLength: 2, maxLength: 13 }), (parts) => {
      const input = parts.map((part, index) => ({ id: `t${String(index)}`, name: `N${String(index)}`, ...(part.hero === undefined ? {} : { hero: part.hero }), ...(part.colour === undefined ? {} : { colour: part.colour }) }));
      const teams = castTeams(input);
      expect(teams.map((team) => [team.id, team.name])).toEqual(input.map((team) => [team.id, team.name]));
      expect(teams.every((team) => isHeroId(team.hero) && isTeamColour(team.colour))).toBe(true);
      expect(new Set(teams.map((team) => team.colour)).size).toBe(teams.length);
      expect(castTeams(teams)).toEqual(teams);
    }));
  });

  it("an old list without heroes gets team i → hero i % 13, colour i", () => {
    expect(castOf(castTeams(drafts(12)))).toEqual(drafts(12).map((_, index) => `${HERO_IDS[index % 13] ?? ""} ${String(index)}`));
  });
});
