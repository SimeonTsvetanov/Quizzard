import { expect, test, type Page } from "@playwright/test";
import { app as config, textsOf, type AppConfig } from "../../app.config.ts";
import { withLanguagesFilled } from "../../scripts/languages-phrase.ts";
import { alternates, languagePath, languageUrl } from "../../scripts/seo.ts";

// One address per language (docs/languages/SPEC.md): `/` is English, `/bg/` Bulgarian, `/de/` German (since 0.58.0).
// Each is the app with its static HTML in that language; the address decides the language, and only a choice saved
// in Settings moves a visitor from `/`. The walks cover every language; the moves run once per other language.
// The texts as the build writes them: language lists and names filled (`{languages}`, `{name}`, `{formerName}` …).
const app: AppConfig = withLanguagesFilled(config);
const others = app.languages.slice(1);
const SAVED = `${app.id}:v1:lang`;

/** The path of the app in a language, as the address bar shows it. */
const pathOf = (lang: (typeof app.languages)[number]): string => `${app.basePath}${languagePath(app, lang)}`;

/** A language's choice in the open Settings sheet (a sheet that is closing stays in the page for a moment). */
const langChoice = (page: Page, lang: string) => page.locator(`dialog[data-dialog="settings"][open] label[for="lang-${lang}"]`);

/** The served page of a language as text, the way a crawler without JavaScript reads it. */
async function served(page: Page, lang: (typeof app.languages)[number]): Promise<string> {
  const response = await page.request.get(`./${languagePath(app, lang)}`);
  expect(response.status(), lang).toBe(200);
  return response.text();
}

test.describe("language addresses", () => {
  test.skip(others.length === 0, "an app in one language has no language addresses");

  test("each language's page is in that language before JavaScript runs", async ({ page }) => {
    for (const each of app.languages) {
      const html = await served(page, each);
      const text = textsOf(app, each);
      expect(html, each).toMatch(new RegExp(`<html lang="${each}"`));
      expect(html, each).toContain(text.description);
      for (const item of text.faq) expect(html, each).toContain(item.q.replaceAll("&", "&amp;"));
      // The sentence about the app, its former name and its author: visible text of Home's "How it works" (DECISIONS 2026-12-14).
      expect(html, each).toContain(`<p class="how-intro" data-text="about">${text.about}</p>`);
      for (const feature of text.help.features) expect(html, each).toContain(`<strong>${feature.name}</strong>`); // the part without JavaScript
      expect(html, each).toMatch(new RegExp(`<link rel="canonical" href="${languageUrl(app, each)}"`));
    }
    // English words are not left in another language's page (the first FAQ question is different in each).
    for (const each of others) expect(await served(page, each), each).not.toContain(app.faq[0]?.q ?? "missing");
  });

  test("every version lists all versions, itself included, and they point back at each other", async ({ page }) => {
    const expected = alternates(app).map((a) => `${a.hreflang} ${a.href}`).sort();
    for (const each of app.languages) {
      const html = await served(page, each);
      const found = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => `${m[1] ?? ""} ${m[2] ?? ""}`).sort();
      expect(found, each).toEqual(expected);
    }
    const sitemap = await (await page.request.get("./sitemap.xml")).text();
    for (const each of app.languages) {
      const entry = new RegExp(`<url><loc>${languageUrl(app, each)}</loc>.*?</url>`).exec(sitemap)?.[0] ?? "";
      for (const version of alternates(app)) expect(entry, each).toContain(`hreflang="${version.hreflang}" href="${version.href}"`);
    }
    // Every language on show and x-default → English: the set grew with German.
    expect(alternates(app).map((a) => a.hreflang)).toEqual([...app.languages, "x-default"]);
  });

  // Code review 2026-12-09: the 404 page followed only the saved choice and always led back to `/`.
  test("a dead link speaks the language of its folder, else the saved one, and leads back to that Home", async ({ page }) => {
    const back = page.getByRole("link", { name: /^(Back to|Към|Zurück zu) / });
    for (const lang of others) {
      await page.goto(`./${languagePath(app, lang)}no-such-page`);
      await expect(page.locator("html"), lang).toHaveAttribute("lang", lang);
      await expect(back, lang).toHaveAttribute("href", pathOf(lang));
    }
    await page.goto("./no-such-page");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(back).toHaveAttribute("href", app.basePath);
    const [saved] = others;
    if (saved === undefined) return;
    await page.evaluate(([key, value]) => { localStorage.setItem(key, JSON.stringify(value)); }, [SAVED, saved] as const);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", saved);
    await expect(back).toHaveAttribute("href", pathOf(saved));
  });
});

