import { pathToFileURL } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { pressExport, tool } from "./support/quiz-desk.ts";

// C-14 of the 2026-12-11 audit, a quick mute: the first switch of the stage's menu on every device, a button with a
// pressed state on a wide bar (not on a phone's five buttons, nor below 900 px where the tools have no room), a small
// mark on the stage while every sound is off — never over a text or a control; a phone's stage has no free edge, so
// there the menu button carries it —, kept with the game through a reload, and the same in the exported one-file quiz.

const DEFAULTS = { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "open" };
const PLANETS = [{ id: "a", text: "Mars" }, { id: "b", text: "Europa" }, { id: "c", text: "Venus" }];
const QUIZ_ID = "sound-off";
const QUIZ = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: QUIZ_ID, name: "Quiet night", createdAt: "2026-12-11T10:00:00.000Z", updatedAt: "2026-12-11T10:00:00.000Z", language: "en", settings: { teams: 4 },
    rounds: [{ id: "r1", kind: "standard", name: "Space", manualAdvance: true, defaults: DEFAULTS, questions: [
      { id: "c1", kind: "text", prompt: "Which planet is red, and which one has the longest day of all the planets?", answer: { type: "choice", options: PLANETS, correct: ["a"] } },
      { id: "o1", kind: "text", prompt: "Which river flows through Paris?", answer: { type: "open", text: "The Seine" } },
    ] }],
  },
};

const stage = (page: Page): Locator => page.locator('.qp-stage[data-stage="live"]');
const mark = (page: Page): Locator => stage(page).locator("[data-muted]");
const muteButton = (page: Page): Locator => page.locator('.qp-bar [data-control="mute"]');
const menuMark = (page: Page): Locator => page.locator('.qp-bar [data-control="menu"] [data-muted-mark]');

async function play(page: Page): Promise<void> {
  await page.goto("./#/quiz");
  await expect(page.locator('[data-miniapp="quiz"]').getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [QUIZ]);
  await page.reload();
  await page.locator('[data-miniapp="quiz"] .quiz-card button').first().click();
  await tool(page).locator("[data-play-quiz]").click();
  await expect(stage(page).locator('[data-view="title"]')).toBeVisible();
}

/** Turns mute on or off with the menu's first switch. */
async function muteFromMenu(page: Page, isOn: boolean): Promise<void> {
  await page.locator('.qp-bar [data-control="menu"]').click();
  const box = page.locator('[data-dialog="menu"] input.qp-switch-box').first();
  await expect(box).toHaveAttribute("data-mute", "");
  await box.setChecked(isOn);
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-dialog="menu"]')).toBeHidden();
}

