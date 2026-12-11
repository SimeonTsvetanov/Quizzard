import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { app as config, policyPageLanguage, type AppConfig, type AppLang } from "../../app.config.ts";
import { languagePath } from "../../scripts/seo.ts";
import { STATIC_PAGE_TEXTS } from "../../scripts/static-page-texts.ts";

// The policy pages (Terms, Privacy, AI notice, Legal notice, Support) are written in English only until languages PLAN
// step 4 (0.59.0). Every Bulgarian and German place that lists them says so before they are followed — one line in
// real text beside the group — and each link carries hreflang="en"; English shows nothing of it (DECISIONS 2026-12-10).
// One list decides: app.config `policyLanguages`.
const app: AppConfig = config;
test.use({ serviceWorkers: "block" });

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
/** The languages whose readers get the policy pages in another language — today Bulgarian and German. */
const ELSEWHERE = app.languages.filter((lang) => policyPageLanguage(app, lang) !== lang);
const POLICY_HREFS = ["terms/", "privacy/", "ai-notice/", "legal-notice/", "support/"].map((slug) => `${app.basePath}${slug}`);
const DESKTOP = { width: 1280, height: 800 };
/** How Help's privacy link says, in each language, that the notice opens in English (app/src/i18n). */
const IN_ENGLISH: Readonly<Record<AppLang, string>> = { en: "(in English)", bg: "(на английски)", de: "(auf Englisch)" };

/** Waits until Home has drawn its cards (the footer is invisible until then) and its language is on show. */
async function openHome(page: Page, lang: AppLang): Promise<void> {
  await page.goto(`./${languagePath(app, lang)}`);
  await expect(page.locator("html")).toHaveAttribute("lang", lang);
  await expect(page.locator("[data-launcher]")).not.toHaveAttribute("aria-busy", "true");
}

/** The hreflang of each policy link in `scope`, in document order. */
const hreflangs = (page: Page, scope: string): Promise<(string | null)[]> =>
  page.locator(`${scope} a[data-policy]`).evaluateAll((links) => links.map((a) => a.getAttribute("hreflang")));

/** How far the page scrolls sideways (0 = not at all). */
const sideways = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("today only English has its own policy pages, so Bulgarian and German get the note", () => {
  expect(app.policyLanguages).toEqual(["en"]);
  expect(ELSEWHERE).toEqual(["bg", "de"]);
});

test("the served pages carry the note and hreflang without JavaScript; the English one keeps both out", async ({ request }) => {
  for (const lang of ELSEWHERE) {
    const html = await (await request.get(`./${languagePath(app, lang)}`)).text();
    const notes = [...html.matchAll(/data-policy-note=""[^>]*>([^<]*)</g)].map((m) => m[1]);
    // Footer, menu and the page without JavaScript.
    expect(notes, lang).toEqual(Array(3).fill(STATIC_PAGE_TEXTS[lang].policyNote));
    expect(html, lang).not.toMatch(/data-policy-note=""[^>]*hidden/);
    const links = [...html.matchAll(/<a [^>]*data-policy=""[^>]*>/g)].map((m) => m[0]);
    expect(links, lang).toHaveLength(15);
    for (const link of links) expect(link, lang).toContain('hreflang="en"');
    // The copy without JavaScript says it before its links too, so a screen reader hears it first (G-08).
    const noJs = /<noscript>[\s\S]*?<\/noscript>/.exec(html)?.[0] ?? "";
    expect(noJs.indexOf("data-policy-note"), lang).toBeGreaterThan(-1);
    expect(noJs.indexOf("data-policy-note"), lang).toBeLessThan(noJs.indexOf('data-policy=""'));
  }
  const english = await (await request.get("./")).text();
  expect([...english.matchAll(/data-policy-note[^>]*>([^<]*)</g)].map((m) => m[1])).toEqual(["", "", ""]);
  expect(english).not.toMatch(/<a [^>]*data-policy[^>]*hreflang/);
});

for (const lang of ELSEWHERE) {
  const text = STATIC_PAGE_TEXTS[lang].policyNote;

  test.describe(`${lang} at 1280 px`, () => {
    test.use({ viewport: DESKTOP });

    test(`${lang}: the footer says it before the links, and the links name English`, async ({ page }) => {
      await openHome(page, lang);
      const nav = page.locator(".app-footer nav:has(a[data-policy])");
      await expect(nav.locator("[data-policy-note]")).toBeVisible();
      await expect(nav.locator("[data-policy-note]")).toHaveText(text);
      expect(await nav.evaluate((el) => el.firstElementChild?.hasAttribute("data-policy-note"))).toBe(true);
      expect(await hreflangs(page, ".app-footer")).toEqual(["en", "en", "en", "en", "en"]);
      expect(await nav.locator("a[data-policy]").evaluateAll((links) => links.map((a) => a.getAttribute("href")))).toEqual(
        [POLICY_HREFS[0], POLICY_HREFS[1], POLICY_HREFS[2], POLICY_HREFS[3], POLICY_HREFS[4]],
      );
    });
  });

  test(`${lang}: the menu says it under About, before Terms; Help's privacy link names English`, async ({ page }) => {
    await openHome(page, lang);
    await page.locator("[data-menu-open]").click();
    const note = page.locator("[data-menu] [data-policy-note]");
    await expect(note).toBeVisible();
    await expect(note).toHaveText(text);
    expect(await note.evaluate((el) => [el.previousElementSibling?.getAttribute("data-action"), el.nextElementSibling?.getAttribute("href")])).toEqual(["about", POLICY_HREFS[0]]);
    expect(await hreflangs(page, "[data-menu]")).toEqual(["en", "en", "en", "en", "en"]);
    await page.locator('[data-menu] [data-action="help"]').click();
    const privacy = page.locator(`dialog[data-dialog="help"][open] a[href="${app.basePath}privacy/"]`);
    await expect(privacy).toHaveAttribute("hreflang", "en");
    await expect(privacy).toContainText(IN_ENGLISH[lang]);
  });

  test(`${lang}: a tool page's footer says it before the links`, async ({ page }) => {
    await page.goto(`./${languagePath(app, lang)}quiz-maker/`);
    const note = page.locator(".page-nav > .page-policy-note");
    await expect(note).toHaveText(text);
    await note.scrollIntoViewIfNeeded();
    await expect(note).toBeVisible();
    expect(await page.locator(".page-nav a[hreflang=en]").count()).toBe(5);
  });
}

