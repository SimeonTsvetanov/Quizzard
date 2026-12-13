import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { app as config, type AppConfig } from "../../app.config.ts";
import { languagePath } from "../../scripts/seo.ts";
import { breaksInsideWords, renderedLines, sideways } from "./support/lines.ts";

// The shell after the layout review of the German version (2026-12-09, languages PLAN G-04): What's new draws the
// changelog's links and never scrolls sideways; the Answer sheet's tile breaks only at the seam of "Antwort-bogen";
// a German tool page's heading never breaks inside a word at 320 px; the language choice in Settings has equal
// segments and survives WCAG 1.4.12 text spacing. Measured, not looked at (support/lines.ts).
const app: AppConfig = config;
test.use({ serviceWorkers: "block" });

const GERMAN = `./${languagePath(app, "de")}`;

/** The releases What's new shows, as the generator wrote them for the dialog (scripts/changelog-window.ts). */
const CHANGELOG = JSON.parse(readFileSync(new URL("../../app/src/generated/changelog.json", import.meta.url), "utf8")) as readonly { version: string; items: readonly string[] }[];
/**
 * A release whose lines carry links, put in front of the real ones (the What's new chunk is answered with both): the
 * link checks always have links to read, whatever the window of releases shows. Read from the data before, they
 * passed with nothing checked once no release on show had a link (audit 2026-12-11 G-13).
 */
const LINKED_RELEASE = {
  version: "9.9.9",
  date: "2026-12-11",
  items: ["**Links in a line:** read the [page of the quiz maker](https://quizmage.com/quiz-maker/) or every [release on GitHub](https://github.com/SimeonTsvetanov/Quizzard/releases)."],
};
/** What the dialog shows in these tests: the linked release, then the real ones. */
const SHOWN = [LINKED_RELEASE, ...CHANGELOG];
/** Every `[text](https://…)` of the linked release: what its links must be. */
const LINKS = LINKED_RELEASE.items.flatMap((item) => [...item.matchAll(/\[([^\]]+)\]\((https:[^)]+)\)/g)].map(([, text, href]) => ({ text, href })));
/** The What's new chunk (`changelog-<hash>.js`), not the code that draws its lines (`changelog-line-<hash>.js`). */
const CHANGELOG_CHUNK = /\/assets\/changelog-(?!line-)[^/]+\.js$/;

/** WCAG 1.4.12 text spacing, put in through the CSSOM (the page's Content Security Policy refuses a <style> element). */
async function spaceText(page: Page): Promise<void> {
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync("* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }");
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
}

