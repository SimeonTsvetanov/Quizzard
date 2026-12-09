import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { app as config, languageChoiceName, type AppConfig } from "../../app.config.ts";
import { languagePath } from "../../scripts/seo.ts";

// German on show (docs/languages/PLAN.md G-05, G-06; release 0.58.0): its Home and tool pages pass axe, scroll only
// up and down on a 320 px phone, and carry the "beta" mark of SPEC D3 — "Deutsch (Beta)" wherever a person chooses the
// language, and one quiet line on German Home that opens Report a problem. English and Bulgarian show none of it.
// One list decides which languages are beta: app.config `betaLanguages`.
const app: AppConfig = config;
test.use({ serviceWorkers: "block" });

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const GERMAN = `./${languagePath(app, "de")}`;
const BETA_LINE = "Die deutsche Fassung ist neu. Fehler gefunden? Problem melden";

/** Waits until Home has drawn its cards and every animation that ends has ended (axe reads final colours). */
async function settled(page: Page): Promise<void> {
  await expect(page.locator("[data-launcher]")).not.toHaveAttribute("aria-busy", "true");
  await page.evaluate(() =>
    Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity).map((one) => one.finished.catch(() => undefined))),
  );
}

/** The serious and critical axe findings of the page. */
async function seriousViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id);
}

/** How far the page scrolls sideways (0 = not at all). */
const sideways = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("German is marked beta in the one list, and only German", () => {
  expect(app.betaLanguages).toEqual(["de"]);
  expect(app.languages.map((lang) => languageChoiceName(app, lang))).toEqual(["English", "Български", "Deutsch (Beta)"]);
});

test("German Home shows the beta line near the bottom; its link opens Report a problem", async ({ page }) => {
  await page.goto(GERMAN);
  await settled(page);
  const line = page.locator("[data-beta-note]");
  await line.scrollIntoViewIfNeeded();
  await expect(line).toBeVisible();
  await expect(line).toHaveText(BETA_LINE);
  // Under the FAQ, the last part of Home.
  expect(await line.evaluate((el) => el.previousElementSibling?.classList.contains("faq-list"))).toBe(true);
  await line.getByRole("link", { name: "Problem melden" }).click();
  await expect(page.locator('dialog[data-dialog="report"][open]')).toBeVisible();
});

test("the served German page carries the beta line without JavaScript; the English and Bulgarian ones keep it hidden", async ({ request }) => {
  const german = await (await request.get(GERMAN)).text();
  expect(german).toMatch(/<p class="beta-note" data-beta-note="">/);
  // Without JavaScript its link still leads somewhere: a new issue on GitHub, like the 404 page's report link (code
  // review 2026-12-09); with JavaScript data-action="report" opens Report a problem instead (test above).
  const link = /<p class="beta-note"[^>]*>.*?<a href="([^"]+)" data-action="report"/.exec(german)?.[1]?.replaceAll("&amp;", "&");
  expect(link).toBe(`${app.repo}/issues/new?template=bug_report.yml&title=%5BProblem%5D%20`);
  for (const lang of ["en", "bg"] as const) {
    const html = await (await request.get(`./${languagePath(app, lang)}`)).text();
    expect(html, lang).toMatch(/<p class="beta-note" data-beta-note(="")? hidden(="")?>/);
  }
});

for (const lang of ["en", "bg"] as const) {
  test(`${lang}: Home shows nothing of the beta mark but the longer language list`, async ({ page }) => {
    await page.goto(`./${languagePath(app, lang)}`);
    await settled(page);
    await expect(page.locator("[data-beta-note]")).toBeHidden();
    await expect(page.locator('.app-footer a[data-lang="de"]')).toHaveText("Deutsch (Beta)");
  });
}

test("Settings lists German as \"Deutsch (Beta)\" and moves to /de/", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => { location.hash = "#settings"; });
  const settings = page.locator('dialog[data-dialog="settings"][open]');
  await expect(settings.locator('label[for="lang-en"]')).toHaveText("English");
  await expect(settings.locator('label[for="lang-bg"]')).toHaveText("Български");
  await expect(settings.locator('label[for="lang-de"]')).toHaveText("Deutsch (Beta)");
  await settings.locator('label[for="lang-de"]').click();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  expect(new URL(page.url()).pathname).toBe(`${app.basePath}de/`);
  await expect(page.locator("[data-beta-note]")).toBeVisible();
  // And back: the line goes with German.
  await page.evaluate(() => { location.hash = "#settings"; });
  await page.locator('dialog[data-dialog="settings"][open] label[for="lang-en"]').click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("[data-beta-note]")).toBeHidden();
});

test("the tool pages' language list names German \"Deutsch (Beta)\"", async ({ page }) => {
  for (const lang of app.languages) {
    await page.goto(`./${languagePath(app, lang)}quiz-maker/`);
    await expect(page.locator(".languages a"), lang).toHaveText(["English", "Български", "Deutsch (Beta)"]);
  }
});

test.describe("on a 320 px phone", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("German Home scrolls only up and down", async ({ page }) => {
    await page.goto(GERMAN);
    await settled(page);
    await page.locator("[data-beta-note]").scrollIntoViewIfNeeded();
    expect(await sideways(page)).toBe(0);
  });

  for (const { slug } of app.toolPages) {
    test(`the German ${slug} page scrolls only up and down`, async ({ page }) => {
      await page.goto(`${GERMAN}${slug}/`);
      await expect(page.locator("html")).toHaveAttribute("lang", "de");
      expect(await sideways(page)).toBe(0);
    });
  }
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`no serious accessibility violations on German Home, the beta line included (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto(GERMAN);
    await settled(page);
    await expect(page.locator("[data-beta-note]")).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
  });

  test(`no serious accessibility violations on the German quiz-maker page (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto(`${GERMAN}quiz-maker/`);
    await expect(page.locator("h1")).toBeVisible();
    expect(await seriousViolations(page)).toEqual([]);
  });
}

// The comparison is legally reviewed wording (DECISIONS D6): Kahoot! is named in the page's body only, never in the head
// or the JSON-LD a search engine shows as the result — as served, in every language.
for (const lang of app.languages) {
  test(`${lang}: Kahoot! stays out of the quiz-maker page's head and JSON-LD`, async ({ request }) => {
    const html = await (await request.get(`./${languagePath(app, lang)}quiz-maker/`)).text();
    expect(html.slice(0, html.indexOf("</head>"))).not.toMatch(/kahoot/i);
    for (const [, json] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) expect(json).not.toMatch(/kahoot/i);
    expect(html.slice(html.indexOf("<body"))).toContain("Kahoot!");
  });
}
