// Who does what in the award ceremony and the caption that says so (heroes/scenes/ceremony-plan.ts, heroes PLAN §3.6):
// every first place wins, second applauds, third (and any grumpy hero) claps sourly, the last of more than three sulks;
// the caption names the winners (several share the win), the rest of the podium and the one who sulks, as a list
// ("A, B and C"), team names bare in English and quoted in Bulgarian with one team per verb.
import { describe, expect, it } from "vitest";
import type { HeroStanding } from "../../src/hero-types.ts";
import { ceremonyCaption, ceremonyRoles } from "../../src/heroes/scenes/ceremony-plan.ts";
import { textOf } from "../../src/heroes/words/fill.ts";

const NAMES = ["Owls", "Foxes", "Bears", "Moles", "Cats"];

/** Final standings from totals, best first, ranks shared on a level total. */
function lines(totals: readonly number[]): HeroStanding[] {
  const rows = totals.map((total, index) => ({ team: { id: `t${String(index + 1)}`, name: NAMES[index] ?? "?" }, total, gained: 0 }));
  return rows.map((row) => ({ ...row, rank: rows.findIndex((other) => other.total === row.total) + 1 }));
}

const caption = (lang: "en" | "bg", totals: readonly number[], grumpy: readonly boolean[] = []): string => {
  const standing = lines(totals);
  return textOf(ceremonyCaption(lang, standing, ceremonyRoles(standing, grumpy)));
};

describe("ceremonyRoles", () => {
  it("lets first place win, second applaud, third clap sourly, the others applaud and the last of more than three sulk", () => {
    expect(ceremonyRoles(lines([9, 7, 5, 3, 1]), [])).toEqual(["win", "clap", "clap-grumpy", "clap", "sulk"]);
  });

  it("has nobody sulk with three teams or fewer", () => {
    expect(ceremonyRoles(lines([9, 7, 5]), [])).toEqual(["win", "clap", "clap-grumpy"]);
    expect(ceremonyRoles(lines([9, 7]), [])).toEqual(["win", "clap"]);
  });

  it("lets every team on first place win (a shared win), the next by its own rank", () => {
    expect(ceremonyRoles(lines([6, 6, 2]), [])).toEqual(["win", "win", "clap-grumpy"]);
  });

  it("has a grumpy hero clap sourly wherever it claps, but still win and sulk", () => {
    expect(ceremonyRoles(lines([9, 7, 5, 3, 1]), [true, true, false, true, true])).toEqual(["win", "clap-grumpy", "clap-grumpy", "clap-grumpy", "sulk"]);
  });
});

describe("ceremonyCaption", () => {
  it("names the winner, the podium by what it does and the one who sulks, as a list", () => {
    expect(caption("en", [9, 7, 5, 3, 1])).toBe("Award ceremony! Owls win the cup, Foxes applaud, Bears clap sourly and Cats sulk.");
  });

  it("says a shared win, and leaves the teams below the podium out unless they sulk", () => {
    expect(caption("en", [6, 6, 2])).toBe("Award ceremony! Owls and Foxes share the win and Bears clap sourly.");
    expect(caption("en", [9, 7, 5, 3])).toBe("Award ceremony! Owls win the cup, Foxes applaud, Bears clap sourly and Moles sulk.");
  });

  it("quotes team names in Bulgarian, one team to each verb", () => {
    expect(caption("bg", [9, 7, 5, 3, 1], [false, true])).toBe("Награждаване! „Owls“ печели купата, „Foxes“ ръкопляска неохотно, „Bears“ ръкопляска неохотно и „Cats“ се цупи.");
  });

  it("is empty for a game without points", () => {
    expect(caption("en", [0, 0, 0])).toBe("");
  });

  it("names a team as a name part (bold on the stage)", () => {
    const standing = lines([9, 7]);
    expect(ceremonyCaption("en", standing, ceremonyRoles(standing, []))).toContainEqual({ name: "Owls" });
  });
});
