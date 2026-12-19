// The mascots' list (src/mascots.ts) is the one place a hero is declared (DECISIONS 2026-11-30): the hero ids,
// families and names, the heroes' catalogue and its art all derive from it, and a drawing in art/ that no mascot
// names (or a mascot without a drawing) fails here.
import { readdirSync } from "node:fs";
import { MAX_TEAMS } from "@simeonts/quizzard-quiz-core/play";
import { describe, expect, it } from "vitest";
import { TEAM_COLOUR_COUNT } from "../src/game/cast.ts";
import { HEROES } from "../src/heroes/catalogue.ts";
import { HERO_IDS, MASCOTS, isHeroId, mascotOf } from "../src/mascots.ts";

const ART_DIR = new URL("../src/heroes/art/", import.meta.url);

describe("the mascots", () => {
  it("are the thirteen heroes with their names (Moni, 2026-11-30; the duck is Farty and Stichy joins, 2026-12-01; MonkY and MishiMaus join, 2026-12-14; Drago and Presteak join, 2026-12-17; Bóbr Curvy joins, 2026-12-19): the same in every language", () => {
    expect(MASCOTS.map((mascot) => `${mascot.id} ${mascot.family} ${mascot.name}`)).toEqual([
      "wizard wizard Quizmage", "banana-nerd banana B1", "banana-grump banana B2", "banana-goof banana B3",
      "alien alien Resident", "duck duck Farty", "unicorn unicorn Horny", "stichy bear Stichy",
      "monkey monkey MonkY", "rat rat MishiMaus", "dragon dragon Drago", "cow cow Presteak", "beaver beaver Bóbr Curvy",
    ]);
  });

  it("have unique ids and names; ids are file names", () => {
    expect(new Set(HERO_IDS).size).toBe(MASCOTS.length);
    expect(new Set(MASCOTS.map((mascot) => mascot.name)).size).toBe(MASCOTS.length);
    for (const id of HERO_IDS) expect(id).toMatch(/^[a-z]+(?:-[a-z]+)*$/);
  });

  it("give the hero ids, the lookups and the heroes' catalogue", () => {
    expect(HERO_IDS).toEqual(MASCOTS.map((mascot) => mascot.id));
    expect(HERO_IDS.every(isHeroId)).toBe(true);
    for (const value of ["", "Wizard", "griffin", "__proto__", "toString", 3, null, undefined, {}]) expect(isHeroId(value)).toBe(false);
    for (const mascot of MASCOTS) expect(mascotOf(mascot.id)).toBe(mascot);
    expect(Object.keys(HEROES)).toEqual(HERO_IDS);
    expect(HERO_IDS.filter((id) => HEROES[id].grumpy)).toEqual(["banana-grump"]);
  });

  it("each have a drawing in heroes/art/, and every drawing there is a mascot's", () => {
    const files = readdirSync(ART_DIR).filter((file) => file.endsWith(".svg")).map((file) => file.slice(0, -".svg".length));
    expect([...files].sort()).toEqual([...HERO_IDS].sort());
    for (const id of HERO_IDS) expect(HEROES[id].art, id).toMatch(/^<svg class="ch"/);
  });
});

describe("the team limit", () => {
  it("never passes the heroes (Moni 2026-12-18: every team a hero of its own) nor the team colours: more teams need more heroes first", () => {
    expect(MAX_TEAMS).toBeLessThanOrEqual(HERO_IDS.length);
    expect(MAX_TEAMS).toBeLessThanOrEqual(TEAM_COLOUR_COUNT);
  });
});
