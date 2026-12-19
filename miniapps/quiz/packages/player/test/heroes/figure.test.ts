// @vitest-environment jsdom
// A hero figure (heroes/rig/figure.ts): its art in the team's colour on a ring of that colour, the
// catalogue's per-character values on the root, still vs idle, and a wave that returns to its mode.
// The ring matters most for grump and goof: they paint no part with the team colour (heroes PLAN, Risk 11).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import postcss from "postcss";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HeroId } from "../../src/hero-types.ts";
import { HEROES, TEAM_COLOURS } from "../../src/heroes/catalogue.ts";
import { HEROES_MARK } from "../../src/heroes/mark.ts";
import { createFigure, createHeroArt } from "../../src/heroes/rig/figure.ts";

// because the catalogue has exactly the HeroId keys
const IDS = Object.keys(HEROES) as HeroId[];

/** The paint classes that take the team colour (`var(--c-hat)` / `var(--c-hatd)` in paint.css). */
const TEAM_PAINT = (() => {
  const classes = new Set<string>();
  postcss.parse(readFileSync(fileURLToPath(import.meta.resolve("../../src/heroes/styles/paint.css")), "utf8")).walkRules((rule) => {
    if (rule.nodes.some((node) => node.type === "decl" && /var\(--c-hatd?\)/.test(node.value))) {
      for (const selector of rule.selectors) if (/^\.[\w-]+$/.test(selector)) classes.add(selector);
    }
  });
  return [...classes];
})();

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the team colour", () => {
  it("paint.css gives it to the wizard's hat, the nerd's bow tie, the alien's suit, the duck's cap, the unicorn's bow, Stichy's patch, bow tie and heart, MonkY's sash and bead, MishiMaus's scarf and ear patch, Drago's wings and crown, Presteak's ear tag and collar and Bóbr Curvy's bow, choker, garter and braces", () => {
    expect(TEAM_PAINT.sort()).toEqual([".a-s", ".a-sd", ".b-t", ".c-hat", ".c-hatd", ".d-c", ".g-t", ".g-wl", ".k-t", ".k-td", ".l-c", ".l-cs", ".m-t", ".m-td", ".r-t", ".r-td", ".s-t", ".s-td", ".u-t", ".v-s", ".v-t", ".v-td"]);
  });

  it.each(IDS)("%s shows its team's colour: on a part of its art, or on the ring only (grump, goof)", (hero) => {
    const figure = createFigure({ hero, colour: 9, mode: "still" });
    expect(figure.art.style.getPropertyValue("--c-hat")).toBe(TEAM_COLOURS[9]?.main);
    expect(figure.art.style.getPropertyValue("--c-hatd")).toBe(TEAM_COLOURS[9]?.dark);
    const ring = figure.element.querySelector(".qh-ring");
    expect(ring?.parentElement).toBe(figure.element);
    expect(figure.element.style.getPropertyValue("--c-hat")).toBe(TEAM_COLOURS[9]?.main);
    const paintsTeam = TEAM_PAINT.some((selector) => figure.art.querySelector(selector) !== null);
    expect(paintsTeam).toBe(hero !== "banana-grump" && hero !== "banana-goof");
  });

  it("two teams with the same hero differ by colour", () => {
    const [first, second] = [createFigure({ hero: "banana-grump", colour: 2, mode: "still" }), createFigure({ hero: "banana-grump", colour: 10, mode: "still" })];
    expect(first.element.style.getPropertyValue("--c-hat")).not.toBe(second.element.style.getPropertyValue("--c-hat"));
  });

  it("a colour that does not exist is a bug: RangeError", () => {
    expect(() => createHeroArt("wizard", 13)).toThrow(RangeError);
    expect(() => createHeroArt("wizard", 12)).not.toThrow();
    expect(() => createHeroArt("wizard", -1)).toThrow(RangeError);
  });
});

