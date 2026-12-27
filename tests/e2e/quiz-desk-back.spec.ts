import { expect, test, type Page } from "@playwright/test";
import { control, focused, openQuiz, root, screen, undoToast, unfinishedNight, view } from "./support/quiz-ux.ts";
import { backToLibrary, desk, fromMenu, openAi, pressExport, roundCards, tool } from "./support/quiz-desk.ts";

// Ways out of the workspace, and into it (docs/quiz-creator/WORKSPACE.md §3): selecting adds no history entry, so one Back
// leaves for the library; a window made narrower or wider shows the same thing in the other arrangement, both ways.
test.use({ serviceWorkers: "block" });
test.skip(({ isMobile }) => isMobile, "the workspace is a computer's");

const WIDE = { width: 1280, height: 720 };
const NARROW = { width: 1000, height: 720 };
const depth = (page: Page): Promise<number> => page.evaluate(() => (history.state as { quizzardSub?: number } | null)?.quizzardSub ?? 0);

test("one Back leaves for the library whatever was selected; the header's arrow does the same; the card has the focus", async ({ page }) => {
  await openQuiz(page);
  for (const leave of [() => page.goBack(), () => page.getByRole("banner").getByRole("button", { name: "Back", exact: true }).click()]) {
    for (const place of ["round:r2", "question:q4", "round:r1", "question:q2"]) await root(page).locator(`[data-focus="${place}"]`).click();
    expect(await depth(page)).toBe(1);
    await leave();
    await expect(screen(page, "library")).toBeVisible();
    await expect(root(page).locator(".quiz-card-open").first()).toBeFocused();
    // Opened again, it stands where it was left; Forward too.
    await root(page).locator(".quiz-card-open").first().click();
    await expect(root(page).locator('[data-focus="question:q2"]')).toHaveAttribute("aria-current", "true");
  }
  await page.goBack();
  await page.goForward();
  await expect(desk(page)).toBeVisible();
  await expect(root(page).locator('[data-focus="question:q2"]')).toHaveAttribute("aria-current", "true");
  await page.reload();
  await expect(root(page).locator('[data-focus="question:q2"]')).toHaveAttribute("aria-current", "true");
});

test("Play and Preview come back to the question that was open, and the focus to their button", async ({ page }) => {
  await openQuiz(page);
  await root(page).locator('[data-focus="question:q2"]').click();
  const play = tool(page).locator("[data-play-quiz]");
  for (const leave of [() => page.goBack(), () => control(page, "exit").click()]) {
    await play.click();
    await expect(view(page, "title")).toBeVisible();
    await leave();
    await expect(root(page).locator('[data-focus="question:q2"]')).toHaveAttribute("aria-current", "true");
    await expect(play).toBeFocused();
  }
  const preview = tool(page).locator("[data-preview-quiz]");
  await preview.click();
  await expect(screen(page, "preview")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goBack();
  await expect(desk(page)).toBeVisible();
  await expect(root(page).locator('[data-focus="question:q2"]')).toHaveAttribute("aria-current", "true");
  expect(await focused(page)).not.toBe("BODY");
});

test("Back closes what is open first: a list, a window, an alert", async ({ page }) => {
  await openQuiz(page);
  await tool(page).locator("[data-quiz-more]").click();
  await expect(page.locator("[data-sheet]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-sheet]")).toHaveCount(0);
  await expect(tool(page).locator("[data-quiz-more]")).toBeFocused();
  const download = page.waitForEvent("download");
  await pressExport(page);
  expect((await download).suggestedFilename()).toMatch(/^Pub[ _]night\.html$/);
  await expect(page.locator("[data-quiz-window] [data-exported]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-quiz-window]")).toHaveCount(0);
  await expect(desk(page)).toBeVisible();
});

test("the window made narrower and wider: the same question, its typed text and the way back, both ways", { tag: "@key" }, async ({ page }) => {
  await page.setViewportSize(WIDE);
  await openQuiz(page);
  await root(page).locator('[data-focus="question:q2"]').click();
  await root(page).locator("[data-prompt]").fill("Who built the very first pyramid?");
  await page.setViewportSize(NARROW);
  await expect(desk(page)).toHaveCount(0);
  await expect(screen(page, "editor").locator("[data-prompt]")).toHaveValue("Who built the very first pyramid?");
  await expect(page.locator('[data-header-slot="quiz"] [data-play-quiz]')).toHaveCount(0); // the bar went with the workspace
  // The steps lie under it as if walked down by hand.
  await page.goBack();
  await expect(screen(page, "quiz")).toBeVisible(); // at this width the round stands beside the rounds
  await expect(root(page).locator('[data-focus="question:q2"]')).toBeFocused();
  await page.setViewportSize(WIDE);
  await expect(desk(page)).toBeVisible();
  await expect(root(page).locator('[data-focus="question:q2"]')).toHaveAttribute("aria-current", "true"); // what was open last
  await root(page).locator('[data-focus="question:q1"]').click();
  await page.goBack();
  await expect(screen(page, "library")).toBeVisible();
  // Opened narrow, by hand, then made wide: one Back is the library again.
  await page.setViewportSize(NARROW);
  await root(page).locator(".quiz-card-open").first().click();
  await root(page).locator('[data-focus="round:r1"]').click();
  await root(page).locator('[data-focus="question:q3"]').click();
  await expect(screen(page, "editor")).toBeVisible();
  await page.setViewportSize(WIDE);
  await expect(root(page).locator('[data-focus="question:q3"]')).toHaveAttribute("aria-current", "true");
  await page.goBack();
  await expect(screen(page, "library")).toBeVisible();
  await backToLibrary(page);
});

test("a window that is open while the tablet is turned stays with what was typed; the arrangement changes once it closes", async ({ page }) => {
  await page.setViewportSize(WIDE);
  await openQuiz(page);
  await openAi(page, "round");
  const field = root(page).locator("dialog[open] textarea, dialog[open] input[type=text]").first();
  await field.fill("Rivers of Europe");
  await page.setViewportSize(NARROW);
  await page.waitForTimeout(700); // longer than it takes to look whether the window is still open
  await expect(field).toHaveValue("Rivers of Europe");
  await page.keyboard.press("Escape");
  await expect(root(page).locator("dialog[open]")).toHaveCount(0);
  await expect(desk(page)).toHaveCount(0);
  await expect(root(page).locator("[data-screen]")).toBeVisible();
});

test("a round deleted after the window was made wider: the quiz stays open and Undo brings the round back", async ({ page }) => {
  await page.setViewportSize(NARROW);
  await openQuiz(page);
  await root(page).locator('[data-focus="round:r1"]').click();
  await root(page).locator('[data-focus="question:q1"]').click();
  await page.setViewportSize(WIDE);
  await expect(desk(page)).toBeVisible();
  const rounds = await roundCards(page).count();
  await root(page).locator('[data-focus="round:r1"]').click();
  await fromMenu(root(page).locator('[data-round-card="r1"] .quiz-desk-row--round'), "data-delete");
  await page.getByRole("alertdialog").getByRole("button", { name: /Delete/ }).click();
  await expect(roundCards(page)).toHaveCount(rounds - 1);
  await expect(desk(page)).toBeVisible();
  await undoToast(page).click();
  await expect(roundCards(page)).toHaveCount(rounds);
});

test("a question chosen from Export's list of unfinished ones closes Export over it", async ({ page }) => {
  await page.setViewportSize(WIDE);
  await openQuiz(page, unfinishedNight());
  await pressExport(page);
  await page.locator("[data-unfinished-item]").first().click();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect(screen(page, "editor")).toBeVisible();
});
