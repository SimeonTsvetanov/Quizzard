// The brand on the stage (ui/brand.ts): it leads to Quizmage's own address, and its logo is the app's with its points
// rounded to halves of a unit (stage-logo.ts).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LOGO_FILES, roundPath, roundSvgPaths } from "../stage-logo.ts";
import { PLAYER_LANGUAGES } from "../src/hero-types.ts";
import { QUIZZARD_URL, siteUrl } from "../src/ui/brand.ts";

describe("the brand on the stage", () => {
  it("leads to the address of app.config.ts", () => {
    const config = readFileSync(new URL("../../../../../app.config.ts", import.meta.url), "utf8");
    expect(/^\s*url: "([^"]+)",$/m.exec(config)?.[1]).toBe(QUIZZARD_URL);
  });

  it("has an address for every language it plays in, and each is a language the site has", () => {
    const config = readFileSync(new URL("../../../../../app.config.ts", import.meta.url), "utf8");
    const site = /^\s*languages: \[([^\]]+)\],$/m.exec(config)?.[1]?.split(",").map((code) => code.trim().replaceAll('"', ""));
    expect(site?.[0]).toBe("en");
    expect(PLAYER_LANGUAGES.map(siteUrl)).toEqual(PLAYER_LANGUAGES.map((lang) => (lang === "en" ? "https://quizmage.com/" : `https://quizmage.com/${lang}/`)));
    for (const lang of PLAYER_LANGUAGES) expect(site).toContain(lang);
  });

  it("carries the app's own logo, rounded (after a change of the app's logo: node stage-logo.ts)", () => {
    expect(readFileSync(LOGO_FILES.stage, "utf8")).toBe(roundSvgPaths(readFileSync(LOGO_FILES.app, "utf8")));
  });
});

describe("the logo's points on the stage (stage-logo.ts)", () => {
  /** The end point of every segment of path data, absolute (the commands the logo uses: M L H V C S Q T A Z). */
  function ends(data: string): (readonly [number, number])[] {
    const arity: Readonly<Record<string, number>> = { m: 2, l: 2, t: 2, h: 1, v: 1, c: 6, s: 4, q: 4, a: 7, z: 0 };
    let [x, y, startX, startY] = [0, 0, 0, 0];
    const out: (readonly [number, number])[] = [];
    for (const [, letter = "", body = ""] of data.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
      const values = (body.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number);
      const lower = letter.toLowerCase();
      const isRelative = letter === lower;
      const size = arity[lower] ?? 0;
      if (size === 0) [x, y] = [startX, startY];
      for (let at = 0; at < values.length; at += size) {
        const part = values.slice(at, at + size);
        if (lower === "h") x = (isRelative ? x : 0) + (part[0] ?? 0);
        else if (lower === "v") y = (isRelative ? y : 0) + (part[0] ?? 0);
        else [x, y] = [(isRelative ? x : 0) + (part[size - 2] ?? 0), (isRelative ? y : 0) + (part[size - 1] ?? 0)];
        if (lower === "m" && at === 0) [startX, startY] = [x, y];
        out.push([x, y]);
      }
      if (size === 0) out.push([x, y]);
    }
    return out;
  }

  it("rounds every point where it really is, so relative steps never add up", () => {
    expect(roundPath("m293.67 35.84 2.01 1.83a49 49 0 0 1 4.2 3.7")).toBe("m293.5 36 2 1.5a49 49 0 0 1 4.5 4");
    // Steps of 0.2 reach 1.2, 1.4, 1.6: each point is written where it rounds to (1, 1.5, 1.5), never 1 + 0 + 0 + 0.
    expect(roundPath("M1 1l.2 0 .2 0 .2 0")).toBe("M1 1l0 0 .5 0 0 0");
    // Numbers written one against the other stay two.
    expect(roundPath("M0 0l.99.88-2.5-.01h-.04.52z")).toBe("M0 0l1 1-2.5 0h0 .5z");
  });

  it("moves no point of the logo by more than a quarter of a unit, and keeps every segment", () => {
    const logo = readFileSync(LOGO_FILES.app, "utf8");
    const paths = (svg: string): string[] => [...svg.matchAll(/ d="([^"]*)"/g)].map((match) => match[1] ?? "");
    const before = paths(logo).flatMap(ends);
    const after = paths(readFileSync(LOGO_FILES.stage, "utf8")).flatMap(ends);
    expect(after).toHaveLength(before.length);
    const drift = Math.max(...before.map(([x, y], at) => Math.max(Math.abs(x - (after[at]?.[0] ?? Number.NaN)), Math.abs(y - (after[at]?.[1] ?? Number.NaN)))));
    expect(drift).toBeLessThanOrEqual(0.25 + 1e-6);
    expect(readFileSync(LOGO_FILES.stage, "utf8").length).toBeLessThan(logo.length - 9000);
  });
});

