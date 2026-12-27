import { expect, test, type CDPSession, type Locator, type Page } from "@playwright/test";
import { openQuiz, root, screen } from "./support/quiz-ux.ts";
import { fromMenu, useSteps } from "./support/quiz-desk.ts";

// The browser's or the phone's Back closes the top-most open layer — the menu, a sheet, an alert — and nothing else
// (audit 2026-12-11 F-19, DECISIONS 2026-12-11; app/src/router/layers.ts). The route, the scroll and the tool's state
// stay; a layer closed another way leaves no entry behind, so Back after it goes where it went before and Forward never
// reopens it. Every test starts on about:blank, so "leaves the app" is a URL to check (routing.spec explains why).
// page.goBack() is the toolbar's Back and the history traversal an Android phone sends for a page with no close watcher
// (Chrome on Android closes a modal <dialog> itself first: the layer then steps back over its entry, as after Escape).
test.use({ serviceWorkers: "block" });

const menu = (page: Page): Locator => page.locator("dialog[data-menu]");
const sheet = (page: Page, id: string): Locator => page.locator(`dialog[data-dialog="${id}"][open]`);
const alert = (page: Page): Locator => page.getByRole("alertdialog");
const homeView = (page: Page): Locator => page.locator("[data-view=home]");
const hashOf = (page: Page): string => new URL(page.url()).hash;
/** How many layer entries lie at and under the current one (0 = a screen's own entry). */
const layerDepth = (page: Page): Promise<number> => page.evaluate(() => {
  const state: unknown = history.state;
  const depth: unknown = typeof state === "object" && state !== null ? Reflect.get(state, "quizzardLayer") : undefined;
  return typeof depth === "number" ? depth : 0;
});
/** Waits until the history entry on show is the screen's own, after a layer stepped back over its entry. */
const onScreenEntry = (page: Page): Promise<void> => expect.poll(() => layerDepth(page)).toBe(0);

/** Opens a page of the app over about:blank, so one Back too many is seen as leaving it. */
async function start(page: Page, path = "./"): Promise<void> {
  await page.goto("about:blank");
  await page.goto(path);
  await expect(page.locator(":is([data-view=home], [data-miniapp]):visible").first()).toBeVisible();
}

async function openMenu(page: Page): Promise<void> {
  await page.locator("[data-menu-open]").click();
  await expect(menu(page)).toHaveAttribute("open", "");
}

/** Closes the menu the way the screen offers: the ✕ on a phone, Escape in the desktop dropdown (it has no ✕). */
async function closeMenuByHand(page: Page): Promise<void> {
  const close = page.locator("[data-menu-close]");
  if (await close.isVisible()) await close.click();
  else await page.keyboard.press("Escape");
  await expect(menu(page)).not.toHaveAttribute("open");
}

/** Expects that Back now leaves the app: no stray entry of a closed layer is left on the way. */
async function expectBackLeaves(page: Page): Promise<void> {
  await onScreenEntry(page);
  await page.goBack();
  await expect.poll(() => page.url()).toBe("about:blank");
}

test("the menu: Back closes it and keeps the screen and where it was scrolled; the next Back leaves", async ({ page }) => {
  await start(page);
  await page.evaluate(() => { window.scrollTo(0, 400); });
  const url = page.url();
  const scrolled = await page.evaluate(() => window.scrollY);
  expect(scrolled).toBeGreaterThan(0);
  // A click from the script: Playwright's own would first scroll the button (it scrolls away with the page) into view.
  await page.locator("[data-menu-open]").evaluate((button) => { (button as HTMLButtonElement).click(); });
  await expect(menu(page)).toHaveAttribute("open", "");
  await page.goBack();
  await expect(menu(page)).not.toHaveAttribute("open");
  await expect(homeView(page)).toBeVisible();
  expect(page.url()).toBe(url);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  await expectBackLeaves(page);
});

for (const id of ["help", "settings", "whats-new", "report", "about"]) {
  test(`${id} from the menu: Back closes it and shows the menu again, the next Back closes the menu, the next leaves`, async ({ page }) => {
    await start(page);
    await openMenu(page);
    const item = page.locator(`[data-menu] [data-action="${id}"]`);
    await item.click();
    await expect(sheet(page, id)).toBeVisible();
    expect(hashOf(page)).toBe(`#${id}`);
    await page.goBack();
    await expect(sheet(page, id)).toHaveCount(0);
    await expect(menu(page)).toHaveAttribute("open", "");
    await expect(item).toBeFocused();
    expect(hashOf(page)).toBe("");
    await page.goBack();
    await expect(menu(page)).not.toHaveAttribute("open");
    await expect(homeView(page)).toBeVisible();
    await expectBackLeaves(page);
  });
}

