import AxeBuilder from "@axe-core/playwright";
import { type Page, expect } from "@playwright/test";
import { overflowsSideways } from "./join-page.ts";

// How the phone page looks on phones (online PLAN ON-06a, ON-06b; design: phone-first, a11y): every width of a phone in
// both schemes without sideways scrolling, axe with the repo's tags, and where a part sits in the window.

/** The phone widths the page is checked at. */
export const WIDTHS = [320, 360, 390, 430] as const;
/** The colour schemes. */
export const SCHEMES = ["light", "dark"] as const;
/** A phone's height. */
export const HEIGHT = 740;
/** The axe tags of the repo's checks. */
export const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/**
 * Returns the serious and critical axe findings of the page, as "rule: target" lines.
 * @param page - the page
 */
export async function axeFindings(page: Page): Promise<string[]> {
  // Animations that end have ended (a spinner never does): axe reads the final colours.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished.catch(() => undefined))));
  const { violations } = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  return violations.filter((found) => found.impact === "serious" || found.impact === "critical").flatMap((found) => found.nodes.map((node) => `${found.id}: ${node.target.join(" ")}`));
}

/**
 * Checks the screen on show at every width in both schemes: no sideways scrolling; axe at 360 px.
 * @param page - the phone
 * @param screen - the screen's name, for the messages
 */
export async function checkEveryPhone(page: Page, screen: string): Promise<void> {
  for (const colorScheme of SCHEMES) {
    await page.emulateMedia({ colorScheme });
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: HEIGHT });
      expect(await overflowsSideways(page), `${screen} at ${String(width)} px, ${colorScheme}, scrolls sideways`).toBe(false);
      if (width === 360) expect(await axeFindings(page), `${screen}, ${colorScheme}`).toEqual([]);
    }
  }
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 360, height: HEIGHT });
}

/**
 * Returns the top and bottom edges of the first element of a selector, in px from the top of the window.
 * @param page - the page
 * @param selector - the element
 */
export async function edgesOf(page: Page, selector: string): Promise<readonly [number, number]> {
  const box = await page.locator(selector).first().boundingBox();
  return box === null ? [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY] : [box.y, box.y + box.height];
}

/**
 * Checks that every element is inside the top `above` px of the window.
 * @param page - the page
 * @param selectors - the elements
 * @param above - the height left above the keyboard
 */
export async function expectAbove(page: Page, selectors: readonly string[], above: number): Promise<void> {
  for (const selector of selectors) {
    const [top, bottom] = await edgesOf(page, selector);
    expect(top, selector).toBeGreaterThanOrEqual(0);
    expect(bottom, selector).toBeLessThanOrEqual(above);
  }
}