for (const lang of others) {
  test.describe(`the ${lang} address`, () => {

    test("a language's address shows that language and saves nothing", async ({ page }) => {
      await page.goto(`./${languagePath(app, lang)}`);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator("[data-menu-open]")).not.toHaveAttribute("aria-label", "Open menu");
      await expect(page.locator("[data-launcher] li").first()).toBeVisible(); // the tools load from the app's path, not the folder's
      expect(await page.evaluate((key) => localStorage.getItem(key), SAVED)).toBeNull();
      await page.goto("./");
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
    });

    test("a saved choice opened at the app's own address moves to its language's address, screen kept", async ({ page }) => {
      await page.addInitScript(([key, value]) => { localStorage.setItem(key ?? "", value ?? ""); }, [SAVED, JSON.stringify(lang)]);
      await page.goto("./#/teams");
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      expect(new URL(page.url()).pathname).toBe(pathOf(lang));
      expect(new URL(page.url()).hash).toBe("#/teams");
      await expect(page.locator("[data-outlet]")).toBeVisible();
    });

    test("an old ?lang= link moves to the language's address and drops the parameter", async ({ page }) => {
      await page.goto(`./?lang=${lang}&x=1#help`);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      const url = new URL(page.url());
      expect(`${url.pathname}${url.search}${url.hash}`).toBe(`${pathOf(lang)}?x=1#help`);
      expect(await page.evaluate((key) => localStorage.getItem(key), SAVED)).toBeNull(); // a link is one visit, not a choice
    });

    test("Settings moves between the addresses without a load and keeps the open tool", async ({ page }) => {
      await page.goto("./#/teams");
      await page.evaluate(() => { (window as unknown as { marker: string }).marker = "same page"; });
      await page.evaluate(() => { location.hash = "#settings"; });
      await langChoice(page, lang).click();
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      expect(new URL(page.url()).pathname).toBe(pathOf(lang));
      await page.keyboard.press("Escape");
      await expect.poll(() => new URL(page.url()).hash).toBe("#/teams");
      // Closing steps back to the tool's entry, written at the old address; the language's own is put back at once.
      await expect.poll(() => new URL(page.url()).pathname).toBe(pathOf(lang));
      expect(await page.evaluate(() => (window as unknown as { marker?: string }).marker)).toBe("same page");
      // And back: English lives at the app's own address.
      await page.evaluate(() => { location.hash = "#settings"; });
      await langChoice(page, "en").click();
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      expect(new URL(page.url()).pathname).toBe(pathOf("en"));
    });

    test("Back after a switch keeps the language and its address; the name in the header leads to that language's Home", async ({ page }) => {
      await page.goto("./");
      await page.locator('[data-card="teams"]').click(); // the entry below, Home, was written at the app's own address
      await expect.poll(() => new URL(page.url()).hash).toBe("#/teams");
      await page.locator("[data-menu-open]").click();
      await page.locator('[data-menu] [data-action="settings"]').click();
      await langChoice(page, lang).click();
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await page.keyboard.press("Escape"); // Settings closes onto the menu it came from
      await expect(page.locator("dialog[data-menu]")).toHaveAttribute("open", "");
      await page.keyboard.press("Escape"); // and the menu onto the tool: neither leaves a history entry (back-layers.spec)
      await expect.poll(() => new URL(page.url()).hash).toBe("#/teams");
      await expect.poll(() => page.evaluate(() => (history.state as { quizzardLayer?: number } | null)?.quizzardLayer ?? 0)).toBe(0);
      await page.goBack();
      await expect(page.locator("[data-launcher]")).toBeVisible();
      await expect.poll(() => new URL(page.url()).pathname).toBe(pathOf(lang));
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator("a[data-home-link]")).toHaveAttribute("href", pathOf(lang));
      await page.reload(); // the address on show is the language's own: a reload stays in it
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
    });

    test("Share app sends the address of the language on show", async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "share", { configurable: true, value: (data: unknown) => { (window as unknown as { shared: unknown }).shared = data; return Promise.resolve(); } });
      });
      await page.goto(`./${languagePath(app, lang)}`);
      await page.locator("[data-menu-open]").click();
      await page.locator('[data-menu] [data-action="share"]').click();
      await expect.poll(() => page.evaluate(() => (window as unknown as { shared?: { url?: string } }).shared?.url)).toBe(languageUrl(app, lang));
    });

    test("the footer lists the languages as real links; a click switches in place and is remembered", async ({ page }) => {
      await page.goto("./");
      const link = page.locator(`.app-footer a[data-lang="${lang}"]`);
      test.skip(!(await link.isVisible()), "the footer is hidden on phones: the language is in Settings there");
      await expect(link).toHaveAttribute("href", pathOf(lang));
      await expect(link).toHaveAttribute("hreflang", lang);
      await expect(page.locator('.app-footer a[data-lang="en"]')).toHaveAttribute("aria-current", "true");
      await link.click();
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      expect(new URL(page.url()).pathname).toBe(pathOf(lang));
      await expect(link).toHaveAttribute("aria-current", "true");
      expect(await page.evaluate((key) => localStorage.getItem(key), SAVED)).toBe(JSON.stringify(lang));
    });

    test("a language's page installs the app at that language's address", async ({ page }) => {
      await page.goto(`./${languagePath(app, lang)}`);
      const href = await page.locator('link[rel="manifest"]').getAttribute("href");
      expect(href).toBe(`${pathOf(lang)}manifest.json`);
      // because the manifest is plain JSON; the test reads its shape
      const manifest = (await (await page.request.get(href ?? "")).json()) as { id: string; scope: string; start_url: string; lang: string; icons: { src: string }[]; shortcuts?: { url: string }[] };
      expect(manifest).toMatchObject({ id: app.basePath, scope: app.basePath, start_url: pathOf(lang), lang });
      for (const icon of manifest.icons) expect((await page.request.get(icon.src)).status(), icon.src).toBe(200);
      for (const shortcut of manifest.shortcuts ?? []) expect(shortcut.url.startsWith(`${pathOf(lang)}#/`), shortcut.url).toBe(true);
    });

    test("offline, a language's page reloads from the saved copy", async ({ page, context, browserName }) => {
      test.skip(browserName !== "chromium", "Service workers are Chromium-only in Playwright");
      await page.goto("./");
      await page.evaluate(async () => { await navigator.serviceWorker.ready; });
      await page.reload(); // the first load is not controlled yet: the worker takes pages from their next load
      await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
      await context.setOffline(true);
      await page.goto(`./${languagePath(app, lang)}`);
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator("[data-menu-open]")).toBeAttached();
      await expect(page.locator("[data-ep-offline]")).toHaveCount(0);
      await context.setOffline(false);
    });
  });
}
