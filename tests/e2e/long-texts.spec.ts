import { expect, test, type Page, type Request } from "@playwright/test";
import { LANGUAGE_NAMES, app as config, textsOf, type AppConfig, type AppLang } from "../../app.config.ts";
import { withLanguagesFilled } from "../../scripts/languages-phrase.ts";
import { languagePath } from "../../scripts/seo.ts";

// The long app texts (description, Home's sentence about the app, Help's texts, the FAQ) are in no language's first
// load (DECISIONS 2026-12-14): each language's page has them in its HTML from the build, so a cold load of a language's
// own address neither asks for them nor redraws them; a switch in place waits for the language's long texts with its
// dictionary and translates the page in one step; Help and About load them when opened. Each is
// `assets/long-texts-<lang>-<hash>.js`, precached like every chunk.
// The texts as the build writes them: language lists and names filled.
const app: AppConfig = withLanguagesFilled(config);
const others = app.languages.slice(1);
const SAVED = `${app.id}:v1:lang`;
const LONG_CHUNK = /\/assets\/long-texts-([a-z]{2})-[\w-]{8}\.js$/;

/** The path of the app in a language, as the address bar shows it. */
const pathOf = (lang: AppLang): string => `${app.basePath}${languagePath(app, lang)}`;

/** A language's choice in the open Settings sheet (a sheet that is closing stays in the page for a moment). */
const langChoice = (page: Page, lang: string) => page.locator(`dialog[data-dialog="settings"][open] label[for="lang-${lang}"]`);

/** Home's first FAQ question and its sentence about the app ("How it works"). */
const firstQuestion = (page: Page) => page.locator("[data-text=faq] summary").first();
const aboutSentence = (page: Page) => page.locator(".how [data-text=about]");

/** The languages whose long texts this page asked for, in order. */
function watchLongTexts(page: Page): string[] {
  const asked: string[] = [];
  page.on("request", (request: Request) => {
    const lang = LONG_CHUNK.exec(new URL(request.url()).pathname)?.[1];
    if (lang !== undefined) asked.push(lang);
  });
  return asked;
}

/** Expects Home's long texts in `lang`: every FAQ question and the sentence about the app. */
async function expectLongTexts(page: Page, lang: AppLang): Promise<void> {
  const texts = textsOf(app, lang);
  await expect(page.locator("html")).toHaveAttribute("lang", lang);
  await expect(page.locator("[data-text=faq] summary")).toHaveText(texts.faq.map((f) => f.q));
  await expect(aboutSentence(page)).toHaveText(texts.about);
  await expect(page.locator("[data-text=description]")).toHaveText(texts.description);
}

/** Opens Settings and picks a language; returns once the page is in it. */
async function switchTo(page: Page, lang: AppLang): Promise<void> {
  await page.evaluate(() => { location.hash = "#settings"; });
  await langChoice(page, lang).click();
  await expect(page.locator("html")).toHaveAttribute("lang", lang);
  await page.keyboard.press("Escape");
  // The sheet clears its #settings in its "close" event, a task after Escape (language-chunks.spec.ts).
  await expect(page).not.toHaveURL(/#settings$/);
}

test.describe("a cold load of a language's own address", () => {
  // No service worker: its precache fetches every chunk.
  test.use({ serviceWorkers: "block" });

  for (const lang of app.languages) {
    test(`${lang}: no long texts are asked for and the FAQ, the description and "How it works" are never redrawn`, async ({ page }) => {
      // Any removal inside a long text's element after the parser put it there is a redraw (the parser only adds).
      await page.addInitScript(() => {
        const counter = window as unknown as { longRedraws: number };
        counter.longRedraws = 0;
        new MutationObserver((records) => {
          for (const record of records) {
            const target = record.target instanceof Element ? record.target : record.target.parentElement;
            if (record.removedNodes.length > 0 && target?.closest("[data-text=faq], [data-text=about], [data-text=description]")) counter.longRedraws += 1;
          }
        }).observe(document, { childList: true, subtree: true, characterData: true });
      });
      const asked = watchLongTexts(page);
      await page.goto(`./${languagePath(app, lang)}`);
      await expect(page.locator("[data-menu-open]")).toHaveAttribute("aria-label", /\S/);
      await expectLongTexts(page, lang);
      await page.waitForLoadState("networkidle");
      expect(asked).toEqual([]);
      expect(await page.evaluate(() => (window as unknown as { longRedraws: number }).longRedraws)).toBe(0);
    });
  }
});

test.describe("a switch in place translates the long texts with the rest", () => {
  test.skip(others.length === 0, "an app in one language has no switch");
  test.use({ serviceWorkers: "block" });

  for (const lang of others) {
    test(`Settings to ${lang} and back: the FAQ and "How it works" follow`, async ({ page }) => {
      const asked = watchLongTexts(page);
      await page.goto("./");
      await expectLongTexts(page, "en");
      await switchTo(page, lang);
      await expectLongTexts(page, lang);
      expect(new URL(page.url()).pathname).toBe(pathOf(lang));
      await switchTo(page, "en");
      await expectLongTexts(page, "en");
      expect(asked).toEqual([lang, "en"]); // English's own page had them; once the page showed another's, they came back from their chunk
    });

    test(`the footer's ${lang} link translates the FAQ and "How it works"`, async ({ page }) => {
      await page.goto("./");
      const link = page.locator(`.app-footer a[data-lang="${lang}"]`);
      test.skip(!(await link.isVisible()), "the footer is hidden on phones: the language is in Settings there");
      await link.click();
      await expectLongTexts(page, lang);
      await page.locator('.app-footer a[data-lang="en"]').click();
      await expectLongTexts(page, "en");
    });

    test(`a saved ${lang} choice opened at the app's own address shows that language's FAQ and "How it works"`, async ({ page }) => {
      await page.addInitScript(([key, value]) => { localStorage.setItem(key ?? "", value ?? ""); }, [SAVED, JSON.stringify(lang)]);
      const asked = watchLongTexts(page);
      await page.goto("./");
      await expectLongTexts(page, lang);
      expect(new URL(page.url()).pathname).toBe(pathOf(lang));
      expect(asked).toEqual([lang]);
    });
  }

  test("until the long texts are in, the page stays whole in the language before; then it changes in one step", async ({ page }) => {
    const [lang = "de"] = others;
    await page.goto("./");
    await expectLongTexts(page, "en");
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(`**/assets/long-texts-${lang}-*.js`, async (route) => {
      await held;
      await route.continue();
    });
    await page.evaluate(() => { location.hash = "#settings"; });
    const dictionary = page.waitForResponse((response) => new RegExp(`/assets/language-${lang}-[\\w-]{8}\\.js$`).test(new URL(response.url()).pathname));
    await langChoice(page, lang).click();
    await (await dictionary).finished(); // its dictionary is in; the long texts are held
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("[data-menu-open]")).toHaveAttribute("aria-label", "Open menu");
    await expect(firstQuestion(page)).toHaveText(textsOf(app, "en").faq[0]?.q ?? "missing");
    expect(new URL(page.url()).pathname).toBe(pathOf("en"));
    release();
    await expectLongTexts(page, lang);
    await expect(page.locator(`dialog[data-dialog="settings"][open] #lang-${lang}`)).toBeChecked();
  });
});

