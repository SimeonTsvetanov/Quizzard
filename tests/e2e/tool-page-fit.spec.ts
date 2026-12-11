import { expect, test, type Page } from "@playwright/test";
import { app as config, type AppConfig } from "../../app.config.ts";
import { languagePath, toolPagePath } from "../../scripts/seo.ts";
import { widenTextSpacing } from "./support/fit.ts";

// No tool page scrolls sideways on a 320 px phone, in any language, also with WCAG 1.4.12 text spacing (audit
// 2026-12-11: `/de/team-generator/`'s facts table was 6 px too wide, the one reflow FAIL of the forge a11y-check). On a
// phone each fact stacks, its label over its value. The 404 page too: its "4 🧙 4" ran 19 px past a 320 px screen with
// text spacing in every language (audit 2026-12-11).

const app: AppConfig = config;
test.use({ serviceWorkers: "block", bypassCSP: true, viewport: { width: 320, height: 640 } });

/** How far the page reaches past the screen's right edge, and the last elements in `scope` that do. */
function sideways(page: Page, scope = ".page *"): Promise<{ readonly extra: number; readonly wide: readonly string[] }> {
  return page.evaluate((selector) => {
    const width = document.documentElement.clientWidth;
    const wide = [...document.querySelectorAll<HTMLElement>(selector)]
      .filter((element) => element.getBoundingClientRect().right > width + 0.5)
      .map((element) => `${element.tagName.toLowerCase()}: ${element.textContent.trim().slice(0, 30)}`);
    return { extra: document.documentElement.scrollWidth - width, wide: wide.slice(-3) };
  }, scope);
}

for (const lang of app.languages) {
  for (const { slug } of app.toolPages) {
    test(`${lang} ${slug}: no sideways scrolling at 320 px, plain and with text spacing`, async ({ page }) => {
      await page.goto(`.${app.basePath}${toolPagePath(app, slug, lang)}`);
      await expect(page.locator(".page-facts")).toBeVisible();
      expect(await sideways(page)).toEqual({ extra: 0, wide: [] });
      await widenTextSpacing(page);
      expect(await sideways(page)).toEqual({ extra: 0, wide: [] });
      // Stacked: a fact's value starts under its label, not beside it.
      const [label, value] = await page.locator(".page-facts tbody tr").first().locator("th, td").evaluateAll((cells) => cells.map((cell) => cell.getBoundingClientRect().top));
      expect(value ?? 0).toBeGreaterThan(label ?? 0);
    });
  }
}

for (const lang of app.languages) {
  test(`${lang} 404 page: no sideways scrolling at 320 px, plain and with text spacing`, async ({ page }) => {
    await page.goto(`./${languagePath(app, lang)}no-such-page`);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect(page.locator(".ep-code")).toBeVisible();
    // The sky behind (scene.css) is clipped by its own layer; the page's words and the "4 🧙 4" are what must fit.
    expect(await sideways(page, "main *, header *, footer *")).toEqual({ extra: 0, wide: [] });
    await widenTextSpacing(page);
    expect(await sideways(page, "main *, header *, footer *")).toEqual({ extra: 0, wide: [] });
  });
}
