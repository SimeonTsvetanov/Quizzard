import { expect, test, type Page } from "@playwright/test";
import { app } from "../../app.config.ts";
import { watchCsp } from "./support/csp.ts";

// The static pages' stylesheets in the build (SEO pass S-01, DECISIONS 2026-12-10): each kind of page — a tool page in
// every language, a policy page, tools/, the 404 page — links tokens, fonts and its look itself, no stylesheet chains
// another by @import, the page gets its tokens and its fonts, and the CSP lets all of it through. A tool page also
// preloads its headline's and its text's font in every alphabet its words use, fetched once.
test.use({ serviceWorkers: "block" });

/** The stylesheets every page of page.html links, in order; the 404 page has no page.css. */
const PAGE_STYLES = ["tokens.css", "fonts.css", "error-page.css", "page.css", "scene.css"];
const NOT_FOUND_STYLES = PAGE_STYLES.filter((name) => name !== "page.css");

const PAGES = [
  ...app.languages.map((lang) => ({ kind: `tool page (${lang})`, path: `${lang === "en" ? "" : `${lang}/`}quiz-maker/`, lang, styles: PAGE_STYLES })),
  { kind: "policy page", path: "privacy/", lang: "en", styles: PAGE_STYLES },
  { kind: "tools page", path: "tools/", lang: "en", styles: PAGE_STYLES },
  { kind: "404 page", path: "404.html?from=/missing-page", lang: "en", styles: NOT_FOUND_STYLES },
] as const;

/** The font files a page fetched, by name, as often as it fetched each. */
function watchFonts(page: Page): string[] {
  const fetched: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith(".woff2")) fetched.push(new URL(request.url()).pathname.split("/").pop() ?? "");
  });
  return fetched;
}

for (const { kind, path, lang, styles } of PAGES) {
  test(`${kind}: links its stylesheets itself, none chains another, and gets its tokens and fonts`, async ({ page, request }) => {
    const violations = await watchCsp(page);
    const fonts = watchFonts(page);
    await page.goto(`./${path}`);
    const linked = await page.locator('link[rel="stylesheet"]').evaluateAll((links) => links.map((link) => new URL((link as HTMLLinkElement).href).pathname));
    expect(linked).toEqual(styles.map((name) => `${app.basePath}${name}`));
    for (const href of linked) {
      const response = await request.get(href);
      expect(response.status(), href).toBe(200);
      expect(await response.text(), href).not.toMatch(/^\s*@import\b/m);
    }
    // Tokens: the page's background colour comes from tokens.css; fonts: the headline is drawn in the app's display font.
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--color-bg").trim())).not.toBe("");
    await expect(page.locator("h1")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const loaded = await page.evaluate(() => [...document.fonts].filter((face) => face.status === "loaded").map((face) => `${face.family.replaceAll('"', "")} ${face.weight}`));
    expect(loaded).toEqual(expect.arrayContaining(["Unbounded 700", "Manrope 400"]));
    const alphabet = lang === "bg" ? "cyrillic" : "latin";
    expect(fonts).toContain(`unbounded-${alphabet}-700-normal.woff2`);
    expect(new Set(fonts).size).toBe(fonts.length); // a preload and its @font-face share one fetch
    expect(violations).toEqual([]);
  });
}

/** Each subset of the headline's (Unbounded 700) and the text's (Manrope 400) face, by file: whether the page drew with it. */
async function subsetsDrawn(page: Page): Promise<Record<string, boolean>> {
  return page.evaluate(() => {
    // A face's unicode-range as numbers, so "U+0000-00FF" in the CSS and "U+0-FF" from the browser compare equal.
    const ranges = (text: string): string =>
      text.split(",").map((part) => part.trim().replace(/^U\+/i, "").split("-").map((hex) => parseInt(hex, 16)).join("-")).join(",");
    const key = (family: string, weight: string, range: string): string => `${family.replaceAll('"', "")} ${weight} ${ranges(range)}`;
    const loaded = new Set([...document.fonts].filter((face) => face.status === "loaded").map((face) => key(face.family, face.weight, face.unicodeRange)));
    const drawn: Record<string, boolean> = {};
    for (const sheet of [...document.styleSheets]) {
      for (const rule of [...sheet.cssRules]) {
        if (!(rule instanceof CSSFontFaceRule)) continue;
        const style = rule.style;
        const face = `${style.getPropertyValue("font-family").replaceAll('"', "")} ${style.getPropertyValue("font-weight")}`;
        if (face !== "Unbounded 700" && face !== "Manrope 400") continue;
        const file = /([^/"]+\.woff2)/.exec(style.getPropertyValue("src"))?.[1] ?? "";
        drawn[file] = loaded.has(key(style.getPropertyValue("font-family"), style.getPropertyValue("font-weight"), style.getPropertyValue("unicode-range")));
      }
    }
    return drawn;
  });
}

// Languages G-02 (DECISIONS 2026-12-11): the subsets come from the words above the fold, not from the language — a
// Bulgarian page's letters are Cyrillic, its spaces, digits and "Quizmage" Latin, so it preloads both; English and German
// need Latin only.
for (const lang of app.languages) {
  test(`tool page (${lang}): preloads the headline's and the text's font in every alphabet its words use, and uses each`, async ({ page }) => {
    const fonts = watchFonts(page);
    await page.goto(`./${lang === "en" ? "" : `${lang}/`}quiz-maker/`);
    const preloaded = await page.locator('link[rel="preload"][as="font"]').evaluateAll((links) => links.map((link) => new URL((link as HTMLLinkElement).href).pathname.split("/").pop() ?? ""));
    const alphabets = lang === "bg" ? ["cyrillic", "latin"] : ["latin"];
    const expected = alphabets.flatMap((alphabet) => [`manrope-${alphabet}-400-normal.woff2`, `unbounded-${alphabet}-700-normal.woff2`]);
    expect([...preloaded].sort()).toEqual(expected.sort());
    await page.evaluate(() => document.fonts.ready);
    // Fetched once: the preload and its @font-face share one fetch.
    for (const file of preloaded) expect(fonts.filter((one) => one === file), file).toHaveLength(1);
    // Nothing preloaded that the first view does not draw, and nothing of those two faces drawn without a preload.
    const drawn = await subsetsDrawn(page);
    for (const file of preloaded) expect(drawn[file], `${file} is drawn`).toBe(true);
    const late = fonts.filter((file) => /^(unbounded-.*-700|manrope-.*-400)-normal\.woff2$/.test(file) && !preloaded.includes(file));
    expect(late, "fetched after the CSS instead of with the HTML").toEqual([]);
    const used = Object.entries(drawn).filter(([, isDrawn]) => isDrawn).map(([file]) => file);
    expect(used.sort(), "every subset drawn was preloaded").toEqual([...preloaded].sort());
  });
}
