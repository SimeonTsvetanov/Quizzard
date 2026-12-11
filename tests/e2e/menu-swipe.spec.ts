import AxeBuilder from "@axe-core/playwright";
import { expect, test, type CDPSession, type Page } from "@playwright/test";

// The menu on phones (Moni 2026-12-11, DECISIONS): on Home a sideways flick of one finger opens the side sheet (left)
// and closes it (right) — nowhere else, never over another dialog, never for a scroll; and a ✕ at the top of the sheet
// that stays in view while the list scrolls. Real touch input through the Chrome DevTools Protocol
// (`Input.dispatchTouchEvent`: the browser's own pipeline, so a vertical drag really scrolls); Playwright 1.65's
// `touchscreen` has only `tap`, so the swipe tests run in the Chromium projects (chromium, mobile-chrome) only.
test.use({ serviceWorkers: "block" });

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const menu = (page: Page) => page.locator("dialog[data-menu]");
const closeButton = (page: Page) => page.locator("[data-menu-close]");

/**
 * Moves one finger from a point to another in six steps, then lifts it. No pauses: each step waits for the browser to
 * handle it, which already takes a frame or more (on the phone profile about 50 ms), so the whole move stays a flick
 * well inside the swipe's 600 ms (ui/swipe.ts).
 */
