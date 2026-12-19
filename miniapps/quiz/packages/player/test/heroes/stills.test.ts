// @vitest-environment jsdom
// The heroes as still pictures (heroes/stills.ts, export `./hero-stills`; online ARCHITECTURE §7): the same figure as the
// rig's in mode "still" — ring, art, team colour, the catalogue's per-character values — made without the rig. The
// module's import graph reaches the catalogue, the art reader and the mascots' list, and nothing of rig/, director/ or
// scenes/: the phone page that loads it carries no animation code.
import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HERO_IDS } from "../../src/mascots.ts";
import { HEROES, TEAM_COLOURS } from "../../src/heroes/catalogue.ts";
import { createFigure } from "../../src/heroes/rig/figure.ts";
import { createHeroStill } from "../../src/heroes/stills.ts";

const SRC = join(import.meta.dirname, "../../src");

/** Every file the module reaches through value imports (stylesheets and raw art carry no code). */
function reached(entry: string): string[] {
  const files = new Set<string>();
  const packages = new Set<string>();
  const queue = [entry];
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    if (files.has(file)) continue;
    files.add(file);
    const code = readFileSync(file, "utf8");
    const targets = [...code.matchAll(/^(?:import|export)\s+(?!type\b)[^;]*?\bfrom\s+"([^"]+)";/gms), ...code.matchAll(/^import\s+"([^"]+)";/gm)].map((match) => match[1] ?? "");
    for (const target of targets) {
      if (target.endsWith(".css") || target.endsWith("?raw")) continue;
      if (target.startsWith(".")) queue.push(join(dirname(file), target));
      else packages.add(target);
    }
  }
  expect([...packages]).toEqual([]);
  return [...files].map((file) => relative(SRC, file)).sort();
}

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a hero still", () => {
  it("reaches the catalogue, the art reader and the mascots' list only — no rig, director or scenes", () => {
    expect(reached(join(SRC, "heroes/stills.ts"))).toEqual(["heroes/art/markup.ts", "heroes/art/subset.ts", "heroes/catalogue.ts", "heroes/stills.ts", "mascots.ts", "render/svg.ts"]);
  });

  it("is the rig's still figure: the same element tree, classes and team colour, for every hero", () => {
    for (const hero of HERO_IDS) {
      const still = createHeroStill(hero, 4);
      const figure = createFigure({ hero, colour: 4, mode: "still" }).element;
      figure.removeAttribute("data-qh");
      expect(still.isEqualNode(figure), hero).toBe(true);
    }
  });

  it("paints the team colour on the figure and its art, and the catalogue's values on the art", () => {
    const still = createHeroStill("unicorn", 7);
    const art = still.querySelector("svg");
    expect(still.className).toBe("qh-figure qh-still");
    expect(still.getAttribute("aria-hidden")).toBe("true");
    expect(still.style.getPropertyValue("--c-hat")).toBe(TEAM_COLOURS[7]?.main);
    expect(art?.style.getPropertyValue("--c-hatd")).toBe(TEAM_COLOURS[7]?.dark);
    expect(art?.style.getPropertyValue("--fx-ox")).toBe(HEROES.unicorn.root["--fx-ox"]);
    expect(still.querySelector(":scope > .qh-ring")).not.toBeNull();
  });

  it("refuses a colour that does not exist", () => {
    expect(() => createHeroStill("duck", 13)).toThrow(RangeError);
    expect(() => createHeroStill("duck", 12)).not.toThrow();
  });
});
