// The static pages' stylesheets (SEO pass S-01, DECISIONS 2026-12-10): every page links the files it needs itself, in
// order, and no stylesheet chains another by @import (each link of a chain waited for the one before it). The built
// pages are checked in a browser by tests/e2e/static-page-styles.spec.ts.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pageFontFiles, pageFontsCss, subsetsOfText, toolPageFontPreloads } from "./page-fonts.ts";

const ROOT = join(import.meta.dirname, "..");
const ASSETS = join(import.meta.dirname, "page-assets");

/** Every stylesheet the static pages load, by its name in public/, with its text. */
const STYLESHEETS: Readonly<Record<string, string>> = {
  ...Object.fromEntries(readdirSync(ASSETS).filter((name) => name.endsWith(".css")).map((name) => [name, readFileSync(join(ASSETS, name), "utf8")])),
  "tokens.css": readFileSync(join(ROOT, "design", "tokens.css"), "utf8"),
  "scene.css": readFileSync(join(ROOT, "app", "src", "styles", "components", "scene.css"), "utf8"),
  "fonts.css": pageFontsCss(),
};

/** The stylesheets a page template links, in order, as names in public/. */
function linkedStylesheets(template: string): string[] {
  return [...template.matchAll(/<link rel="stylesheet" href="\/APP_BASE\/([^"]+)"/g)].map((match) => match[1] ?? "");
}

describe("the static pages' stylesheets", () => {
  it("chain nothing: no stylesheet holds an @import", () => {
    expect(Object.keys(STYLESHEETS).sort()).toEqual(["error-page.css", "fonts.css", "page.css", "scene.css", "tokens.css"]);
    for (const [name, text] of Object.entries(STYLESHEETS)) expect(text, name).not.toMatch(/^\s*@import\b/m);
  });

  it("are linked by each template itself: tokens, fonts, the error page's look, the page's own, then the sky", () => {
    expect(linkedStylesheets(readFileSync(join(ASSETS, "page.html"), "utf8"))).toEqual(["tokens.css", "fonts.css", "error-page.css", "page.css", "scene.css"]);
    expect(linkedStylesheets(readFileSync(join(ASSETS, "404.html"), "utf8"))).toEqual(["tokens.css", "fonts.css", "error-page.css", "scene.css"]);
  });
});

describe("the static pages' fonts", () => {
  it("write one @font-face per file, each pointing at its file under fonts/", () => {
    const files = pageFontFiles().map((f) => f.file);
    expect(files).toHaveLength(8);
    expect([...pageFontsCss().matchAll(/url\("\.\/fonts\/([^"]+)"\)/g)].map((match) => match[1])).toEqual(files);
  });

  it("preload on a tool page the headline's and the text's font in every subset their words above the fold use", () => {
    const hrefs = (display: string, text: string): string[] => toolPageFontPreloads("/", { display, text }).map((tag) => /href="([^"]+)"/.exec(tag)?.[1] ?? "");
    expect(hrefs("Quizmage Pub quiz maker", "Make a quiz.")).toEqual(["/fonts/manrope-latin-400-normal.woff2", "/fonts/unbounded-latin-700-normal.woff2"]);
    expect(hrefs("Quizmage Quiz erstellen: Quiz-Maker fürs Kneipenquiz", "Erstelle dein Quiz.")).toEqual(hrefs("Quizmage Pub quiz maker", "Make a quiz."));
    // G-02: a Bulgarian page's spaces, digits and "Quizmage" are Latin, so both subsets of both faces draw its first view.
    expect(hrefs("Quizmage Създател на куизове", "Направете куиз за 5 минути.")).toEqual([
      "/fonts/manrope-latin-400-normal.woff2",
      "/fonts/manrope-cyrillic-400-normal.woff2",
      "/fonts/unbounded-latin-700-normal.woff2",
      "/fonts/unbounded-cyrillic-700-normal.woff2",
    ]);
    for (const tag of toolPageFontPreloads("/app/", { display: "Създател", text: "Куиз" })) {
      expect(tag).toMatch(/^<link rel="preload" href="\/app\/fonts\/[^"]+" as="font" type="font\/woff2" crossorigin \/>$/);
      expect(pageFontsCss()).toContain(`./fonts/${tag.split("/fonts/")[1]?.split('"')[0] ?? "missing"}`);
    }
  });

  it("pick a text's subsets by the fonts' own unicode-range, as the browser does", () => {
    expect(subsetsOfText("Quiz")).toEqual(["latin"]);
    expect(subsetsOfText("Куиз")).toEqual(["cyrillic"]);
    expect(subsetsOfText("Куиз вечер")).toEqual(["latin", "cyrillic"]); // the space
    expect(subsetsOfText("№")).toEqual(["cyrillic"]); // U+2116, in the Cyrillic file only
    expect(subsetsOfText("")).toEqual([]);
  });
});