test.describe("a switch in place", () => {
  test.use({ viewport: DESKTOP });

  test("brings the note and hreflang with Bulgarian and takes them away with English", async ({ page }) => {
    await openHome(page, "en");
    const note = page.locator(".app-footer [data-policy-note]");
    await expect(note).toBeHidden();
    expect(await hreflangs(page, ".app-footer")).toEqual([null, null, null, null, null]);
    await page.locator('.app-footer a[data-lang="bg"]').click();
    await expect(page.locator("html")).toHaveAttribute("lang", "bg");
    await expect(note).toBeVisible();
    await expect(note).toHaveText(STATIC_PAGE_TEXTS.bg.policyNote);
    expect(await hreflangs(page, "[data-menu]")).toEqual(["en", "en", "en", "en", "en"]);
    await page.locator('.app-footer a[data-lang="en"]').click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(note).toBeHidden();
    expect(await hreflangs(page, "body")).toEqual(Array(10).fill(null));
  });
});

test("English Home and its tool page show no note", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await openHome(page, "en");
  await expect(page.locator("[data-policy-note]")).toHaveCount(2); // footer and menu; the no-JS copy is not parsed with JavaScript on
  for (const note of await page.locator("[data-policy-note]").all()) await expect(note).toBeHidden();
  // Help's privacy link: no hreflang and no "(in English)" where the pages are in the page's own language (G-03).
  await page.locator("[data-menu-open]").click();
  await page.locator('[data-menu] [data-action="help"]').click();
  const privacy = page.locator(`dialog[data-dialog="help"][open] a[href="${app.basePath}privacy/"]`);
  await expect(privacy).toHaveText("Read the full privacy notice");
  await expect(privacy).not.toHaveAttribute("hreflang");
  await page.goto("./quiz-maker/");
  await expect(page.locator(".page-policy-note")).toHaveCount(0);
});

for (const lang of ELSEWHERE) {
  for (const width of [320, 360, 390, 1280]) {
    for (const colorScheme of ["light", "dark"] as const) {
      test(`${lang} ${String(width)} px ${colorScheme}: the note keeps the page and the menu from scrolling sideways`, async ({ page }) => {
        await page.setViewportSize({ width, height: 760 });
        await page.emulateMedia({ colorScheme });
        await openHome(page, lang);
        // Phones have no footer (its links live in the menu: design → responsive-layout §2); the end of Home all the same.
        await page.evaluate(() => { scrollTo(0, document.body.scrollHeight); });
        expect(await sideways(page)).toBe(0);
        await page.locator("[data-menu-open]").click();
        const note = page.locator("[data-menu] [data-policy-note]");
        await expect(note).toBeVisible();
        // Whole inside the menu: neither cut at its edge nor wider than the rows.
        // Both boxes are read in one frame: the menu slides in, and two separate readings caught it at two places
        // (1 failure in 4 runs on 2026-12-11).
        const inside = await note.evaluate((el) => {
          const menuBox = el.closest("[data-menu]")?.getBoundingClientRect();
          const noteBox = el.getBoundingClientRect();
          return menuBox !== undefined && noteBox.width > 0 && noteBox.left >= menuBox.left && noteBox.right <= menuBox.right;
        });
        expect(inside).toBe(true);
        expect(await note.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        expect(await sideways(page)).toBe(0);
      });
    }
  }
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`no serious accessibility violations in the Bulgarian footer and menu with the note (${colorScheme})`, async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.emulateMedia({ colorScheme });
    await openHome(page, "bg");
    await page.evaluate(() => Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity).map((one) => one.finished.catch(() => undefined))));
    const footer = await new AxeBuilder({ page }).include(".app-footer").withTags(AXE_TAGS).analyze();
    expect(footer.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
    await page.locator("[data-menu-open]").click();
    await expect(page.locator("[data-menu] [data-policy-note]")).toBeVisible();
    await page.evaluate(() => Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity).map((one) => one.finished.catch(() => undefined))));
    const menu = await new AxeBuilder({ page }).include("[data-menu]").withTags(AXE_TAGS).analyze();
    expect(menu.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  });
}
