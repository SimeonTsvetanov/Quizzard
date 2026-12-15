import { join } from "node:path";
import type { Page } from "@playwright/test";

// Where the pictures of the real /join screens go, and how one is taken (playwright.join-pictures.config.ts).

/** The pictures' folder: `JOIN_PICTURES`, or test-results/join-pictures. */
const OUT = process.env["JOIN_PICTURES"] ?? join(import.meta.dirname, "../../test-results/join-pictures");

/**
 * Writes the page's picture under the mock-up's name, once the animations that end have ended.
 * @param page - the phone
 * @param name - the mock-up's file name, without ".png"
 */
export async function shoot(page: Page, name: string): Promise<void> {
  await page.evaluate(() => Promise.all(document.getAnimations().filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished.catch(() => undefined))));
  await page.screenshot({ path: join(OUT, `${name}.png`) });
}