async function drag(cdp: CDPSession, from: readonly [number, number], to: readonly [number, number]): Promise<void> {
  const steps = 6;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from[0], y: from[1] }] });
  for (let step = 1; step <= steps; step += 1) {
    const x = from[0] + ((to[0] - from[0]) * step) / steps;
    const y = from[1] + ((to[1] - from[1]) * step) / steps;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

/** A flick to the left (opens) or right (closes) across the middle of the screen. */
async function swipe(cdp: CDPSession, page: Page, direction: "left" | "right"): Promise<void> {
  const width = page.viewportSize()?.width ?? 390;
  const y = 400;
  const [left, right] = [Math.round(width * 0.25), Math.round(width * 0.8)];
  await drag(cdp, direction === "left" ? [right, y] : [left, y], direction === "left" ? [left, y] : [right, y]);
}

/**
 * Turns off Chromium's own swipe-back for the page, also inside a tool (Home has it off already: layout.css): with touch
 * input a sideways flick that the page does not scroll is the browser's Back (overscroll history navigation), which
 * closes an open menu like any Back (back-layers.spec). Only the app's own swipe is measured here. Set through the
 * CSSOM: the page's CSP refuses a <style>.
 */
async function withoutBrowserSwipeBack(page: Page): Promise<void> {
  await page.evaluate(() => { document.documentElement.style.overscrollBehaviorX = "none"; });
}

/**
 * Opens Home and waits until the swipe is listening (it loads apart, after the first draw): the first left swipe that
 * opens the menu proves it, then Escape closes the menu again. Every "nothing happens" below is measured after this.
 */
async function homeWithSwipe(page: Page): Promise<CDPSession> {
  await page.goto("./");
  await expect(page.locator("[data-launcher]")).not.toHaveAttribute("aria-busy", "true");
  await withoutBrowserSwipeBack(page);
  const cdp = await page.context().newCDPSession(page);
  await expect(async () => {
    await swipe(cdp, page, "left");
    await expect(menu(page)).toHaveAttribute("open", "", { timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  await page.keyboard.press("Escape");
  await expect(menu(page)).not.toHaveAttribute("open");
  // The closed menu steps back over its history entry (DECISIONS 2026-12-11, F-19): what a test does next to the address
  // waits for that step, which no hand is fast enough to meet.
  await expect.poll(() => page.evaluate(() => (history.state as { quizzardLayer?: number } | null)?.quizzardLayer ?? 0)).toBe(0);
  return cdp;
}

test.describe("swipe on a phone", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test.skip(({ browserName }) => browserName !== "chromium", "touch input through the Chrome DevTools Protocol");

  test("on Home a left swipe opens the menu and a right swipe closes it, with the focus of the button and Escape", async ({ page }) => {
    const cdp = await homeWithSwipe(page);
    await swipe(cdp, page, "left");
    await expect(menu(page)).toHaveAttribute("open", "");
    // Where the menu button puts it: the first entry.
    await expect(page.locator('[data-menu] [data-action="help"]')).toBeFocused();
    await swipe(cdp, page, "right");
    await expect(menu(page)).not.toHaveAttribute("open");
    // Nothing had the focus before the swipe opened it: the menu button gets it, not the page (audit 2026-12-11 F-20).
    await expect(page.locator("[data-menu-open]")).toBeFocused();

    // Opened by its button, closed by a swipe: the focus goes back to the button, as with Escape.
    await page.locator("[data-menu-open]").click();
    await expect(menu(page)).toHaveAttribute("open", "");
    await swipe(cdp, page, "right");
    await expect(menu(page)).not.toHaveAttribute("open");
    await expect(page.locator("[data-menu-open]")).toBeFocused();
  });

  test("a vertical drag scrolls Home and opens nothing; a swipe the wrong way does nothing", async ({ page }) => {
    const cdp = await homeWithSwipe(page);
    await drag(cdp, [200, 700], [215, 250]);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
    await swipe(cdp, page, "right"); // the menu is closed: right means nothing
    // A mouse drag to the left is no swipe either (no touch events).
    await page.mouse.move(300, 400);
    await page.mouse.down();
    await page.mouse.move(80, 400, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    await expect(menu(page)).not.toHaveAttribute("open");
  });

  test("inside a tool a swipe neither opens nor closes the menu", async ({ page }) => {
    const cdp = await homeWithSwipe(page);
    await page.evaluate(() => { location.hash = "#/teams"; });
    await expect(page.locator('[data-miniapp="teams"]')).toBeVisible();
    await swipe(cdp, page, "left");
    await page.waitForTimeout(400);
    await expect(menu(page)).not.toHaveAttribute("open");

    await page.locator("[data-menu-open]").click();
    await expect(menu(page)).toHaveAttribute("open", "");
    await swipe(cdp, page, "right");
    await page.waitForTimeout(400);
    await expect(menu(page)).toHaveAttribute("open", "");
    await closeButton(page).click(); // the way out there
    await expect(menu(page)).not.toHaveAttribute("open");
  });

  test("a finger lifted on an element that left the page does not swallow the next swipe (G-04)", async ({ page }) => {
    const cdp = await homeWithSwipe(page);
    // A layer under the finger that goes away as the touch starts (a toast, a re-drawn card): the lift then goes to an
    // element outside the page and never reaches the document's listeners.
    await page.evaluate(() => {
      const layer = document.createElement("div");
      Object.assign(layer.style, { position: "fixed", inset: "0", zIndex: "9" });
      layer.addEventListener("touchstart", () => { layer.remove(); }, { once: true });
      document.body.append(layer);
    });
    // A short drag, not a tap: a tap would click the tile the layer uncovered and open a tool.
    await drag(cdp, [200, 400], [200, 360]);
    await page.waitForTimeout(700); // longer than a swipe may take: a stale start would make the next one too slow
    await swipe(cdp, page, "left");
    await expect(menu(page)).toHaveAttribute("open", "");
  });

  test("with another dialog open a swipe does nothing", async ({ page }) => {
    const cdp = await homeWithSwipe(page);
    await page.evaluate(() => { location.hash = "#settings"; });
    const settings = page.locator('dialog[data-dialog="settings"][open]');
    await expect(settings).toBeVisible();
    await swipe(cdp, page, "left");
    await page.waitForTimeout(400);
    await expect(menu(page)).not.toHaveAttribute("open");
    await expect(settings).toBeVisible();
  });
});

// G-05: the swipe's chunk loads only where it can act, and a failed load of this extra never reloads the page.
test.describe("where the swipe loads", () => {
  /** Opens Home and returns the requests for the swipe's chunk made within a second of its first draw. */
  async function swipeChunkRequests(page: Page): Promise<string[]> {
    const requests: string[] = [];
    page.on("request", (request) => { if (/\/menu-swipe-[^/]*\.js$/.test(request.url())) requests.push(request.url()); });
    await page.goto("./");
    await expect(page.locator("[data-launcher]")).not.toHaveAttribute("aria-busy", "true");
    await page.waitForTimeout(1000);
    return requests;
  }

  test.describe("without a touch screen", () => {
    test.use({ hasTouch: false, viewport: { width: 1280, height: 800 } });

    test("a desktop never loads it", async ({ page }) => {
      expect(await swipeChunkRequests(page)).toEqual([]);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(400);
      expect(await swipeChunkRequests(page)).toEqual([]);
    });
  });

  test.describe("on a touch phone", () => {
    test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

    test("Home loads it after its first draw", async ({ page }) => {
      expect(await swipeChunkRequests(page)).toHaveLength(1);
    });

    test("a chunk that does not arrive leaves the page as it is: no reload, and the menu button still works", async ({ page }) => {
      let aborted = 0;
      await page.route(/\/menu-swipe-[^/]*\.js$/, async (route) => {
        aborted += 1;
        await route.abort("internetdisconnected");
      });
      let loads = 0;
      page.on("load", () => { loads += 1; });
      await page.goto("./");
      await expect(page.locator("[data-launcher]")).not.toHaveAttribute("aria-busy", "true");
      await expect.poll(() => aborted).toBe(1);
      await page.waitForTimeout(1000);
      expect(loads).toBe(1);
      expect(await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.endsWith("preload-reload")))).toEqual([]);
      await page.locator("[data-menu-open]").click();
      await expect(menu(page)).toHaveAttribute("open", "");
    });
  });
});

test.describe("the menu's ✕ on a small phone", () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test("is in view at the top before and after the list scrolls to its end, closes the menu and returns the focus", async ({ page }) => {
    await page.goto("./");
    await page.locator("[data-menu-open]").click();
    await expect(menu(page)).toHaveAttribute("open", "");
    // One way to close per place: the old "Close" at the end of the list is gone.
    await expect(menu(page).getByRole("button", { name: "Close" })).toHaveCount(1);
    await expect(closeButton(page)).toBeInViewport({ ratio: 1 });
    const before = await closeButton(page).boundingBox();
    expect(before?.width).toBeGreaterThanOrEqual(44);
    expect(before?.height).toBeGreaterThanOrEqual(44);

    const scrolled = await menu(page).evaluate((dialog) => {
      dialog.scrollTop = dialog.scrollHeight;
      return dialog.scrollTop;
    });
    expect(scrolled).toBeGreaterThan(0); // the list is longer than the screen
    await expect(page.locator('[data-menu] [data-author-linkedin], [data-menu] a[href*="github.com"]').last()).toBeInViewport();
    await expect(closeButton(page)).toBeInViewport({ ratio: 1 });
    expect((await closeButton(page).boundingBox())?.y).toBe(before?.y);

    await closeButton(page).click();
    await expect(menu(page)).not.toHaveAttribute("open");
    await expect(page.locator("[data-menu-open]")).toBeFocused();
  });

  test("the open menu passes axe", async ({ page }) => {
    await page.goto("./");
    await page.locator("[data-menu-open]").click();
    await expect(menu(page)).toHaveAttribute("open", "");
    await page.evaluate(() =>
      Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity).map((one) => one.finished.catch(() => undefined))),
    );
    const results = await new AxeBuilder({ page }).include("dialog[data-menu]").withTags(AXE_TAGS).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});

test.describe("the desktop dropdown", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("has no ✕: a click outside or Escape closes it", async ({ page }) => {
    await page.goto("./");
    await page.locator("[data-menu-open]").click();
    await expect(menu(page)).toHaveAttribute("open", "");
    await expect(closeButton(page)).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(menu(page)).not.toHaveAttribute("open");
    await expect(page.locator("[data-menu-open]")).toBeFocused();
  });
});
