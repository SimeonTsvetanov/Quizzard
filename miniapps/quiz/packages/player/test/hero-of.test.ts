// heroOf() (game/cast.ts): a view draws a hero for every team, also for one from an older host
// build or a hand-made state without `hero` / `colour`, or with values this build does not know.
import { describe, expect, it } from "vitest";
import { heroOf } from "../src/game/cast.ts";
import { HERO_IDS } from "../src/mascots.ts";

describe("heroOf", () => {
  it("keeps a team's own hero and colour", () => {
    expect(heroOf({ hero: "duck", colour: 9 }, 0)).toEqual({ hero: "duck", colour: 9 });
  });

  it("a team without them is drawn by its place: hero i % 13, colour i % 13", () => {
    expect(heroOf({}, 0)).toEqual({ hero: "wizard", colour: 0 });
    expect(heroOf({}, 6)).toEqual({ hero: "unicorn", colour: 6 });
    expect(heroOf({}, 7)).toEqual({ hero: "stichy", colour: 7 });
    expect(heroOf({}, 8)).toEqual({ hero: "monkey", colour: 8 });
    expect(heroOf({}, 9)).toEqual({ hero: "rat", colour: 9 });
    expect(heroOf({}, 10)).toEqual({ hero: "dragon", colour: 10 });
    expect(heroOf({}, 11)).toEqual({ hero: "cow", colour: 11 });
    expect(heroOf({}, 12)).toEqual({ hero: "beaver", colour: 12 });
    expect(heroOf({}, 13)).toEqual({ hero: "wizard", colour: 0 });
    expect(heroOf({}, 14)).toEqual({ hero: HERO_IDS[1], colour: 1 });
  });

  it("replaces an unknown hero and a bad colour part by part", () => {
    expect(heroOf({ hero: "griffin", colour: 4 }, 1)).toEqual({ hero: "banana-nerd", colour: 4 });
    expect(heroOf({ hero: "alien", colour: 12 }, 2)).toEqual({ hero: "alien", colour: 12 });
    expect(heroOf({ hero: "alien", colour: 13 }, 2)).toEqual({ hero: "alien", colour: 2 });
    for (const colour of [-1, 2.5, Number.NaN, "3", null]) expect(heroOf({ hero: "alien", colour }, 3).colour).toBe(3);
    for (const hero of [null, 5, "__proto__", "Wizard"]) expect(heroOf({ hero, colour: 0 }, 4).hero).toBe("alien");
  });

  it("never throws, whatever the index", () => {
    for (const index of [-1, -8, 2.7, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER]) {
      const drawn = heroOf({}, index);
      expect(HERO_IDS).toContain(drawn.hero);
      expect(drawn.colour).toBeGreaterThanOrEqual(0);
      expect(drawn.colour).toBeLessThan(13);
    }
  });
});
