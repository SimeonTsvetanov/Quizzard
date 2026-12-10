import { expect, test, type Page } from "@playwright/test";
import { app as config, type AppConfig, type AppLang } from "../../app.config.ts";
import { languagePath } from "../../scripts/seo.ts";

// Each tool page shows a picture of its tool in its own language (SEO pass S-02, scripts/tool-page-pictures.ts): the
// light or the dark one by the device's theme, the file named for the page's language (`stage-light-bg.webp`; the
// first language's has no ending), loaded, its width and height attributes those of the file (nothing moves when it
// arrives), the page's JSON-LD `image` the same picture; no sideways scrolling at 320 px. Runs on every project
// (desktop and phone).
const app: AppConfig = config;
test.use({ serviceWorkers: "block" });

/** The file name a page's picture ends in for a theme: `-light.webp` in the first language, `-light-bg.webp` in Bulgarian. */
const endingOf = (lang: AppLang, theme: "light" | "dark"): string => (lang === app.languages[0] ? `-${theme}.webp` : `-${theme}-${lang}.webp`);

/** The picture on show: its file, its loaded and its declared size. */
async function shownPicture(page: Page): Promise<{ file: string; natural: number[]; declared: (string | null)[] }> {
  const img = page.locator(".page-picture img");
  await img.scrollIntoViewIfNeeded();
  await expect.poll(() => img.evaluate((one: HTMLImageElement) => one.complete && one.naturalWidth > 0)).toBe(true);
  return img.evaluate((one: HTMLImageElement) => ({
    file: new URL(one.currentSrc).pathname,
    natural: [one.naturalWidth, one.naturalHeight],
    declared: [one.getAttribute("width"), one.getAttribute("height")],
  }));
}

for (const { slug } of app.toolPages) {
  for (const lang of app.languages) {
    const address = `./${languagePath(app, lang)}${slug}/`;

    for (const theme of ["light", "dark"] as const) {
      test.describe(`${theme} theme`, () => {
        // A fresh browser context per theme: switching the theme of an open page fetches the other picture early.
        test.use({ colorScheme: theme });

        test(`${slug} in ${lang} shows its own language's ${theme} picture, at its size`, async ({ page }) => {
          const answers = new Map<string, number>();
          page.on("response", (response) => {
            if (response.url().endsWith(".webp")) answers.set(new URL(response.url()).pathname, response.status());
          });
          await page.goto(address);
          await expect(page.locator("html")).toHaveAttribute("lang", lang);
          const picture = await shownPicture(page);
          expect(picture.file).toMatch(new RegExp(`^${app.basePath}${slug}/[a-z0-9-]+${endingOf(lang, theme)}$`));
          expect(answers.get(picture.file), picture.file).toBe(200);
          expect(picture.natural.every((side) => side > 0)).toBe(true);
          expect(picture.declared, "width and height are the file's: nothing moves when it loads").toEqual(picture.natural.map(String));
          // The structured data names the same picture (the light one), not another language's.
          const data = await page.locator('script[type="application/ld+json"]').textContent();
          const image = (JSON.parse(data ?? "[]") as { image?: string }[]).find((item) => item.image !== undefined)?.image ?? "";
          expect(new URL(image).pathname).toBe(picture.file.replace(endingOf(lang, theme), endingOf(lang, "light")));
        });
      });
    }

    test(`${slug} in ${lang} has no sideways scrolling at 320 px with its picture loaded`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(address);
      await shownPicture(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
      const box = await page.locator(".page-picture img").boundingBox();
      expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= 320).toBe(true);
    });
  }
}