test.describe("What's new after an update, on a 320 px phone", () => {
  test.use({ viewport: { width: 320, height: 640 } });
  test.beforeEach(async ({ context }) => {
    // Seen an older version: the "Updated to …" note offers What's new (it opened by itself before DECISIONS 2026-12-13).
    await context.addInitScript(() => { localStorage.setItem("quizzard:v1:last-seen-version", JSON.stringify("0.57.0")); });
    await context.route(CHANGELOG_CHUNK, (route) => route.fulfill({ contentType: "text/javascript", body: `export default ${JSON.stringify(SHOWN)};` }));
  });

  for (const lang of app.languages) {
    test(`${lang}: the lines show their links, never the Markdown, and nothing scrolls sideways`, async ({ page }) => {
      expect(LINKS).toHaveLength(2);
      await page.goto(`./${languagePath(app, lang)}`);
      await page.locator(".toast").filter({ hasText: app.version }).getByRole("button").click();
      const dialog = page.locator('dialog[data-dialog="whats-new"][open]');
      await expect(dialog).toBeVisible();
      await expect(dialog.locator("section")).toHaveCount(SHOWN.length);
      const release = dialog.locator("section").filter({ has: page.locator("h3", { hasText: LINKED_RELEASE.version }) });
      await expect(release.locator("a")).toHaveCount(LINKS.length);
      for (const [index, link] of LINKS.entries()) {
        const anchor = release.locator("a").nth(index);
        await expect(anchor).toHaveText(link.text ?? "");
        await expect(anchor).toHaveAttribute("href", link.href ?? "");
        await expect(anchor).toHaveAttribute("rel", "noopener");
      }
      await expect(dialog).not.toContainText("](");
      await expect(dialog).not.toContainText("**");
      expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
      expect(await dialog.locator(".sheet-body").evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
      expect(await sideways(page)).toBe(0);
    });
  }
});

for (const width of [360, 390, 640]) {
  test(`German Home at ${String(width)} px: "Antwortbogen" breaks only at its seam, and is still named "Antwortbogen"`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(GERMAN);
    const tile = page.locator('[data-card="sheet"]');
    await expect(tile).toBeVisible();
    const lines = await renderedLines(tile.locator('.launcher-name [aria-hidden="true"]'));
    expect([["Antwortbogen"], ["Antwort", "bogen"]], lines.join("|")).toContainEqual(lines);
    // The name a screen reader gets — the tool's name, then its tagline where the tile shows one (from 600 px) — also
    // from Chromium's own tree, which keeps a soft hyphen that Playwright's reading would drop.
    const tagline = tile.locator(".launcher-tagline");
    const name = (await tagline.isVisible()) ? `Antwortbogen ${await tagline.innerText()}` : "Antwortbogen";
    expect(await tagline.isVisible()).toBe(width > 600);
    await expect(tile).toHaveAccessibleName(name);
    const session = await page.context().newCDPSession(page);
    const { nodes } = (await session.send("Accessibility.getFullAXTree")) as { nodes: { role?: { value?: string }; name?: { value?: string } }[] };
    const names = nodes.filter((node) => node.role?.value === "link").map((node) => node.name?.value ?? "");
    expect(names).toContain(name);
    expect(names.filter((name) => name.includes("\u00AD"))).toEqual([]);
  });
}

test.describe("German tool pages on a 320 px phone", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  for (const tool of app.toolPages) {
    test(`${tool.slug}: the heading breaks between words only, and the page scrolls only up and down`, async ({ page }) => {
      await page.goto(`${GERMAN}${tool.slug}/`);
      const lines = await renderedLines(page.locator("h1"));
      expect(lines.length).toBeGreaterThan(0);
      expect(breaksInsideWords(lines), lines.join("|")).toEqual([]);
      expect(await sideways(page)).toBe(0);
    });
  }
});

/** The language choice's segments in the open Settings sheet, as "width×height" rounded to whole pixels. */
async function segments(page: Page): Promise<string[]> {
  return page.locator('dialog[data-dialog="settings"][open] fieldset:has(#lang-en) label').evaluateAll((labels) =>
    labels.map((label) => { const box = label.getBoundingClientRect(); return `${String(Math.round(box.width))}×${String(Math.round(box.height))}`; }));
}

for (const lang of app.languages) {
  for (const width of [320, 360]) {
    test(`${lang} Settings at ${String(width)} px: the language segments are equal, whole words, and stay inside with text spacing`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 });
      await page.goto(`./${languagePath(app, lang)}#settings`);
      const sheet = page.locator('dialog[data-dialog="settings"][open]');
      await expect(sheet.locator('label[for="lang-de"]')).toHaveText("Deutsch (Beta)");
      const sizes = await segments(page);
      expect(new Set(sizes).size, sizes.join(" ")).toBe(1);
      for (const label of await sheet.locator("fieldset.segmented label").all()) {
        expect(breaksInsideWords(await renderedLines(label)), await label.innerText()).toEqual([]);
      }
      await spaceText(page);
      const spaced = await segments(page);
      expect(new Set(spaced).size, spaced.join(" ")).toBe(1);
      expect(await sheet.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
      expect(await sheet.locator(".sheet-body").evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
      expect(await sideways(page)).toBe(0);
    });
  }
}
