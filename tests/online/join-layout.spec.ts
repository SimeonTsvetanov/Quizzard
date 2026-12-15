import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";
import { joinAs, joinTitle, nameField, openJoinPhone, openRoom, overflowsSideways, pinField, primaryButton } from "./support/join-page.ts";

// The phone page's look on phones (online PLAN ON-06a; design: phone-first, a11y): the PIN (P1), the team (P2) and the
// lobby (P3) at 320, 360, 390 and 430 px, light and dark — no sideways scrolling, no serious axe finding (at 360 px) —
// and on a 360 × 740 phone the name field and the main button of P2 in the top 55 % of the screen while the name is typed:
// the keyboard takes the rest, and the page's viewport (`interactive-widget=resizes-content`) shrinks to it, so the
// window is made that small here. One phone goes through every width and scheme of a screen (one seat, one room for the
// file: the room server's limits).

test.describe.configure({ mode: "serial" });

const WIDTHS = [320, 360, 390, 430] as const;
const SCHEMES = ["light", "dark"] as const;
const HEIGHT = 740;
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** The serious and critical axe findings of the page, as "rule: target" lines. */
async function axeFindings(page: Page): Promise<string[]> {
  // Animations that end have ended (a spinner never does): axe reads the final colours.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished.catch(() => undefined))));
  const { violations } = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  return violations.filter((found) => found.impact === "serious" || found.impact === "critical").flatMap((found) => found.nodes.map((node) => `${found.id}: ${node.target.join(" ")}`));
}

/** Checks the screen on show at every width in both schemes: no sideways scrolling; axe at 360 px. */
async function checkEveryPhone(page: Page, screen: string): Promise<void> {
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

/** The top and bottom edges of the first element of a selector, in px from the top of the window. */
async function edgesOf(page: Page, selector: string): Promise<readonly [number, number]> {
  const box = await page.locator(selector).first().boundingBox();
  return box === null ? [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY] : [box.y, box.y + box.height];
}

test("P1, P2 and P3 fit 320 to 430 px phones, light and dark, and pass axe", async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const room = await openRoom(page);
  const phone = await openJoinPhone(browser, baseURL ?? "");
  try {
    await expect(pinField(phone.page)).toBeVisible();
    await checkEveryPhone(phone.page, "P1");
    await pinField(phone.page).fill(room.pin);
    await primaryButton(phone.page).click();
    await expect(joinTitle(phone.page)).toHaveText("Your team");
    await expect(phone.page.locator(".join-hero .qh-still").first()).toBeVisible();
    await checkEveryPhone(phone.page, "P2");
    await test.step("on a 360 × 740 phone with the keyboard up, P2's name field and main button are in the top 55 %", async () => {
      await nameField(phone.page).focus();
      const above = Math.floor(HEIGHT * 0.55);
      await phone.page.setViewportSize({ width: 360, height: above });
      await expect(nameField(phone.page)).toBeInViewport();
      for (const selector of ["#join-team-name", ".join-actions .join-button[data-primary]"]) {
        const [top, bottom] = await edgesOf(phone.page, selector);
        expect(top, selector).toBeGreaterThanOrEqual(0);
        expect(bottom, selector).toBeLessThanOrEqual(above);
      }
      await phone.page.setViewportSize({ width: 360, height: HEIGHT });
    });
    await joinAs(phone.page, "Night owls with a long team name", "wizard");
    await checkEveryPhone(phone.page, "P3");
  } finally {
    await phone.context.close();
  }
});