test.describe("Help and About read the long texts of the language on show", () => {
  test.use({ serviceWorkers: "block" });

  for (const lang of app.languages) {
    test(`${lang}: Help's quick start, features and FAQ and About's description, from that language's long texts alone`, async ({ page }) => {
      const texts = textsOf(app, lang);
      const asked = watchLongTexts(page);
      await page.goto(`./${languagePath(app, lang)}#help`);
      const help = page.locator('dialog[data-dialog="help"][open]');
      await expect(help).toContainText(texts.description);
      await expect(help).toContainText(texts.help.steps[0] ?? "missing");
      await expect(help).toContainText(texts.help.features[0]?.name ?? "missing");
      for (const item of texts.faq) await expect(help).toContainText(item.q);
      await page.keyboard.press("Escape");
      await expect(help).toHaveCount(0);
      await page.evaluate(() => { location.hash = "#about"; });
      await expect(page.locator('dialog[data-dialog="about"][open]')).toContainText(texts.description);
      expect(asked).toEqual([lang]); // once, for both
    });
  }
});

test.describe("offline before the app is saved for offline use", () => {
  test.skip(others.length === 0, "an app in one language has no switch");
  // No service worker: the first visit before it controls the page; only the network brings a chunk.
  test.use({ serviceWorkers: "block" });

  test("a switch to English from a language's page, the connection lost: a note, no reload, the page whole in its language", async ({ page, context }) => {
    const [lang = "bg"] = others;
    await page.goto(`./${languagePath(app, lang)}`);
    await expectLongTexts(page, lang);
    await page.evaluate(() => { location.hash = "#settings"; }); // Settings' own chunk is not the part under test
    await expect(langChoice(page, "en")).toBeVisible();
    let navigations = 0;
    page.on("framenavigated", (frame) => { if (frame === page.mainFrame()) navigations += 1; });
    const failed = page.waitForEvent("requestfailed", (request) => LONG_CHUNK.exec(new URL(request.url()).pathname)?.[1] === "en");
    await context.setOffline(true);
    await langChoice(page, "en").click();
    await failed;
    await expect(page.locator(".toast").filter({ hasText: LANGUAGE_NAMES.en }).filter({ hasText: LANGUAGE_NAMES[lang] })).toBeVisible();
    await expectLongTexts(page, lang);
    await expect(page.locator("[data-menu-open]")).not.toHaveAttribute("aria-label", "Open menu");
    await expect(page.locator(`dialog[data-dialog="settings"][open] #lang-${lang}`)).toBeChecked();
    expect(new URL(page.url()).pathname).toBe(pathOf(lang));
    expect(navigations).toBe(0);
    await context.setOffline(false);
  });
});

test.describe("offline", () => {
  test.skip(others.length === 0, "an app in one language has no switch");

  test("after the first visit every language's long texts are saved: a switch and Help work offline", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "Service workers are Chromium-only in Playwright");
    await page.goto("./");
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.reload(); // the first load is not controlled yet: the worker takes pages from their next load
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    await context.setOffline(true);
    for (const lang of [...others, "en" as const]) {
      await switchTo(page, lang);
      await expectLongTexts(page, lang);
      await page.evaluate(() => { location.hash = "#help"; });
      await expect(page.locator('dialog[data-dialog="help"][open]')).toContainText(textsOf(app, lang).faq[0]?.q ?? "missing");
      await page.keyboard.press("Escape");
      await expect(page).not.toHaveURL(/#help$/);
    }
    await expect(page.getByText(/^Couldn't load/)).toHaveCount(0);
    await context.setOffline(false);
  });
});