describe("createHeroArt", () => {
  it.each(IDS)("%s gets the catalogue's per-character values on its root and is hidden from assistive technology", (hero) => {
    const art = createHeroArt(hero, 0);
    for (const [property, value] of Object.entries(HEROES[hero].root)) expect(art.style.getPropertyValue(property)).toBe(value);
    expect(art.getAttribute("aria-hidden")).toBe("true");
    expect(art.hasAttribute("data-anim")).toBe(false);
  });

  it("the unicorn moves its sparks to its horn; the wizard keeps the defaults of .ch", () => {
    expect(createHeroArt("unicorn", 6).style.getPropertyValue("--fx-oy")).toBe("115px");
    expect(createHeroArt("wizard", 0).style.getPropertyValue("--fx-ox")).toBe("");
  });

  it("every art is a new element", () => {
    expect(createHeroArt("duck", 5)).not.toBe(createHeroArt("duck", 5));
  });
});

describe("createFigure — modes and wave", () => {
  it("still: no data-anim and the still class, so no CSS animation runs", () => {
    const figure = createFigure({ hero: "alien", colour: 4, mode: "still" });
    expect(figure.element.classList.contains("qh-figure")).toBe(true);
    expect(figure.element.classList.contains("qh-still")).toBe(true);
    expect(figure.element.getAttribute("aria-hidden")).toBe("true");
    expect(figure.element.dataset["qh"]).toBe(HEROES_MARK); // what build.ts and size-check look for
    expect(figure.art.hasAttribute("data-anim")).toBe(false);
  });

  it("idle: breathing (data-anim idle), and back to still on request", () => {
    const figure = createFigure({ hero: "duck", colour: 5, mode: "idle" });
    expect(figure.art.dataset["anim"]).toBe("idle");
    expect(figure.element.classList.contains("qh-still")).toBe(false);
    figure.setMode("still");
    expect(figure.art.hasAttribute("data-anim")).toBe(false);
    expect(figure.element.classList.contains("qh-still")).toBe(true);
  });

  it("a still figure waves, then stands still again", async () => {
    const figure = createFigure({ hero: "wizard", colour: 0, mode: "still" });
    const waving = figure.wave();
    expect(figure.art.dataset["anim"]).toBe("wave");
    expect(figure.element.classList.contains("qh-still")).toBe(false);
    await vi.advanceTimersByTimeAsync(1400 + 300);
    await waving;
    expect(figure.art.hasAttribute("data-anim")).toBe(false);
    expect(figure.element.classList.contains("qh-still")).toBe(true);
  });

  it("an idle figure waves, then breathes again", async () => {
    const figure = createFigure({ hero: "unicorn", colour: 6, mode: "idle" });
    const waving = figure.wave();
    await vi.advanceTimersByTimeAsync(1700);
    await waving;
    expect(figure.art.dataset["anim"]).toBe("idle");
  });

  it("an idle figure does its magic once, then breathes again; a still one stands still again", async () => {
    const duck = createFigure({ hero: "duck", colour: 2, mode: "idle" });
    const splashing = duck.cast();
    expect(duck.art.dataset["anim"]).toBe("cast");
    await vi.advanceTimersByTimeAsync(1600 + 300);
    await splashing;
    expect(duck.art.dataset["anim"]).toBe("idle");
    const wizard = createFigure({ hero: "wizard", colour: 0, mode: "still" });
    const casting = wizard.cast();
    expect(wizard.element.classList.contains("qh-still")).toBe(false);
    await vi.advanceTimersByTimeAsync(1600 + 300);
    await casting;
    expect(wizard.element.classList.contains("qh-still")).toBe(true);
  });

  it("a second wave during the first one keeps waving; the figure goes still after the last", async () => {
    const figure = createFigure({ hero: "banana-nerd", colour: 1, mode: "still" });
    const first = figure.wave();
    await vi.advanceTimersByTimeAsync(700);
    const second = figure.wave();
    await first;
    expect(figure.art.dataset["anim"]).toBe("wave");
    await vi.advanceTimersByTimeAsync(1700);
    await second;
    expect(figure.art.hasAttribute("data-anim")).toBe(false);
  });
});
