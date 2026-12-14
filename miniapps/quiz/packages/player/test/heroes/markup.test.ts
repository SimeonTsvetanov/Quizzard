// @vitest-environment jsdom
// The heroes' art reader (heroes/art/markup.ts): every drawing reads into the shared rig's parts, inline
// styles become CSSOM values on each copy (never a `style` attribute in the template), and anything outside
// the small SVG subset is refused.
import { describe, expect, it } from "vitest";
import type { HeroId } from "../../src/hero-types.ts";
import { cloneArt, readArt } from "../../src/heroes/art/markup.ts";
import { HEROES } from "../../src/heroes/catalogue.ts";
import { MASCOTS, type RigPart } from "../../src/mascots.ts";

// because the catalogue has exactly the HeroId keys
const IDS = Object.keys(HEROES) as HeroId[];
/** The parts every hero has, so every animation of the pack moves every hero. */
const RIG_PARTS = [".ch-all", ".ch-body", ".ch-head", ".ch-prop", ".ch-fx-spark", ".ch-shadow", ".ch-eye-l", ".ch-eye-r", ".ch-arm-l", ".ch-arm-r", ".ch-leg-l", ".ch-leg-r"];

const NUMBER = String.raw`[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?`;
/** One arc's seven arguments by the SVG path grammar (flags are one character, so "0174.7" is 0, 1, 74.7). */
const ARC = new RegExp(String.raw`^[\s,]*(${NUMBER})[\s,]*(${NUMBER})[\s,]*(${NUMBER})[\s,]*([01])[\s,]*([01])[\s,]*(${NUMBER})[\s,]*(${NUMBER})`);

/** Reads the arguments of one A command (one or more arcs) or returns null when they are not well formed. */
function arcArguments(text: string): string[][] | null {
  const arcs: string[][] = [];
  let rest = text;
  while (rest.trim() !== "") {
    const match = ARC.exec(rest);
    if (match === null) return null;
    arcs.push(match.slice(1));
    rest = rest.slice(match[0].length);
  }
  return arcs.length > 0 ? arcs : null;
}

