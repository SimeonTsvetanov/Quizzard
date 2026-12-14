import { expect, test, type Page, type Request } from "@playwright/test";
import { app as config, LANGUAGE_NAMES, type AppConfig } from "../../app.config.ts";
import { languagePath } from "../../scripts/seo.ts";

// Only the language on show is loaded (languages PLAN G-07): English is in Home's bundle; every other language's words
// (shell dictionary + first-load app.config texts) are one chunk, `assets/language-<lang>-<hash>.js`, that its own page
// preloads and nothing else requests. A switch in place waits for the chunk; one that fails leaves the app working in
// English. The long app texts load apart (long-texts.spec.ts).
const app: AppConfig = config;
const others = app.languages.slice(1);
const SAVED = `${app.id}:v1:lang`;
const CHUNK = /\/assets\/language-([a-z]{2})-[\w-]{8}\.js$/;

/** The Answer sheet's card name per language (its package's meta.ts), the shortest sign of a drawn Home. */
const SHEET_NAMES: Readonly<Record<string, string>> = { en: "Answer sheet", bg: "Лист за отговори", de: "Antwortbogen" };
const sheetName = (lang: string): string => SHEET_NAMES[lang] ?? `no sheet name for ${lang}`;

/** The path of the app in a language, as the address bar shows it. */
const pathOf = (lang: (typeof app.languages)[number]): string => `${app.basePath}${languagePath(app, lang)}`;

/** A language's choice in the open Settings sheet (a sheet that is closing stays in the page for a moment). */
const langChoice = (page: Page, lang: string) => page.locator(`dialog[data-dialog="settings"][open] label[for="lang-${lang}"]`);

/** The languages whose chunks this page asked for, in order. */
function watchChunks(page: Page): string[] {
  const asked: string[] = [];
  page.on("request", (request: Request) => {
    const lang = CHUNK.exec(new URL(request.url()).pathname)?.[1];
    if (lang !== undefined) asked.push(lang);
  });
  return asked;
}

/** Holds a language's chunk until `release()`: a slow network for one file. */
async function holdChunk(page: Page, lang: string): Promise<() => void> {
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(`**/assets/language-${lang}-*.js`, async (route) => {
    await held;
    await route.continue();
  });
  return release;
}

const sheetCard = (page: Page) => page.locator('[data-card="sheet"]');

test.describe("each address loads its own language's words and no other's", () => {
  test.skip(others.length === 0, "an app in one language has no language chunks");
  // No service worker: its precache fetches every chunk, which is what the offline test below relies on.
  test.use({ serviceWorkers: "block" });

  test("/ requests no language chunk; its page preloads none", async ({ page }) => {
    const asked = watchChunks(page);
    await page.goto("./");
    await expect(sheetCard(page)).toContainText(sheetName("en"));
    await expect(page.locator('link[rel="modulepreload"][href*="/assets/language-"]')).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    expect(asked).toEqual([]);
  });

  for (const lang of others) {
    test(`/${lang}/ preloads and requests only the ${lang} chunk, and draws in ${lang}`, async ({ page }) => {
      const asked = watchChunks(page);
      await page.goto(`./${languagePath(app, lang)}`);
      await expect(sheetCard(page)).toContainText(sheetName(lang));
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      const preloads = page.locator('link[rel="modulepreload"][href*="/assets/language-"]');
      await expect(preloads).toHaveCount(1);
      expect(CHUNK.exec((await preloads.getAttribute("href")) ?? "")?.[1]).toBe(lang);
      await page.waitForLoadState("networkidle");
      expect(asked).toEqual([lang]); // one request: the preload, reused by the app's import
    });
  }
});

test.describe("a switch in place", () => {
  test.skip(others.length < 2, "needs two languages besides English");
  test.use({ serviceWorkers: "block" });

  test("waits for the chunk, and rapid switching ends on the last choice", async ({ page }) => {
    const [first = "bg", second = "de"] = others;
    await page.goto("./");
    await expect(sheetCard(page)).toContainText(sheetName("en"));
    const release = await holdChunk(page, second);
    await page.evaluate(() => { location.hash = "#settings"; });
    await langChoice(page, second).click(); // its chunk is held: nothing changes yet
    await page.waitForTimeout(200);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await langChoice(page, first).click(); // the newer choice
    await expect(page.locator("html")).toHaveAttribute("lang", first);
    release(); // the older choice's chunk arrives last
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(200);
    await expect(page.locator("html")).toHaveAttribute("lang", first);
    expect(new URL(page.url()).pathname).toBe(pathOf(first));
    expect(await page.evaluate((key) => localStorage.getItem(key), SAVED)).toBe(JSON.stringify(first));
    await page.keyboard.press("Escape");
    await expect(sheetCard(page)).toContainText(sheetName(first));
  });
});