test("Share from the menu takes the menu's place: Back closes the Share sheet and the next Back leaves", async ({ page }) => {
  // The fallback sheet (WhatsApp + Copy) is what a desktop without the Web Share API gets.
  await page.addInitScript(() => { Object.defineProperty(Navigator.prototype, "share", { value: undefined }); });
  await start(page);
  await openMenu(page);
  await page.locator('[data-menu] [data-action="share"]').click();
  await expect(sheet(page, "share")).toBeVisible();
  await page.goBack();
  await expect(sheet(page, "share")).toHaveCount(0);
  await expect(menu(page)).not.toHaveAttribute("open");
  await expectBackLeaves(page);
});

test("Help from the menu overtaken by the header's Share before its code came: Help never opens, Back after Share leaves", async ({ page }) => {
  // The menu's entry was held for Help's sheet, which never comes: it goes too (code review 2026-12-11), so the Back
  // after Share is not spent on the closed menu's entry.
  await page.addInitScript(() => { Object.defineProperty(Navigator.prototype, "share", { value: undefined }); });
  await page.setViewportSize({ width: 1280, height: 800 }); // the header's own Share is on Home at this width
  let arrive = (): void => undefined;
  const held = new Promise<void>((resolve) => { arrive = resolve; });
  await page.route(/\/assets\/help-[\w-]+\.js$/, async (route) => {
    await held;
    await route.continue();
  });
  await start(page);
  await openMenu(page);
  const loaded = page.waitForResponse(/\/assets\/help-[\w-]+\.js$/);
  await page.locator('[data-menu] [data-action="help"]').click();
  await expect(menu(page)).not.toHaveAttribute("open");
  await page.locator('[data-header] [data-action="share"]').click();
  await expect(sheet(page, "share")).toBeVisible();
  arrive();
  await loaded;
  await page.evaluate(() => new Promise((resolve) => { setTimeout(resolve, 100); })); // the chunk runs: Help must not open
  await expect(sheet(page, "help")).toHaveCount(0);
  await sheet(page, "share").getByRole("button", { name: "Close", exact: true }).click();
  await expect(sheet(page, "share")).toHaveCount(0);
  await expect(menu(page)).not.toHaveAttribute("open");
  await expectBackLeaves(page);
});

test("nested layers unwind one per Back: menu → Settings → its alert", async ({ page }) => {
  await start(page);
  await openMenu(page);
  await page.locator('[data-menu] [data-action="settings"]').click();
  await sheet(page, "settings").getByRole("button", { name: "Clear my data" }).click();
  await expect(alert(page)).toBeVisible();
  await page.goBack();
  await expect(alert(page)).toHaveCount(0);
  await expect(sheet(page, "settings")).toBeVisible();
  await expect(menu(page)).not.toHaveAttribute("open");
  await page.goBack();
  await expect(sheet(page, "settings")).toHaveCount(0);
  await expect(menu(page)).toHaveAttribute("open", "");
  await page.goBack();
  await expect(menu(page)).not.toHaveAttribute("open");
  await expectBackLeaves(page);
});

test("a sheet with typed text: Back asks first; Keep editing keeps it with its own Back, Discard closes it", async ({ page }) => {
  await start(page);
  await openMenu(page);
  await page.locator('[data-menu] [data-action="report"]').click();
  const report = sheet(page, "report");
  await report.locator('input[name="title"]').fill("The quiz froze");
  await page.goBack();
  await expect(alert(page)).toContainText("Discard your report?");
  await alert(page).getByRole("button", { name: "Keep editing" }).click();
  await expect(alert(page)).toHaveCount(0);
  await expect(report.locator('input[name="title"]')).toHaveValue("The quiz froze");
  await expect.poll(() => layerDepth(page)).toBe(2); // the menu's entry, and the report's again
  await page.goBack();
  await alert(page).getByRole("button", { name: "Discard" }).click();
  await expect(report).toHaveCount(0);
  await expect(menu(page)).toHaveAttribute("open", "");
  await page.goBack();
  await expect(menu(page)).not.toHaveAttribute("open");
  await expectBackLeaves(page);
});