/** What on the stage the mark lies over: texts and controls, each as far as its scrolling list shows it. */
const under = (page: Page): Promise<string[]> => stage(page).evaluate((element) => {
  const box = element.querySelector("[data-muted]")?.getBoundingClientRect();
  if (!box) return ["no mark"];
  const out: string[] = [];
  for (const node of element.querySelectorAll<HTMLElement>(".qp-canvas *")) {
    const hasText = [...node.childNodes].some((child) => child instanceof Text && child.data.trim() !== "");
    if (!(hasText || node.matches("button, input")) || !node.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    let rect = node.getBoundingClientRect();
    for (let parent = node.parentElement; parent && parent !== element; parent = parent.parentElement) {
      if (getComputedStyle(parent).overflowY === "visible") continue;
      const clip = parent.getBoundingClientRect();
      rect = new DOMRect(rect.left, Math.max(rect.top, clip.top), rect.width, Math.max(0, Math.min(rect.bottom, clip.bottom) - Math.max(rect.top, clip.top)));
    }
    if (rect.width > 0 && rect.height > 0 && box.left < rect.right && rect.left < box.right && box.top < rect.bottom && rect.top < box.bottom) out.push(`${node.className || node.tagName}: ${node.textContent.trim().slice(0, 20)}`);
  }
  return out;
});

test("a wide bar: mute is a pressed button, the stage shows its mark, a reload keeps it, the menu's first switch says so", async ({ page, isMobile }) => {
  test.skip(isMobile, "a phone's bar has no mute: the phone test below");
  await page.setViewportSize({ width: 1280, height: 720 });
  await play(page);
  await expect(muteButton(page)).toHaveAttribute("aria-pressed", "false");
  await expect(mark(page)).toBeHidden();
  await muteButton(page).click();
  await expect(muteButton(page)).toHaveAttribute("aria-pressed", "true");
  await expect(mark(page)).toBeVisible();
  await expect(mark(page)).toHaveAccessibleName("Sound off");
  // The bar has its pressed button here: the menu's mark is for the narrow bars.
  await expect(menuMark(page)).toBeHidden();
  await page.reload();
  // The kept game opens again by itself, on the screen it was on.
  await expect(stage(page).locator('[data-view="title"]')).toBeVisible();
  await expect(mark(page)).toBeVisible();
  await expect(muteButton(page)).toHaveAttribute("aria-pressed", "true");
  await page.locator('.qp-bar [data-control="menu"]').click();
  await expect(page.locator('[data-dialog="menu"] input[data-mute]')).toBeChecked();
});

test("below 900 px and on a phone: no mute on the bar, the menu's first switch; the menu button carries the mark", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await play(page);
  await expect(muteButton(page)).toBeHidden();
  await expect(menuMark(page)).toBeHidden();
  await muteFromMenu(page, true);
  // A compact stage uses every edge: its mark is on the menu button, not over the content.
  await expect(mark(page)).toBeHidden();
  await expect(menuMark(page)).toBeVisible();
  // The mark is drawn only: the button's name says it (review 2026-12-12).
  await expect(page.locator('.qp-bar [data-control="menu"]')).toHaveAccessibleName("Menu, sound off");
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(page.locator(".qp-bar button:visible")).toHaveCount(5);
  await expect(menuMark(page)).toBeVisible();
  await expect(mark(page)).toBeHidden();
  await muteFromMenu(page, false);
  await expect(menuMark(page)).toBeHidden();
  await expect(page.locator('.qp-bar [data-control="menu"]')).toHaveAccessibleName("Menu");
});

// One test per size: each starts from a clean page, so no kept game goes on where an earlier size left it.
for (const [width, height] of [[1280, 720], [1000, 640], [1920, 1080], [360, 740], [320, 568], [844, 390]] as const) {
  test(`the mark lies over no text and no control at ${String(width)} × ${String(height)}, on every kind of screen`, async ({ page, isMobile }) => {
    test.skip(isMobile, "the check sets its own window size: the desktop project runs it");
    await page.setViewportSize({ width, height });
    await play(page);
    await muteFromMenu(page, true);
    // Below 900 px the stage is upright or compact: the mark is on the menu button instead.
    await expect(width < 900 ? menuMark(page) : mark(page)).toBeVisible();
    await expect(width < 900 ? mark(page) : menuMark(page)).toBeHidden();
    for (let press = 0; press < 9; press += 1) {
      const view = (await stage(page).locator(".qp-view").getAttribute("data-view")) ?? "";
      expect(await under(page), view).toEqual([]);
      await page.locator('.qp-bar [data-control="next"]').click();
      await page.waitForTimeout(250);
    }
  });
}

test("the exported file: the menu's first switch mutes, the mark shows, a reload keeps it", async ({ page, browser }, testInfo) => {
  await page.goto("./#/quiz");
  await expect(page.locator('[data-miniapp="quiz"]').getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [QUIZ]);
  await page.reload();
  await page.locator('[data-miniapp="quiz"] .quiz-card button').first().click();
  const download = page.waitForEvent("download");
  await pressExport(page);
  const path = testInfo.outputPath("Quiet night.html");
  await (await download).saveAs(path);
  const context = await browser.newContext({ offline: true, viewport: { width: 1280, height: 720 } });
  const file = await context.newPage();
  await file.goto(pathToFileURL(path).href);
  await expect(stage(file).locator('[data-view="title"]')).toBeVisible();
  await muteFromMenu(file, true);
  await expect(mark(file)).toBeVisible();
  await expect(muteButton(file)).toHaveAttribute("aria-pressed", "true");
  await file.reload();
  await expect(mark(file)).toBeVisible();
  await context.close();
});
