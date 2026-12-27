import { expect, test, type Page } from "@playwright/test";
import { control, play, root, stage, view } from "./support/quiz-ux.ts";
import { tool } from "./support/quiz-desk.ts";

// The host's guards against one wrong tap and the score entry's rule (audit of 2026-12-11, package P2: D-10, C-06 = D-11,
// D-09, D-13): ✕ asks in the middle of a game and says whether Play continues it; a double tap on Start is one press; a
// jump from the menu can be taken back; a typed score is never changed silently; the menu of a touch screen leads with
// its switches and has no keys; the bar of a touch screen has no audience window.

const next = async (page: Page, times = 1): Promise<void> => { for (let n = 0; n < times; n += 1) await page.keyboard.press("Space"); };
const confirm = (page: Page) => page.locator('[data-dialog="confirm"]');
const menu = (page: Page) => page.locator('[data-dialog="menu"]');

test("D-10: ✕ in the middle of a game asks first with Cancel focused; on the title it leaves at once", async ({ page }) => {
  await play(page);
  await control(page, "exit").click();
  await expect(tool(page).locator("[data-play-quiz]")).toBeFocused(); // the title: nothing in progress
  await tool(page).locator("[data-play-quiz]").click();
  // The keys go to the game once its first screen is drawn: pressed before, they would be lost.
  await expect(view(page, "title")).toBeVisible();
  await next(page, 3);
  await control(page, "exit").click();
  await expect(confirm(page).locator("h2")).toHaveText("Leave the game?");
  await expect(confirm(page)).toContainText("The game is kept: Play continues it where you left it.");
  await expect(confirm(page).locator('[data-confirm="cancel"]')).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(stage(page)).toBeVisible();
  await control(page, "exit").click();
  await confirm(page).locator('[data-confirm="ok"]').click();
  await expect(tool(page).locator("[data-play-quiz]")).toBeFocused();
});

test("D-10: a sample's ✕ says its game is not kept", async ({ page }) => {
  await page.goto("./#/quiz");
  await root(page).locator("[data-samples]").click();
  await root(page).locator("[data-sheet] [data-sample]").first().click();
  await root(page).locator("[data-sheet] [data-sample-play]").click();
  await expect(view(page, "title")).toBeVisible();
  await next(page, 2);
  await control(page, "exit").click();
  await expect(confirm(page)).toContainText("A sample's game is not kept: Play starts it again from the beginning.");
  await expect(confirm(page).locator('[data-confirm="ok"]')).toHaveAttribute("data-danger", "");
});

test("D-10: a double tap on Start is one press: the Teams screen shows", async ({ page }) => {
  await play(page);
  await control(page, "next").dblclick();
  await expect(view(page, "teams-view")).toBeVisible();
});

test("D-10: a jump from the menu offers “Back to where I was”", async ({ page }) => {
  await play(page);
  await next(page, 2);
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-jump="end"]').click();
  await expect(view(page, "final")).toBeVisible();
  const strip = page.locator("[data-undo-strip]");
  await expect(strip).toContainText("You went to another screen");
  await strip.getByRole("button", { name: "Back to where I was" }).click();
  await expect(view(page, "rules")).toBeVisible();
});

test("C-06: a typed score is counted as a half and says so; past the round's points it says so; text is refused", async ({ page }) => {
  await play(page);
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-jump-screen="score"]').first().click();
  const field = stage(page).locator(".qp-stepper-field").first();
  await expect(view(page, "score")).toBeVisible();
  if (!(await field.isVisible())) await next(page); // an upright phone shows the answers first, then the points
  await expect(field).toHaveAttribute("enterkeyhint", "next");
  const note = page.locator("#qp-field-note");
  // One live region of the player says the notes: in the page, empty and not display:none before the first one
  // (code review 2026-12-12: a live region that comes with its text is often not read out); the bubble is for the eyes.
  const voice = page.locator("[data-field-voice]");
  await expect(voice).toHaveAttribute("role", "status");
  await expect(voice).toHaveText("");
  expect(await voice.evaluate((element) => getComputedStyle(element).display)).not.toBe("none");
  await field.fill("2.3");
  await expect(note).toHaveText("Counted as 2.5");
  await expect(voice).toHaveText("Counted as 2.5");
  await expect(note).toHaveAttribute("aria-hidden", "true");
  await expect(field).toHaveAttribute("aria-describedby", "qp-field-note");
  await field.fill("7");
  await expect(note).toHaveText("More than the round's 3 points");
  await field.fill("abc");
  await expect(note).toHaveText("Type a number from 0 to 999");
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await field.fill("");
  await field.blur();
  await expect(field).toHaveValue("0");
});

test("D-09 + D-13: a touch screen's menu leads with its switches and has no keys; its bar has no audience window", async ({ page, isMobile }) => {
  await page.setViewportSize(isMobile ? { width: 844, height: 390 } : { width: 1280, height: 800 });
  await play(page);
  await expect(control(page, "audience")).toBeVisible({ visible: !isMobile });
  await page.keyboard.press("KeyM");
  const order = await menu(page).evaluate((dialog) => {
    const at = (selector: string): number => [...dialog.querySelectorAll("*")].findIndex((element) => element.matches(selector));
    return { auto: at("[data-auto]"), grid: at("[data-jump-grid]"), keys: at(".qp-keys"), note: at("[data-audience-note]") };
  });
  if (isMobile) {
    expect(order.auto).toBeLessThan(order.grid);
    expect([order.keys, order.note > 0]).toEqual([-1, true]);
  } else {
    expect(order.grid).toBeLessThan(order.auto);
    expect([order.keys > 0, order.note]).toEqual([true, -1]);
  }
});