test("closed by hand (✕, Escape, Cancel, a tap outside) nothing is left: Forward reopens nothing, Back leaves", async ({ page }) => {
  await start(page);
  await openMenu(page);
  await closeMenuByHand(page);
  await openMenu(page);
  await page.locator('[data-menu] [data-action="settings"]').click();
  await sheet(page, "settings").getByRole("button", { name: "Close" }).click();
  await expect(menu(page)).toHaveAttribute("open", "");
  await page.locator('[data-menu] [data-action="settings"]').click();
  await sheet(page, "settings").getByRole("button", { name: "Clear my data" }).click();
  await alert(page).getByRole("button", { name: "Cancel" }).click();
  await expect(alert(page)).toHaveCount(0);
  await sheet(page, "settings").getByRole("button", { name: "Clear my data" }).click();
  await page.mouse.click(4, 4); // the alert sits in the middle: the corner is its backdrop
  await expect(alert(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(sheet(page, "settings")).toHaveCount(0);
  await expect(menu(page)).toHaveAttribute("open", ""); // Settings came from the menu: closing it shows the menu again
  await closeMenuByHand(page);
  await onScreenEntry(page);
  expect(hashOf(page)).toBe("");
  await page.goForward();
  await page.waitForTimeout(300); // a reopened layer would be on show by now
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await onScreenEntry(page);
  expect(hashOf(page)).toBe("");
  await expectBackLeaves(page);
});

test("Back then Forward: the closed sheet stays closed and its address is not shown", async ({ page }) => {
  await start(page);
  await openMenu(page);
  await page.locator('[data-menu] [data-action="about"]').click();
  await expect(sheet(page, "about")).toBeVisible();
  await page.goBack();
  await expect(menu(page)).toHaveAttribute("open", "");
  await page.goBack();
  await expect(menu(page)).not.toHaveAttribute("open");
  await page.goForward();
  await page.waitForTimeout(300);
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await onScreenEntry(page);
  expect(hashOf(page)).toBe("");
  await expectBackLeaves(page);
});

test("a deep link to a tool: Back closes the menu over it, then goes Home, then leaves", async ({ page }) => {
  await start(page, "./#/teams");
  await openMenu(page);
  await page.goBack();
  await expect(menu(page)).not.toHaveAttribute("open");
  await expect(page.locator('[data-miniapp="teams"]')).toBeVisible();
  expect(hashOf(page)).toBe("#/teams");
  await page.goBack();
  await expect(homeView(page)).toBeVisible();
  await expectBackLeaves(page);
});

test("a deep link to a sheet (#settings): Back closes it onto the screen, the next Back leaves", async ({ page }) => {
  await page.goto("about:blank");
  await page.goto("./#settings");
  await expect(sheet(page, "settings")).toBeVisible();
  await page.goBack();
  await expect(sheet(page, "settings")).toHaveCount(0);
  await expect(homeView(page)).toBeVisible();
  expect(hashOf(page)).toBe("");
  await expectBackLeaves(page);
});

test("a link in a sheet (About → What's new) takes the sheet's place: one Back closes it", async ({ page }) => {
  await page.goto("about:blank");
  await page.goto("./#about");
  await sheet(page, "about").getByRole("link", { name: "What's new" }).click();
  await expect(sheet(page, "whats-new")).toBeVisible();
  await expect(sheet(page, "about")).toHaveCount(0);
  await page.goBack();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expectBackLeaves(page);
});

/** Follows a link (a hash) with the menu closed by hand: at once, before its step back has landed, or after it. */
async function followAfterMenu(page: Page, hash: string, isAtOnce: boolean): Promise<void> {
  await start(page);
  await openMenu(page);
  await page.evaluate(({ hash, isAtOnce }) => {
    const dropdown = document.querySelector<HTMLDialogElement>("dialog[data-menu]");
    // After the layers' own close listener has asked for its step back: the link is followed before that step lands.
    if (isAtOnce) dropdown?.addEventListener("close", () => { queueMicrotask(() => { location.hash = hash; }); }, { once: true });
    dropdown?.close();
  }, { hash, isAtOnce });
  if (isAtOnce) return;
  await onScreenEntry(page);
  await page.evaluate((link) => { location.hash = link; }, hash);
}

/** Goes Back until the app is left; returns how many Backs that took (at most 5). */
async function backsToLeave(page: Page): Promise<number> {
  for (let backs = 1; backs <= 5; backs += 1) {
    await page.goBack();
    await page.waitForTimeout(150); // a layer's step over an entry of its own lands first
    if (page.url() === "about:blank") return backs;
  }
  return Number.NaN;
}

// A person who taps quickly never has a tap swallowed (csp.spec saw it on a slow phone): the menu closed by hand steps
// back over its entry, and a link followed before that step landed added an entry the step then took away (Chromium
// lands it from where it was asked). Here the link is followed at once, so the step always lands after it; the app
// follows it again, and history ends as after a link followed once the step had landed.
for (const [link, shows] of [["#help", "the sheet"], ["#/teams", "the tool"]] as const) {
  test(`a link followed while the closed menu's step is on its way (${link}): ${shows} opens and stays, history as after a slow tap`, async ({ page }) => {
    const onShow = link === "#help" ? sheet(page, "help") : page.locator('[data-miniapp="teams"]');
    await followAfterMenu(page, link, false);
    await expect(onShow).toBeVisible();
    const slow = await backsToLeave(page);
    await followAfterMenu(page, link, true);
    await expect(onShow).toBeVisible();
    await page.waitForTimeout(300); // a step that landed late would have taken it away by now
    await expect(onShow).toBeVisible();
    expect(hashOf(page)).toBe(link);
    await page.goBack();
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await expect(homeView(page)).toBeVisible();
    expect(1 + (await backsToLeave(page))).toBe(slow);
  });
}

test("a reload with the menu open: the first Back after it does not go to waste", async ({ page }) => {
  await start(page, "./#/teams");
  await openMenu(page);
  await page.reload();
  await expect(page.locator('[data-miniapp="teams"]')).toBeVisible();
  await onScreenEntry(page);
  await page.goBack();
  await expect(homeView(page)).toBeVisible();
});

test("Settings switches the language: Back closes it and the address keeps the language on show", async ({ page }) => {
  await start(page);
  await openMenu(page);
  await page.locator('[data-menu] [data-action="settings"]').click();
  await sheet(page, "settings").locator('label[for="lang-bg"]').click();
  await expect(sheet(page, "settings").locator("h2")).toHaveText("Настройки");
  await page.goBack();
  await expect(menu(page)).toHaveAttribute("open", "");
  await expect.poll(() => new URL(page.url()).pathname).toMatch(/\/bg\/$/);
  await page.goBack();
  await expect(menu(page)).not.toHaveAttribute("open");
  expect(new URL(page.url()).pathname).toMatch(/\/bg\/$/);
});

test("inside Teams: Back closes the menu and an alert of the tool; the names typed stay and the tool is not reopened", async ({ page }) => {
  await start(page, "./#/teams");
  const tool = page.locator('[data-miniapp="teams"]');
  await tool.locator("#names").fill("Ana\nBoris\nChen\nDana");
  await tool.evaluate((element) => { Reflect.set(element, "keptMark", true); });
  await openMenu(page);
  await page.goBack();
  await expect(menu(page)).not.toHaveAttribute("open");
  await expect(tool.locator("#names")).toHaveValue("Ana\nBoris\nChen\nDana");
  expect(await tool.evaluate((element): unknown => Reflect.get(element, "keptMark"))).toBe(true);
  await tool.getByRole("button", { name: "Generate teams" }).click();
  await tool.getByRole("button", { name: /start over/i }).click();
  await expect(alert(page)).toBeVisible();
  await page.goBack();
  await expect(alert(page)).toHaveCount(0);
  await expect(tool.getByRole("button", { name: /start over/i })).toBeVisible(); // Back = Cancel: the teams stay
  expect(hashOf(page)).toBe("#/teams");
  await page.goBack();
  await expect(homeView(page)).toBeVisible();
});

test("in the quiz creator: Back closes the shell's layers without drawing the screen again; its own Back still walks its screens", async ({ page }) => {
  test.setTimeout(60_000);
  await useSteps(page); // screen by screen; the workspace's one Back: quiz-desk-back.spec.ts
  await openQuiz(page);
  const toolDepth = (): Promise<number> => page.evaluate(() => (history.state as { quizzardSub?: number } | null)?.quizzardSub ?? 0);
  const card = root(page).locator('[data-focus="question:q1"]');
  await root(page).locator('[data-focus="round:r1"]').click();
  await card.click();
  const editor = screen(page, "editor");
  await expect(editor).toBeVisible();
  await editor.evaluate((element) => { Reflect.set(element, "keptMark", true); });
  const depth = await toolDepth();
  await openMenu(page);
  await page.goBack();
  await expect(menu(page)).not.toHaveAttribute("open");
  await page.waitForTimeout(100); // the creator looks at a traversal one task later
  expect(await editor.evaluate((element): unknown => Reflect.get(element, "keptMark"))).toBe(true);
  expect(await toolDepth()).toBe(depth);
  // Its own Back: the editor closes onto the card that opened it.
  await page.goBack();
  await expect(editor).toHaveCount(0);
  await expect(card).toBeFocused();
  // An alert of the tool through the shell: Back is Cancel, the round keeps its questions, the focus its button.
  const more = root(page).locator('.quiz-round-tools [data-round-action="more"]');
  await fromMenu(root(page).locator(".quiz-round-tools"), "data-delete");
  await expect(alert(page)).toContainText("Delete “History”?");
  const before = await toolDepth();
  await page.goBack();
  await expect(alert(page)).toHaveCount(0);
  await expect(root(page).locator("[data-question]")).toHaveCount(3);
  await expect(more).toBeFocused();
  expect(await toolDepth()).toBe(before);
  await page.goBack();
  await expect.poll(toolDepth).toBe(before - 1);
});

test("in the quiz creator: Clear Quizzes data in Settings, then ✕ — no entry of Settings is left: a reload and Back open nothing", async ({ page }) => {
  // The creator shows its library in Settings' own entry (the quiz is gone); that entry stays Settings', so the ✕ steps
  // back over it. It once lost the layer's depth there: Settings' address stayed, a reload opened Settings again
  // (quiz-celebrate "Settings → Your data", 1 run in 16) and Back reopened it.
  test.setTimeout(60_000);
  await openQuiz(page);
  await openMenu(page);
  await page.locator('[data-menu] [data-action="settings"]').click();
  await sheet(page, "settings").locator('[data-area="quiz"]').getByRole("button", { name: "Clear Quizzes data" }).click();
  await alert(page).getByRole("button", { name: "Delete" }).click();
  await expect(sheet(page, "settings").locator('[data-area="quiz"] .row-value')).toHaveText("Nothing saved");
  await expect(root(page).locator("[data-new-quiz]")).toBeVisible(); // the library, in Settings' entry
  await sheet(page, "settings").getByRole("button", { name: "Close", exact: true }).click();
  await expect(sheet(page, "settings")).toHaveCount(0);
  await expect(menu(page)).toHaveAttribute("open", ""); // Settings was opened from the menu
  await expect.poll(() => hashOf(page)).toBe("#/quiz");
  await page.reload();
  await expect(root(page).locator("[data-new-quiz]")).toBeVisible();
  await onScreenEntry(page);
  await expect(sheet(page, "settings")).toHaveCount(0);
  await page.goBack(); // the creator's own entry below (the library the quiz was opened from)
  await expect(root(page).locator("[data-new-quiz]")).toBeVisible();
  expect(hashOf(page)).toBe("#/quiz");
  await page.goBack();
  await expect(homeView(page)).toBeVisible();
  await expect(sheet(page, "settings")).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test.skip(({ browserName }) => browserName !== "chromium", "touch input through the Chrome DevTools Protocol");

  /** A right flick across the middle of the screen (menu-swipe.spec: six steps, no pauses, well inside 600 ms). */
  async function swipeRight(cdp: CDPSession, page: Page): Promise<void> {
    const width = page.viewportSize()?.width ?? 390;
    const [from, to] = [Math.round(width * 0.25), Math.round(width * 0.8)];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from, y: 400 }] });
    for (let step = 1; step <= 6; step += 1) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from + ((to - from) * step) / 6, y: 400 }] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }

  test("the menu closed by a swipe leaves no entry: Back leaves", async ({ page }) => {
    await start(page);
    await expect(page.locator("[data-launcher]")).not.toHaveAttribute("aria-busy", "true");
    const cdp = await page.context().newCDPSession(page);
    await openMenu(page);
    await expect(async () => {
      await swipeRight(cdp, page); // the swipe loads after the first draw: the first one may come too early
      await expect(menu(page)).not.toHaveAttribute("open", "", { timeout: 1000 });
    }).toPass({ timeout: 10_000 });
    await expectBackLeaves(page);
  });

  // A right flick over the open menu on Home, the browser's swipe-back left on: the app's swipe closes the menu, and the
  // browser's own swipe-back (Chromium's overscroll history navigation, a Back) is off there (layout.css), so the flick
  // is one step, never two out of the app.
  test("on Home a right flick over the open menu closes it and nothing else", async ({ page }) => {
    await start(page);
    await expect(page.locator("[data-launcher]")).not.toHaveAttribute("aria-busy", "true");
    const cdp = await page.context().newCDPSession(page);
    await expect(async () => {
      if (!(await menu(page).evaluate((dialog) => (dialog as HTMLDialogElement).open))) await openMenu(page);
      await swipeRight(cdp, page); // the swipe loads after the first draw: the first one may come too early
      await expect(menu(page)).not.toHaveAttribute("open", "", { timeout: 1000 });
    }).toPass({ timeout: 10_000 });
    await page.waitForTimeout(300); // a second step back would have landed by now
    await onScreenEntry(page);
    await expect(homeView(page)).toBeVisible();
    await expectBackLeaves(page);
  });
});
