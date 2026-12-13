import AxeBuilder from "@axe-core/playwright";
import { fileURLToPath } from "node:url";
import { expect, test, type CDPSession, type Locator, type Page } from "@playwright/test";
import { openQuiz } from "./support/quiz-ux.ts";

// The menu on phones (Moni 2026-12-11, DECISIONS): a sideways flick of one finger opens the side sheet (left) and
// closes it (right) — on Home and, since 2026-12-13, in every tool where the header's menu button is on show; never over
// another dialog, never for a scroll, never from something that moves sideways itself; and a ✕ at the top of the sheet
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

/** The two ends of {@link swipe}: a quarter and four fifths of the screen's width. */
function swipeEnds(page: Page): readonly [number, number] {
  const width = page.viewportSize()?.width ?? 390;
  return [Math.round(width * 0.25), Math.round(width * 0.8)];
}

/** A flick to the left (opens) or right (closes) across the screen, at `y` (the middle of the screen by default). */
async function swipe(cdp: CDPSession, page: Page, direction: "left" | "right", y = 400): Promise<void> {
  const [left, right] = swipeEnds(page);
  await drag(cdp, direction === "left" ? [right, y] : [left, y], direction === "left" ? [left, y] : [right, y]);
}

/**
 * Opens Home and waits until the swipe is listening (it loads apart, after the first draw): the first left swipe that
 * opens the menu proves it, then Escape closes the menu again. Every "nothing happens" below is measured after this.
 */
