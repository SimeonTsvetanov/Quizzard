// The 404 / offline page (scripts/page-assets/404.html + error-page.js) carries every other language of the app in
// `data-<code>` attributes and its two tab titles in error-page.js `TITLES`: each language has all of them.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_LANGUAGES } from "../app.config.ts";

const ASSETS = new URL("./page-assets/", import.meta.url);
const page = readFileSync(new URL("404.html", ASSETS), "utf8");
const script = readFileSync(new URL("error-page.js", ASSETS), "utf8");
const others = APP_LANGUAGES.filter((lang) => lang !== "en");

/** How many elements carry an attribute. */
const count = (attribute: string): number => page.split(` ${attribute}="`).length - 1;

describe("the 404 page's languages", () => {
  it.each(others)("%s translates every text and the offline title", (lang) => {
    expect(count(`data-${lang}`)).toBe(count("data-bg"));
    expect(count(`data-${lang}-offline`)).toBe(count("data-ep-offline-text"));
    expect(count("data-bg")).toBeGreaterThan(5);
  });

  it.each(others)("%s has both tab titles in error-page.js", (lang) => {
    expect(script).toMatch(new RegExp(`\\b${lang}: \\{ missing: "[^"]+ ", offline: "[^"]+ " \\}`));
  });
});
