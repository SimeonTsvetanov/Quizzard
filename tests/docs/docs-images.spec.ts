// `pnpm docs:images` — generates every docs image in the light and dark theme from tests/docs/shots.ts.
// Fixed viewport, 2x, reduced motion, animations off, English and a seeded random source: re-running
// gives the same images, and the light and dark image of a shot show the same content.
// bypassCSP: the app's meta CSP would block the CSS Playwright injects for `style` and `mask`.
import { expect, test } from "@playwright/test";
import { HIDE_TOASTS, RANDOM_SEED, VIEWPORTS, seedRandom } from "./capture.ts";
import { DOCS_SHOTS, tipsSeen } from "./shots.ts";

for (const shot of DOCS_SHOTS) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`docs image ${shot.page}/${shot.name}-${colorScheme}`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: VIEWPORTS[shot.device], deviceScaleFactor: 2, colorScheme, reducedMotion: "reduce", locale: "en-US", bypassCSP: true });
      await context.addInitScript(seedRandom, RANDOM_SEED);
      await context.addInitScript(tipsSeen);
      const page = await context.newPage();
      await page.goto("./");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible(); // explicit ready signal, never networkidle
      await shot.setUp(page);
      await page.mouse.move(-1, -1); // no hover state in the picture
      const options = { path: `docs/images/${shot.page === "" ? "" : `${shot.page}/`}${shot.name}-${colorScheme}.png`, animations: "disabled", mask: shot.mask?.(page) ?? [], maskColor: "#8E8E93", style: shot.showToasts ? "" : HIDE_TOASTS } as const;
      await (shot.crop ? shot.crop(page).screenshot(options) : page.screenshot(options));
      await context.close();
    });
  }
}