describe("readArt — every mascot's drawing", () => {
  it.each(IDS)("%s reads into an svg.ch root with every rig part", (id) => {
    const { template } = readArt(HEROES[id].art);
    expect(template.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(template.tagName).toBe("svg");
    expect(template.getAttribute("class")).toBe("ch");
    expect(template.getAttribute("viewBox")).toBe("0 0 200 240");
    for (const part of RIG_PARTS) expect(template.querySelector(part), `${id} ${part}`).not.toBeNull();
  });

  it.each(IDS)("%s carries no name of its own and no style attribute in its template", (id) => {
    const { template, styles } = readArt(HEROES[id].art);
    for (const attribute of ["aria-label", "role", "data-anim", "style"]) expect(template.hasAttribute(attribute), attribute).toBe(false);
    expect(template.querySelector("[style]")).toBeNull();
    expect(styles.length).toBeGreaterThan(0);
  });

  it.each(IDS)("%s has well-formed path data: every arc's two flags are single 0s or 1s (the size cut kept them)", (id) => {
    const { template } = readArt(HEROES[id].art);
    const arcs = [...template.querySelectorAll("path")].flatMap((path) => [...(path.getAttribute("d") ?? "").matchAll(/[Aa]([^A-Za-z]*)/g)].map((match) => match[1] ?? ""));
    for (const arc of arcs) expect(arcArguments(arc), `${id}: A${arc}`).not.toBeNull();
  });

  it("the duck turns round, the unicorn has a horn and MonkY a tail: the three optional shared parts", () => {
    expect(readArt(HEROES.duck.art).template.querySelector(".ch-turn > .ch-all")).not.toBeNull();
    expect(readArt(HEROES.monkey.art).template.querySelector(".ch-all .ch-tail")).not.toBeNull();
    expect(readArt(HEROES.unicorn.art).template.querySelector(".ch-head > .ch-horn")).not.toBeNull();
    expect(readArt(HEROES.unicorn.art).template.querySelector(".ch-fx-spark .ch-horn")).not.toBeNull();
  });

  it.each(MASCOTS.map((mascot) => [mascot.id, mascot] as const))("%s has exactly the optional rig parts mascots.ts declares", (id, mascot) => {
    const { template } = readArt(HEROES[id].art);
    const declared: readonly RigPart[] = "parts" in mascot ? mascot.parts : [];
    for (const part of ["turn", "horn", "tail"] as const satisfies readonly RigPart[]) expect(template.querySelector(`.ch-${part}`) !== null, `${id} .ch-${part}`).toBe(declared.includes(part));
  });

  it("the import kept the prototype build's fixes: the alien's .l-ab and the goof's --sy as a length", () => {
    expect(readArt(HEROES.alien.art).template.querySelector(".l-ab")).not.toBeNull();
    expect(readArt(HEROES.alien.art).template.querySelector(".l-b")).toBeNull();
    const goofSparks = readArt(HEROES["banana-goof"].art).styles.flatMap(({ declarations }) => declarations).filter(([property]) => property === "--sy");
    expect(goofSparks.length).toBeGreaterThan(0);
    for (const [, value] of goofSparks) expect(value).toMatch(/px$/);
  });
});

describe("cloneArt — styles through CSSOM", () => {
  it("a copy gets every inline style of the source as CSSOM values on the same element", () => {
    const art = readArt('<svg class="ch"><g class="ch-all" style="transform-origin:88px 228px"><g class="ch-fx-spark" style="--sx:96px;--sy:-34px;--ss:1.5"/></g></svg>');
    const copy = cloneArt(art);
    expect(copy.querySelector<SVGElement>(".ch-all")?.style.getPropertyValue("transform-origin")).toBe("88px 228px");
    const spark = copy.querySelector<SVGElement>(".ch-fx-spark");
    expect([spark?.style.getPropertyValue("--sx"), spark?.style.getPropertyValue("--sy"), spark?.style.getPropertyValue("--ss")]).toEqual(["96px", "-34px", "1.5"]);
    expect(art.template.querySelector("[style]")).toBeNull();
  });

  it("every copy is new and the template stays clean, so no copied style attribute ever meets the page's policy", () => {
    const art = readArt(HEROES.wizard.art);
    const first = cloneArt(art);
    const second = cloneArt(art);
    expect(first).not.toBe(second);
    expect(first.querySelectorAll("*").length).toBe(art.template.querySelectorAll("*").length);
    expect(art.template.querySelector("[style]")).toBeNull();
    const origins = [...first.querySelectorAll<SVGElement>("g")].map((part) => part.style.getPropertyValue("transform-origin")).filter((value) => value !== "");
    expect(origins.length).toBeGreaterThan(5);
  });
});

describe("readArt — refuses anything outside the subset", () => {
  it.each([
    ["an event handler", '<svg class="ch" onload="alert(1)"></svg>'],
    ["a link", '<svg class="ch"><g href="https://example.com"/></svg>'],
    ["an xlink", '<svg class="ch"><g xlink:href="#x"/></svg>'],
    ["a script", '<svg class="ch"><script></script></svg>'],
    ["a foreign object", '<svg class="ch"><foreignObject/></svg>'],
    ["an image", '<svg class="ch"><image/></svg>'],
    ["an entity", '<svg class="ch"><g class="a&amp;b"/></svg>'],
    ["a comment", '<svg class="ch"><!-- x --></svg>'],
    ["text", '<svg class="ch">hello</svg>'],
    ["single quotes", "<svg class='ch'></svg>"],
    ["a style with url()", '<svg class="ch"><g style="fill:url(#x)"/></svg>'],
    ["a style that is not a declaration", '<svg class="ch"><g style="color"/></svg>'],
    ["an attribute twice", '<svg class="ch"><g class="a" class="b"/></svg>'],
    ["a wrong closing tag", '<svg class="ch"><g></path></svg>'],
    ["an unclosed root", '<svg class="ch"><g/>'],
    ["two roots", '<svg class="ch"></svg><svg class="ch"></svg>'],
    ["a root other than svg", '<g class="ch"></g>'],
    ["an svg inside the svg", '<svg class="ch"><svg/></svg>'],
    ["nothing", ""],
  ])("refuses %s", (_, source) => {
    expect(() => readArt(source)).toThrow(/^hero art: /);
  });

  it("allows whitespace between tags and self-closing tags", () => {
    const { template } = readArt('\n<svg class="ch" viewBox="0 0 10 10">\n  <circle class="c-ink" r="2"/>\n  <g>\n<rect x="1" y="1" width="2" height="2" />\n</g>\n</svg>\n');
    expect([...template.querySelectorAll("*")].map((element) => element.tagName)).toEqual(["circle", "g", "rect"]);
  });
});