test.describe("a language chunk that fails to load", () => {
  test.skip(others.length === 0, "an app in one language has no language chunks");
  test.use({ serviceWorkers: "block" });

  for (const lang of others) {
    test(`at /${lang}/: the app works in English, says so once, saves nothing, and the next load tries again`, async ({ page }) => {
      await page.route(`**/assets/language-${lang}-*.js`, (route) => route.abort("internetdisconnected"));
      await page.goto(`./${languagePath(app, lang)}`);
      const note = `Couldn't load ${LANGUAGE_NAMES[lang]}. Showing English. Try again when you're online.`;
      await expect(page.getByRole("status").getByText(note)).toBeVisible();
      await expect(page.getByText(note)).toHaveCount(1);
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await expect(sheetCard(page)).toContainText(sheetName("en")); // Home works, in English
      await expect(page.locator("[data-menu-open]")).toHaveAttribute("aria-label", "Open menu");
      expect(new URL(page.url()).pathname).toBe(pathOf(lang)); // the address stays: a reload tries again
      expect(await page.evaluate((key) => localStorage.getItem(key), SAVED)).toBeNull();
      await sheetCard(page).click();
      await expect(page.locator('[data-miniapp="sheet"] [data-round]').getByRole("heading")).toHaveText("Round 1");
      await page.unroute(`**/assets/language-${lang}-*.js`);
      await page.goto(`./${languagePath(app, lang)}`);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(sheetCard(page)).toContainText(sheetName(lang));
      await expect(page.getByText(note)).toHaveCount(0);
    });
  }

  test("a switch whose chunk fails: the page reloads once like any lazy part, then the second failure is said and English stays", async ({ page }) => {
    const [lang = "de"] = others;
    await page.route(`**/assets/language-${lang}-*.js`, (route) => route.abort("internetdisconnected"));
    await page.goto("./");
    await page.evaluate(() => { location.hash = "#settings"; });
    await Promise.all([page.waitForEvent("load"), langChoice(page, lang).click()]); // app/src/pwa.ts: one reload for a failed chunk
    await expect(sheetCard(page)).toContainText(sheetName("en"));
    await page.evaluate(() => { location.hash = "#settings"; });
    await langChoice(page, lang).click();
    const note = `Couldn't load ${LANGUAGE_NAMES[lang]}. Showing English. Try again when you're online.`;
    await expect(page.getByRole("status").getByText(note)).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator('dialog[data-dialog="settings"][open] #lang-en')).toBeChecked(); // Settings drawn again, English still chosen
    expect(new URL(page.url()).pathname).toBe(pathOf("en"));
    expect(await page.evaluate((key) => localStorage.getItem(key), SAVED)).toBeNull();
  });
});

test.describe("the Answer sheet loads only the language on show", () => {
  test.skip(!others.includes("de") || !others.includes("bg"), "written for German and Bulgarian");
  test.use({ serviceWorkers: "block" });
  const SHEET_LANGUAGE_CHUNK = /\/assets\/miniapp-sheet-(?:help-)?([a-z]{2})-[\w-]{8}\.js$/;

  test("German words and German Help, no other language's; a switch in place redraws it", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (request) => {
      const match = SHEET_LANGUAGE_CHUNK.exec(new URL(request.url()).pathname);
      if (match) asked.push(match[0].split("/").pop()?.replace(/-[\w-]{8}\.js$/, "") ?? "");
    });
    await page.goto(`./${languagePath(app, "de")}#/sheet`);
    const heading = page.locator('[data-miniapp="sheet"] [data-round]').getByRole("heading");
    await expect(heading).toHaveText("Runde 1");
    await page.evaluate(() => { location.hash = "#help"; });
    const section = page.locator('dialog[data-dialog="help"][open] [data-help-tool="sheet"]');
    await expect(section).toContainText("Schreib die Antwort deines Teams in die erste Zeile"); // the sheet's help-de.ts (the sentence goes on with the phone's writing panel since 0.60.0)
    expect(asked.sort()).toEqual(["miniapp-sheet-de", "miniapp-sheet-help-de"]);
    await page.keyboard.press("Escape");
    await page.evaluate(() => { location.hash = "#settings"; });
    await langChoice(page, "bg").click();
    await page.keyboard.press("Escape");
    await expect(heading).toHaveText("Рунд 1");
    expect(asked.sort()).toEqual(["miniapp-sheet-bg", "miniapp-sheet-de", "miniapp-sheet-help-de"]);
  });
});

test.describe("offline", () => {
  test.skip(others.length === 0, "an app in one language has no language chunks");

  test("after the first visit every language chunk is saved: a switch works offline", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "Service workers are Chromium-only in Playwright");
    await page.goto("./");
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.reload(); // the first load is not controlled yet: the worker takes pages from their next load
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    await expect(sheetCard(page)).toContainText(sheetName("en"));
    await context.setOffline(true);
    for (const lang of others) {
      await page.evaluate(() => { location.hash = "#settings"; });
      await langChoice(page, lang).click();
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await page.keyboard.press("Escape");
      // The sheet clears its #settings in its "close" event, a task after Escape: naming the same hash before that is
      // no navigation and the next round's sheet would never open (seen 3 times in 30 under load, 2026-12-10).
      await expect(page).not.toHaveURL(/#settings$/);
      await expect(sheetCard(page)).toContainText(sheetName(lang));
    }
    await expect(page.getByText(/^Couldn't load/)).toHaveCount(0);
    await context.setOffline(false);
  });
});
