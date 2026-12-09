// The heroes' own texts (heroes/words/): Bulgarian and German have every English key and the same `{{x}}` in each
// text; names are bare in English and in „…“ in Bulgarian and German; ordinals read right in each ("1st place",
// "1-во място", "1. Platz");
// a scene's caption comes out of its key, the teams and the attacker's own magic.
import { describe, expect, it } from "vitest";
import type { HeroId, Lang } from "../../src/hero-types.ts";
import type { Caption } from "../../src/heroes/director/captions.ts";
import { bg } from "../../src/heroes/words/bg.ts";
import { de } from "../../src/heroes/words/de.ts";
import { en } from "../../src/heroes/words/en.ts";
import { andList, captionParts, fill, magicOf, ordinal, placeName, standingsParts, teamName, textOf } from "../../src/heroes/words/fill.ts";
import { MASCOTS } from "../../src/mascots.ts";

/** Every text of a dictionary by its dotted path. */
function texts(node: unknown, path = ""): Map<string, string> {
  const found = new Map<string, string>();
  if (typeof node === "string") return found.set(path, node);
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) for (const entry of texts(value, path === "" ? key : `${path}.${key}`)) found.set(...entry);
  return found;
}

const placeholders = (text: string): string[] => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1] ?? "").sort();

const TEAMS: Readonly<Record<string, { name: string; hero: HeroId }>> = {
  owls: { name: "Owls", hero: "wizard" },
  foxes: { name: "Foxes", hero: "banana-grump" },
  ducks: { name: "Ducks", hero: "duck" },
  unis: { name: "Unis", hero: "unicorn" },
};
const lookup = { name: (id: string): string => TEAMS[id]?.name ?? id, hero: (id: string): HeroId => TEAMS[id]?.hero ?? "wizard" };
const caption = (lang: Lang, value: Caption): string => textOf(captionParts(lang, value, lookup));

describe("the dictionaries", () => {
  it.each([["bg", bg], ["de", de]] as const)("%s has the keys of English, no empty text, the same placeholders in each", (_lang, words) => {
    const english = texts(en);
    const other = texts(words);
    expect([...other.keys()].sort()).toEqual([...english.keys()].sort());
    for (const [key, text] of english) {
      expect(text.trim(), key).not.toBe("");
      expect((other.get(key) ?? "").trim(), key).not.toBe("");
      expect(placeholders(other.get(key) ?? ""), key).toEqual(placeholders(text));
    }
  });

  it("have the magic of every family of mascots.ts, and no heroes' names (those are the same in every language)", () => {
    const families = [...new Set(MASCOTS.map((mascot) => mascot.family))].sort();
    expect(Object.keys(en.magic).sort()).toEqual(families);
    expect(Object.keys(bg.magic).sort()).toEqual(families);
    expect(Object.keys(de.magic).sort()).toEqual(families);
    expect("name" in en || "name" in bg || "name" in de).toBe(false);
  });
});

describe("fill", () => {
  it("fills text, numbers and parts, keeps names apart and joins plain text", () => {
    expect(fill("{{a}} got {{n}} points", { a: teamName("en", "Owls"), n: 3 })).toEqual([{ name: "Owls" }, " got 3 points"]);
    expect(fill("+{{n}}", { n: 2 })).toEqual(["+2"]);
  });

  it("leaves a placeholder without a value as it is, never throws", () => {
    expect(textOf(fill("{{a}} and {{b}}", { a: "x" }))).toBe("x and {{b}}");
  });

  it("joins lists with commas and the language's 'and'", () => {
    const names = ["A", "B", "C"].map((name) => teamName("en", name));
    expect(textOf(andList("en", names))).toBe("A, B and C");
    expect(textOf(andList("en", names.slice(0, 2)))).toBe("A and B");
    expect(textOf(andList("bg", ["А", "Б"].map((name) => teamName("bg", name))))).toBe("„А“ и „Б“");
    expect(textOf(andList("de", ["A", "B", "C"].map((name) => teamName("de", name))))).toBe("„A“, „B“ und „C“");
    expect(andList("en", [])).toEqual([]);
  });
});

describe("team names", () => {
  it("are bare in English and in „…“ quotes in Bulgarian and German, whatever was typed", () => {
    expect(teamName("en", "Levski")).toEqual([{ name: "Levski" }]);
    expect(teamName("bg", "Левски")).toEqual([{ name: "„Левски“" }]);
    expect(teamName("de", "Die Klugscheißer")).toEqual([{ name: "„Die Klugscheißer“" }]);
  });
});