async function homeWithSwipe(page: Page): Promise<CDPSession> {
  await page.goto("./");
  await expect(page.locator("[data-launcher]")).not.toHaveAttribute("aria-busy", "true");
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

// Moni 2026-12-13: the same swipe inside the tools (Quizzes, Teams, Scores, Answer sheet), wherever the header's menu
// button is on show. A sideways move that starts on something that moves sideways itself (a field, a scroller, a move
// handle, a slider), any open dialog and the played quiz's stage keep their own (ui/swipe-start.ts, DECISIONS
// 2026-12-13). The browser's own swipe-back is not turned off here: the closing flick must be one step, not two.
test.describe("swipe inside the tools", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test.skip(({ browserName }) => browserName !== "chromium", "touch input through the Chrome DevTools Protocol");

  const layerDepth = (page: Page) => page.evaluate(() => (history.state as { quizzardLayer?: number } | null)?.quizzardLayer ?? 0);
  const tool = (page: Page, id: string) => page.locator(`[data-miniapp="${id}"]`);

  /**
   * Opens a tool from Home's card, as a person does: Home stays in the history under it, so a second step back (the
   * browser's own swipe-back on the closing flick) would land there and show.
   */
  async function openTool(page: Page, id: string): Promise<void> {
    await page.goto("./");
    await page.locator(`[data-card="${id}"]`).click();
    await expect(tool(page, id)).toBeVisible();
  }

  /**
   * A row of the screen where both ends of a swipe start on nothing that moves sideways itself (no field, scroller,
   * handle or slider under either end), searched from the top. A stricter copy of the rules of ui/swipe-start.ts (every
   * field counts, focused or not), only to choose where the finger goes; the app decides with its own.
   */
  async function plainY(page: Page): Promise<number> {
    return page.evaluate((xs) => {
      const owns = (start: Element): boolean => {
        for (let element: Element | null = start; element !== null; element = element.parentElement) {
          const style = getComputedStyle(element);
          if (["input", "textarea", "select"].includes(element.localName) || element.getAttribute("role") === "slider") return true;
          if (!["auto", "manipulation"].includes(style.touchAction)) return true;
          if (["auto", "scroll"].includes(style.overflowX) && element.scrollWidth > element.clientWidth) return true;
        }
        return false;
      };
      for (let y = 120; y < innerHeight - 40; y += 12) {
        if (xs.every((x) => { const hit = document.elementFromPoint(x, y); return hit !== null && !owns(hit); })) return y;
      }
      throw new Error("no row on screen where a swipe starts on nothing of its own");
    }, swipeEnds(page));
  }

  /** What the swipe must leave as it was: the address, the scroll position and every field's value in the tool. */
  const screenState = (page: Page) => page.evaluate(() => ({
    hash: location.hash,
    scrollY: Math.round(scrollY),
    values: [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(".outlet input, .outlet textarea")].map((field) => field.value),
  }));

  /** Waits until the swipe listens (it loads apart, after the first draw): a left swipe opens the menu; the ✕ closes it. */
  async function swipeReady(page: Page): Promise<CDPSession> {
    const cdp = await page.context().newCDPSession(page);
    await expect(async () => {
      await swipe(cdp, page, "left", await plainY(page));
      await expect(menu(page)).toHaveAttribute("open", "", { timeout: 1000 });
    }).toPass({ timeout: 10_000 });
    await closeButton(page).click();
    await expect(menu(page)).not.toHaveAttribute("open");
    await expect.poll(() => layerDepth(page)).toBe(0);
    return cdp;
  }

  /**
   * A left swipe opens the menu, a right swipe closes it: the focus goes to the menu button (nothing had it before), the
   * menu's history entry is stepped back over once, and the screen below is as it was.
   */
  async function expectSwipeOpensAndCloses(page: Page, cdp: CDPSession): Promise<void> {
    await page.evaluate(() => { scrollTo(0, 80); (document.activeElement as HTMLElement | null)?.blur(); });
    const before = await screenState(page);
    const y = await plainY(page);
    await swipe(cdp, page, "left", y);
    await expect(menu(page)).toHaveAttribute("open", "");
    await expect(page.locator('[data-menu] [data-action="help"]')).toBeFocused();
    await swipe(cdp, page, "right", y);
    await expect(menu(page)).not.toHaveAttribute("open");
    await expect(page.locator("[data-menu-open]")).toBeFocused();
    await expect.poll(() => layerDepth(page)).toBe(0);
    await page.waitForTimeout(300); // a second step back (the browser's own swipe-back) would have landed by now
    expect(await screenState(page)).toEqual(before);
  }

  /** A left flick that starts on `target`, from its middle, 150 px long. */
  async function flickFrom(cdp: CDPSession, target: Locator): Promise<void> {
    const box = await target.boundingBox();
    if (box === null) throw new Error("the start of the swipe is not on screen");
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    expect(x).toBeGreaterThanOrEqual(100); // room for a flick that would open the menu anywhere else
    await drag(cdp, [x, y], [x - 150, y]);
  }

  /** The tag of the focused element inside the tool, or "" when the focus is not in a tool. */
  const focusedInTool = (page: Page) => page.evaluate(() => document.activeElement?.closest(".outlet") ? document.activeElement.localName : "");

  /**
   * A left flick that starts on a field nobody is writing in opens the menu: it leaves the field to the swipe, and the
   * flick neither focuses the field (no keyboard) nor opens what a tap on it opens. The ✕ closes the menu again.
   */
  async function expectMenuFromField(page: Page, cdp: CDPSession, field: Locator): Promise<void> {
    await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
    const before = await screenState(page);
    await flickFrom(cdp, field);
    await expect(menu(page)).toHaveAttribute("open", "");
    await expect(page.locator('[data-menu] [data-action="help"]')).toBeFocused();
    await closeButton(page).click();
    await expect(menu(page)).not.toHaveAttribute("open");
    await expect.poll(() => layerDepth(page)).toBe(0);
    expect(await focusedInTool(page)).toBe("");
    await expect(field).not.toBeFocused();
    expect(await screenState(page)).toEqual(before);
  }

  /** A left flick that starts on `target` does not open the menu. */
  async function expectNoMenuFrom(page: Page, cdp: CDPSession, target: Locator): Promise<void> {
    await flickFrom(cdp, target);
    await page.waitForTimeout(400);
    await expect(menu(page)).not.toHaveAttribute("open");
  }

  /** A left flick across a plain row does not open the menu (a dialog is open, or the header is not on show). */
  async function expectNoMenuAt(page: Page, cdp: CDPSession, y = 400): Promise<void> {
    await swipe(cdp, page, "left", y);
    await page.waitForTimeout(400);
    await expect(menu(page)).not.toHaveAttribute("open");
  }

  test("Teams: on the names and on the teams it made; from the names box unless the caret is in it; Back closes a swiped menu and stays", async ({ page }) => {
    await openTool(page, "teams");
    const names = tool(page, "teams").locator("#names");
    await names.fill("Ana\nBoris\nVesko\nGergana\nDimo");
    const cdp = await swipeReady(page);
    await expectSwipeOpensAndCloses(page, cdp);
    // The box fills most of the screen: without the caret in it, a flick there is the menu's.
    await expectMenuFromField(page, cdp, names);
    // With the caret in it the finger may be dragging the caret or a selection: the flick is the box's.
    await names.focus();
    await expectNoMenuFrom(page, cdp, names);
    await expect(names).toBeFocused();
    await expect(names).toHaveValue("Ana\nBoris\nVesko\nGergana\nDimo");
    await names.blur();

    await tool(page, "teams").getByRole("button", { name: "Generate teams" }).click();
    await expect(tool(page, "teams").locator("[data-results]")).toBeVisible();
    await expectSwipeOpensAndCloses(page, cdp);

    // Back over a menu the swipe opened closes the menu and nothing else.
    const before = await screenState(page);
    await swipe(cdp, page, "left", await plainY(page));
    await expect(menu(page)).toHaveAttribute("open", "");
    await page.goBack();
    await expect(menu(page)).not.toHaveAttribute("open");
    await page.waitForTimeout(300);
    expect(await screenState(page)).toEqual(before);
    await expect(tool(page, "teams").locator("[data-results]")).toBeVisible();
  });

  test("Scores: on the first screen and in a game, also from a player's name field; not while a Scores dialog is open", async ({ page }) => {
    await openTool(page, "scores");
    await expect(page.getByRole("textbox", { name: "Player name", exact: true })).toBeVisible();
    const cdp = await swipeReady(page);
    await expectSwipeOpensAndCloses(page, cdp);

    for (const name of ["Ana", "Boris", "Vesko"]) {
      await page.getByRole("textbox", { name: "Player name", exact: true }).fill(name);
      await page.getByRole("button", { name: "Add", exact: true }).click();
    }
    await page.getByRole("button", { name: "Increase score for Ana" }).click();
    await expectSwipeOpensAndCloses(page, cdp);
    await expectMenuFromField(page, cdp, page.getByRole("textbox", { name: "Player name for Boris" }));

    await page.getByRole("button", { name: /^Adjust score for Ana/ }).click();
    const adjust = page.getByRole("dialog");
    await expect(adjust).toBeVisible();
    await expectNoMenuAt(page, cdp, 200);
    await expect(adjust).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(adjust).toBeHidden();
  });

  test("Answer sheet: on round 1 and on a round with answers, also from an answer line; never from the move handle, the round tabs, the writing panel or a confirm", async ({ page }) => {
    const sheet = tool(page, "sheet");
    const rows = sheet.locator("[data-round] .sheet-row");
    await openTool(page, "sheet");
    await expect(rows).toHaveCount(1);
    const cdp = await swipeReady(page);
    await expectSwipeOpensAndCloses(page, cdp);

    // Two answers through the writing panel; the panel open is a dialog: no menu over it.
    await rows.first().locator(".sheet-answer").click();
    const pad = sheet.locator("dialog.sheet-pad");
    await pad.locator("textarea").fill("The Seine");
    await expectNoMenuAt(page, cdp, 200);
    await expect(pad).toBeVisible();
    await pad.locator("[data-pad-next]").click();
    await pad.locator("textarea").fill("Imhotep");
    await pad.locator("[data-pad-done]").click();
    await expect(pad).toBeHidden();
    await rows.first().locator('[data-mark-button="right"]').click();
    await expectSwipeOpensAndCloses(page, cdp);
    // Most of a phone's screen is answer lines (read-only: a tap opens the writing panel): a flick on one is the menu's,
    // and it does not open the panel.
    await expectMenuFromField(page, cdp, rows.nth(1).locator(".sheet-answer"));
    await expect(pad).toBeHidden();

    // The move handle sits at the screen's left edge, where no flick to the left has room: the row is shifted to the
    // right for this check only (through the CSSOM: the page's CSP refuses a <style>), so the flick could open the menu
    // from any other start.
    const handle = sheet.getByRole("button", { name: "Move answer 2", exact: true });
    await rows.nth(1).evaluate((row) => { (row as HTMLElement).style.translate = "160px"; });
    await expectNoMenuFrom(page, cdp, handle);
    await rows.nth(1).evaluate((row) => { (row as HTMLElement).style.translate = ""; });
    await expect(rows.locator(".sheet-answer").first()).toHaveValue("The Seine"); // the lines did not move

    await page.getByRole("banner").getByRole("button", { name: "Clear game" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toBeVisible();
    await expectNoMenuAt(page, cdp, 200);
    await expect(confirm).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(confirm).toBeHidden();

    // Enough rounds that the tabs scroll sideways: a flick there scrolls them, never the menu.
    const add = sheet.getByRole("button", { name: "New round" });
    for (let count = 0; count < 12; count += 1) await add.click();
    const tabs = sheet.locator("[data-tabs]");
    expect(await tabs.evaluate((strip) => strip.scrollWidth > strip.clientWidth)).toBe(true);
    await expectNoMenuFrom(page, cdp, tabs);
  });

  test("Quizzes: in the library and the question editor; never from a text field with the caret in it", async ({ page }) => {
    await openTool(page, "quiz");
    await expect(tool(page, "quiz").locator("#quiz-library-title")).toBeVisible();
    const cdp = await swipeReady(page);
    await expectSwipeOpensAndCloses(page, cdp);

    await tool(page, "quiz").locator("[data-new-quiz]").click();
    await expect(tool(page, "quiz").locator('[data-screen="editor"]')).toBeVisible();
    const prompt = tool(page, "quiz").locator("[data-prompt]");
    await prompt.fill("Which river flows through Paris?");
    await expectSwipeOpensAndCloses(page, cdp);
    await prompt.focus();
    await expectNoMenuFrom(page, cdp, prompt);
    await expect(prompt).toBeFocused();
    await expect(prompt).toHaveValue("Which river flows through Paris?");
  });

  test("Quizzes: never from the cut window's handles", async ({ page }) => {
    test.slow(); // the cut window reads the clip with WebCodecs
    await page.goto("./#/quiz");
    await tool(page, "quiz").locator("[data-new-quiz]").click();
    await expect(tool(page, "quiz").locator('[data-screen="editor"]')).toBeVisible();
    const cdp = await swipeReady(page);
    await tool(page, "quiz").locator(".quiz-chip", { hasText: "Video" }).first().click();
    await tool(page, "quiz").locator("[data-media-input]").setInputFiles(fileURLToPath(new URL("./fixtures/quiz-media/clip.webm", import.meta.url)));
    const end = tool(page, "quiz").locator('dialog[data-cut] [data-cut-handle="to"]');
    await expect(end).toHaveAttribute("aria-valuemax", /^6\.\d$/);
    // At the clip's end the handle overhangs the window's edge: 2 s back with the keys puts it in the middle of the bar.
    await end.focus();
    await page.keyboard.press("Shift+ArrowLeft");
    await page.keyboard.press("Shift+ArrowLeft");
    await expect(end).toHaveAttribute("aria-valuenow", /^4\.\d$/);
    await end.blur();
    await expectNoMenuFrom(page, cdp, end);
    await expect(tool(page, "quiz").locator("dialog[data-cut]")).toBeVisible();
    await expect(end).toBeFocused(); // the touch began on the handle: it took the focus (media/cut/trim.ts)
  });

  test("Quizzes: not on the stage of a game (the header is not on show there)", async ({ page }) => {
    await openQuiz(page);
    const cdp = await swipeReady(page);
    await tool(page, "quiz").locator("[data-play-quiz]").click();
    await expect(page.locator('.qp-stage[data-stage="live"] [data-view="title"]')).toBeVisible();
    await expect(page.locator("[data-menu-open]")).toBeHidden();
    await expectNoMenuAt(page, cdp);
  });
});

// G-05: the swipe's chunk loads only where it can act, and a failed load of this extra never reloads the page.
test.describe("where the swipe loads", () => {
  /** Opens Home (or another address) and returns the requests for the swipe's chunk made within a second of its first draw. */
  async function swipeChunkRequests(page: Page, address = "./"): Promise<string[]> {
    const requests: string[] = [];
    page.on("request", (request) => { if (/\/menu-swipe-[^/]*\.js$/.test(request.url())) requests.push(request.url()); });
    await page.goto(address);
    if (address === "./") await expect(page.locator("[data-launcher]")).not.toHaveAttribute("aria-busy", "true");
    else await expect(page.locator(".outlet [data-miniapp]")).toBeVisible();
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

    test("a tool opened from its address loads it after its first draw (DECISIONS 2026-12-13)", async ({ page }) => {
      expect(await swipeChunkRequests(page, "./#/teams")).toHaveLength(1);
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
