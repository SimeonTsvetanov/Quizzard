// About → "Made with" (scripts/credits.ts): the libraries the app ships, in words people understand.
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { appCredits } from "./credits.ts";

const credits = appCredits(join(import.meta.dirname, ".."));

describe("the app's credits", () => {
  it("list each library once, by package name, never the app's own packages", () => {
    const names = credits.map((credit) => credit.name);
    expect(names).toEqual([...new Set(names)].sort());
    expect(names.filter((name) => name.startsWith("@simeonts/") || name === "gg-counter-miniapp" || name === "gg-counter-core")).toEqual([]);
  });

  it("name the fonts and the known libraries in plain words, with a licence and an address", () => {
    expect(credits.find((credit) => credit.name === "@fontsource/manrope")).toMatchObject({ title: "Manrope", kind: "font" });
    expect(credits.find((credit) => credit.name === "zod")).toMatchObject({ title: "Zod", kind: "validation" });
    for (const credit of credits) {
      expect(credit.license, credit.name).not.toBe("");
      expect(credit.url, credit.name).toMatch(/^https?:\/\//);
    }
  });
});
