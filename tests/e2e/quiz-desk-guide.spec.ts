import { expect, test, type Locator, type Page } from "@playwright/test";
import { axe, createNewQuiz, newQuizWindow, root } from "./support/quiz-ux.ts";
import { desk, isDesk, tool } from "./support/quiz-desk.ts";
import { seenTips, showTips, tip } from "./support/tips.ts";

// The guided start of a first quiz in the workspace of a computer (docs/quiz-creator/WORKSPACE.md §7): the wizard's heading
// over the first question, whose whole form is on show; nothing to hand over, for Play is beside it. The same start in the
// phone's steps: quiz-new.spec.ts.

test.beforeEach(async ({ context, page }) => {
  test.skip(!isDesk(page), "a window with room for the workspace");
  await showTips(context);
  await page.goto("./#/quiz");
});

const heading = (page: Page): Locator => desk(page).locator("[data-guide-heading]");

/** "New quiz" → Create → Standard: the workspace with the round's first question, its field focused. */
async function start(page: Page): Promise<void> {
  await root(page).locator("[data-new-quiz]").first().click();
  await newQuizWindow(page).locator("[data-new-quiz-create]").click();
  await newQuizWindow(page).locator("[data-pick-standard]").click();
  await expect(desk(page).locator("[data-prompt]")).toBeFocused();
}

test("the wizard asks for a question and its answer; the quiz is said to be ready once; the next question has no heading", async ({ page }) => {
  await start(page);
  await expect(heading(page)).toHaveText("Type a question and its answer — enough to play!");
  await expect(desk(page).locator("[data-tip]")).toHaveCount(0); // one thing at a time
  await axe(page, "guided question in the workspace");
  await page.keyboard.type("Which river flows through Paris?");
  await desk(page).locator("[data-open-answer]").fill("The Seine");
  await expect(tool(page).locator("[data-ready-note]")).toHaveCount(0); // not over the typing
  await page.keyboard.press("Control+Enter");
  await expect(tool(page).locator("[data-ready-note]")).toHaveText("Your quiz is ready to play.");
  await expect(tool(page).locator("[data-play-quiz]")).toBeVisible();
  await expect(desk(page).locator("[data-prompt]")).toHaveValue("");
  await expect(heading(page)).toHaveCount(0);
  await expect(desk(page).locator('[data-focus^="question:"]')).toHaveCount(2);
  expect(await seenTips(page)).toEqual(expect.arrayContaining(["start"]));
});

test("opened again, the quiz shows its other tips; the next quiz starts without the wizard", async ({ page }) => {
  await start(page);
  await page.keyboard.type("Which river flows through Paris?");
  await desk(page).locator("[data-open-answer]").fill("The Seine");
  await page.goBack();
  await root(page).locator(".quiz-card-open").first().click();
  await expect(tip(page, "tv")).toBeVisible();
  await expect(heading(page)).toHaveCount(0);
  await page.goBack();
  await createNewQuiz(page);
  await expect(heading(page)).toHaveCount(0);
});
