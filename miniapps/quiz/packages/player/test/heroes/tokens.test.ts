// The rules of the heroes' CSS import (heroes PLAN §1.3–1.4): no var() fallbacks, literal colours only in
// palette.css, a default on .ch for every per-figure value, keyframes named ch-…, and the team colours that
// TS sets matching the palette's default. The token check itself (zero findings) runs from the repo's tools
// project, which can import scripts/: scripts/heroes-tokens.test.ts.
import { readFileSync, readdirSync } from "node:fs";
import postcss from "postcss";
import { describe, expect, it } from "vitest";
import { TEAM_COLOURS } from "../../src/heroes/catalogue.ts";
import { ANIMATIONS } from "../../src/heroes/rig/play.ts";

const FOLDER = new URL("../../src/heroes/styles/", import.meta.url).pathname;
const STYLES = readdirSync(FOLDER)
  .filter((name) => name.endsWith(".css"))
  .map((name) => ({ path: `${FOLDER}${name}`, css: readFileSync(`${FOLDER}${name}`, "utf8") }));
const text = (name: string): string => STYLES.find((file) => file.path.endsWith(`/${name}`))?.css ?? "";

describe("the heroes' stylesheets", () => {
  it("are the five of H-01 (and more later), each in the components layer", () => {
    expect(STYLES.map((file) => file.path.split("/").at(-1))).toEqual(expect.arrayContaining(["figure.css", "pack.css", "paint.css", "palette.css", "rig.css"]));
    for (const { path, css } of STYLES.filter((file) => !file.path.endsWith("/index.css"))) expect(postcss.parse(css).nodes.filter((node) => node.type !== "comment").map((node) => (node.type === "atrule" ? `@${node.name} ${node.params}` : node.type)), path).toEqual(["@layer components"]);
  });

  it("are all imported by index.css, the palette first, and index.css holds nothing but those imports", () => {
    const imports = postcss.parse(text("index.css")).nodes.filter((node) => node.type !== "comment").map((node) => (node.type === "atrule" && node.name === "import" ? node.params : node.type));
    const others = STYLES.map((file) => file.path.split("/").at(-1) ?? "").filter((name) => name !== "index.css");
    expect(imports.map((params) => params.replace(/^"\.\/(.+)"$/, "$1")).sort()).toEqual(others.sort());
    expect(imports[0]).toBe('"./palette.css"');
  });

  it("have no var() fallbacks: every value has one declared default", () => {
    for (const { path, css } of STYLES) {
      postcss.parse(css).walkDecls((declaration) => {
        expect(declaration.value, `${path} ${declaration.prop}`).not.toMatch(/var\(\s*--[\w-]+\s*,/);
      });
    }
  });

  it("keep literal colours in palette.css only (the rig's and the paint's literals became tokens)", () => {
    for (const { path, css } of STYLES.filter((file) => !file.path.endsWith("/palette.css"))) {
      expect(css.match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\(/gi) ?? [], path).toEqual([]);
    }
    expect(text("rig.css")).toContain("stroke:var(--qh-ink)");
    expect(text("rig.css")).toContain(".ch-shadow{fill:var(--qh-shadow)");
    expect(text("paint.css")).toContain(".l-w{stroke:var(--qh-white)");
    expect(text("paint.css")).toContain(".b-y{fill:var(--qh-banana)}");
  });

  it("declare on .ch a default for every value TS or the art sets per figure", () => {
    const defaults = new Set<string>();
    postcss.parse(text("rig.css")).walkRules(".ch", (rule) => {
      rule.walkDecls(/^--/, (declaration) => {
        defaults.add(declaration.prop);
      });
    });
    const perFigure = ["--d", "--ch-pose", "--ch-sw", "--sx", "--sy", "--ss", "--bx", "--by", "--fx-ox", "--fx-oy", "--ch-wave-x", "--ch-wave-y", "--c-hat", "--c-hatd"];
    expect([...defaults].sort()).toEqual(expect.arrayContaining(perFigure.sort()));
    expect(text("pack.css")).toContain(".ch{--ch-air:0s}");
    expect(text("rig.css")).toContain("--c-hat:var(--qh-team-0);--c-hatd:var(--qh-team-0-d)");
  });

  it("name every keyframe ch-… (the rig's own prefix; names are global in the app)", () => {
    const names = STYLES.flatMap(({ css }) => [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((match) => match[1] ?? ""));
    expect(names.length).toBeGreaterThan(160);
    expect(names.filter((name) => !name.startsWith("ch-"))).toEqual([]);
    expect(new Set(names).size).toBe(names.length);
  });

  it("carry only what a scene plays: every data-anim is one of play()'s animations, every keyframe is used (heroes PLAN Risk 1)", () => {
    const css = STYLES.map((file) => file.css).join("\n");
    const anims = new Set([...css.matchAll(/data-anim=([\w-]+)/g)].map((match) => match[1] ?? ""));
    expect([...anims].sort()).toEqual(Object.keys(ANIMATIONS).sort());
    const used = new Set([...css.matchAll(/animation(?:-name)?:([^;}]+)/g)].flatMap((match) => [...(match[1] ?? "").matchAll(/\bch-[\w-]+/g)].map((name) => name[0])));
    const unused = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((match) => match[1] ?? "").filter((name) => !used.has(name));
    expect(unused).toEqual([]);
  });

  it("use !important only inside the reduced-motion blocks", () => {
    for (const { path, css } of STYLES) {
      postcss.parse(css).walkDecls((declaration) => {
        if (!declaration.important) return;
        const media = declaration.parent?.parent;
        expect(media?.type === "atrule" ? media.params : "", path).toContain("prefers-reduced-motion");
      });
    }
  });
});

describe("the team colours", () => {
  it("are thirteen distinct pairs of hex colours", () => {
    expect(TEAM_COLOURS).toHaveLength(13);
    expect(new Set(TEAM_COLOURS.map(({ main }) => main.toLowerCase())).size).toBe(13);
    for (const { main, dark } of TEAM_COLOURS) expect([main, dark].every((colour) => /^#[0-9A-F]{6}$/.test(colour))).toBe(true);
  });

  it("start with the prototype's pairs and the five new colours of the plan, and end with the thirteenth team's magenta (0.77.0)", () => {
    expect(TEAM_COLOURS.map(({ main }) => main)).toEqual(["#4E8FE0", "#E5484D", "#D9A520", "#F7D046", "#8EE06B", "#5CC8FF", "#FF8FC8", "#7C5CFF", "#FF8A3D", "#1FB5A8", "#B07A4F", "#C8CED9", "#DB2BC6"]);
  });

  it("colour 0 is the default of a figure in the palette", () => {
    const palette = text("palette.css");
    expect(/--qh-team-0:\s*(#\w+)/.exec(palette)?.[1]?.toUpperCase()).toBe(TEAM_COLOURS[0]?.main);
    expect(/--qh-team-0-d:\s*(#\w+)/.exec(palette)?.[1]?.toUpperCase()).toBe(TEAM_COLOURS[0]?.dark);
  });
});