describe("ordinals", () => {
  it("read right in English", () => {
    expect([1, 2, 3, 4, 5, 11, 12, 13, 21, 22, 23, 101].map((n) => ordinal("en", n))).toEqual(["1st", "2nd", "3rd", "4th", "5th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st"]);
  });

  it("read right in Bulgarian (neuter, for 'място')", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 21, 22, 27].map((n) => ordinal("bg", n))).toEqual(["1-во", "2-ро", "3-то", "4-то", "5-о", "6-о", "7-мо", "8-мо", "9-о", "10-о", "11-о", "12-о", "21-во", "22-ро", "27-мо"]);
  });

  it("read right in German (an ordinal dot)", () => {
    expect([1, 2, 3, 11, 21, 101].map((n) => ordinal("de", n))).toEqual(["1.", "2.", "3.", "11.", "21.", "101."]);
  });

  it("make the place names of the plan's table", () => {
    expect([1, 2, 3, 4, 5].map((place) => textOf(placeName("en", place)))).toEqual(["1st place", "2nd place", "3rd place", "4th place", "5th place"]);
    expect([1, 2, 3, 4, 5].map((place) => textOf(placeName("bg", place)))).toEqual(["1-во място", "2-ро място", "3-то място", "4-то място", "5-о място"]);
    expect([1, 2, 3].map((place) => textOf(placeName("de", place)))).toEqual(["1. Platz", "2. Platz", "3. Platz"]);
  });
});

describe("scene captions", () => {
  it("push: plural verbs and bare names in English, singular verbs and quoted names in Bulgarian", () => {
    const push: Caption = { key: "scene.push", a: "owls", b: "foxes", place: 1 };
    expect(caption("en", push)).toBe("Owls push Foxes off 1st place");
    expect(caption("bg", push)).toBe("„Owls“ избутва „Foxes“ от 1-во място");
    expect(caption("de", push)).toBe("„Owls“ schubst „Foxes“ vom 1. Platz");
  });

  it("magic: the attacker's own magic, the three bananas sharing theirs", () => {
    expect(caption("en", { key: "scene.magic", a: "owls", b: "foxes", place: 2 })).toBe("Owls cast stars at Foxes and take 2nd place");
    expect(caption("bg", { key: "scene.magic", a: "foxes", b: "owls", place: 3 })).toBe("„Foxes“ замерва „Owls“ с банани и взема 3-то място");
    expect(caption("de", { key: "scene.magic", a: "foxes", b: "owls", place: 3 })).toBe("„Foxes“ bewirft „Owls“ mit Bananen und holt sich den 3. Platz");
    expect(caption("en", { key: "scene.magic", a: "ducks", b: "unis", place: 1 })).toBe("Ducks turn round and splash Unis with water and take 1st place");
    expect(caption("en", { key: "scene.magic", a: "unis", b: "ducks", place: 1 })).toBe("Unis fire their horn at Ducks and take 1st place");
    expect(["banana-nerd", "banana-grump", "banana-goof"].map((hero) => magicOf(hero as HeroId))).toEqual(["banana", "banana", "banana"]);
  });

  it("every caption key has words in every language and names its teams", () => {
    const all: Caption[] = [
      ...(["scene.enter", "scene.off", "scene.edge", "scene.getup", "scene.sulk", "scene.exit"] as const).map((key) => ({ key, a: "owls" })),
      ...(["scene.toPlace", "scene.stepIn"] as const).map((key) => ({ key, a: "owls", place: 4 })),
      ...(["scene.landOn", "scene.fist"] as const).map((key) => ({ key, a: "owls", b: "foxes" })),
    ];
    for (const lang of ["en", "bg", "de"] as const) {
      for (const value of all) {
        const text = caption(lang, value);
        expect(text, `${lang} ${value.key}`).not.toMatch(/\{\{/);
        expect(text).toContain("Owls");
      }
    }
    expect(caption("en", { key: "scene.fist", a: "owls", b: "foxes" })).toBe("Owls get up angry and swear revenge on Foxes");
    expect(caption("bg", { key: "scene.stepIn", a: "owls", place: 4 })).toBe("„Owls“ заема 4-то място");
  });

  it("the settled stage names the podium", () => {
    expect(textOf(standingsParts("en", ["Owls", "Foxes", "Bears", "Moles"]))).toBe("Standings: 1. Owls · 2. Foxes · 3. Bears");
    expect(textOf(standingsParts("bg", ["Сови"]))).toBe("Класиране: 1. „Сови“");
    expect(textOf(standingsParts("de", ["Eulen", "Füchse"]))).toBe("Rangliste: 1. „Eulen“ · 2. „Füchse“");
    expect(standingsParts("en", ["Owls"]).filter((part) => typeof part !== "string")).toEqual([{ name: "Owls" }]);
  });
});
