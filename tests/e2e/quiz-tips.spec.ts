import { expect, test, type Page } from "@playwright/test";
import { axe, chooseCards, focused, openQuiz, root, screen, stage } from "./support/quiz-ux.ts";
import { seenTips, showTips, tip } from "./support/tips.ts";

// The wizard's tips (DESIGN-2026-12-05 §5 #7, #9; quiz creator screens/tips.ts): three bubbles at first-run moments
// (an empty "Your quizzes", a new quiz's first question, the stage) and three tips in context (playing on a TV,
// Export, the first Undo after a delete), each once per device, closed with ✕ or Escape, all shown again by Help's
// "Show the tips again". The e2e build hides them; this spec turns them on (support/tips.ts).

test.beforeEach(async ({ context }) => {
  await chooseCards(context);
  await showTips(context);
});

/** The bubble stands inside the window, its close button a 44 px target (measured once its entrance is over). */
async function fitsTheWindow(page: Page, id: string): Promise<void> {
  await tip(page, id).evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
  const box = await tip(page, id).boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  expect(box).not.toBeNull();
  expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= width).toBe(true);
  const close = await tip(page, id).locator("[data-tip-close]").boundingBox();
  expect(Math.min(close?.width ?? 0, close?.height ?? 0)).toBeGreaterThanOrEqual(44);
}

/** How many lines the bubble's words take. */
const lineCount = (page: Page, id: string): Promise<number> =>
  tip(page, id).locator(".quiz-tip-text").evaluate((text) => {
    const style = getComputedStyle(text);
    return Math.round((text.getBoundingClientRect().height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) / parseFloat(style.lineHeight));
  });

test("an empty library's wizard speaks once; Escape closes it without taking the focus; axe light and dark", async ({ page }) => {
  await page.goto("./#/quiz");
  const bubble = tip(page, "library");
  await expect(bubble).toHaveText("Hi, I'm Quizmage! Play a sample quiz — no typing.");
  await expect(bubble).toHaveAttribute("role", "status");
  await expect(bubble.getByRole("button", { name: "Close the tip" })).toBeVisible();
  expect(await focused(page)).not.toContain("data-tip"); // it never takes the focus
  await fitsTheWindow(page, "library");
  await axe(page, "library bubble, light");
  await page.emulateMedia({ colorScheme: "dark" });
  await axe(page, "library bubble, dark");
  await page.emulateMedia({ colorScheme: "light" });
  expect(await seenTips(page)).toEqual(["library"]);
  await page.keyboard.press("Escape");
  await expect(bubble).toHaveCount(0);
  await page.reload();
  await expect(root(page).locator(".quiz-empty")).toBeVisible();
  await expect(tip(page, "library")).toHaveCount(0);
});

test("a new quiz's first question has the wizard's bubble once; its ✕ gives the focus to the question", async ({ page }) => {
  await page.goto("./#/quiz");
  await root(page).locator("[data-new-quiz]").first().click();
  const bubble = tip(page, "editor");
  await expect(bubble).toHaveText("Type a question and its answer — enough to play!");
  await expect(root(page).getByLabel("Question", { exact: true })).toBeFocused(); // the bubble never takes it
  await fitsTheWindow(page, "editor");
  await axe(page, "editor bubble");
  await bubble.getByRole("button", { name: "Close the tip" }).click();
  await expect(bubble).toHaveCount(0);
  await expect(root(page).getByLabel("Question", { exact: true })).toBeFocused();
  await page.goto("./#/quiz");
  await root(page).locator("[data-new-quiz]").first().click();
  await expect(root(page).getByLabel("Question", { exact: true })).toBeFocused();
  await expect(tip(page, "editor")).toHaveCount(0);
});

test("the stage bubble shows at the first game and goes with the first move", async ({ page }) => {
  for (const round of [1, 2]) {
    await page.goto("./#/quiz");
    await root(page).locator("[data-samples]").first().click();
    await root(page).locator("[data-sample]").first().click();
    await root(page).locator("[data-sample-play]").click();
    await expect(stage(page).locator('.qp-view[data-view="title"]')).toBeVisible();
    if (round === 2) {
      await expect(tip(page, "stage")).toHaveCount(0);
      break;
    }
    await expect(tip(page, "stage")).toHaveText("“Next” goes on, ‹ goes back. “Menu” has every screen.");
    await fitsTheWindow(page, "stage");
    await axe(page, "stage bubble");
    await page.locator('.qp-bar [data-control="next"]').click();
    await expect(stage(page).locator('.qp-view[data-view="title"]')).toHaveCount(0);
    await expect(tip(page, "stage")).toHaveCount(0);
  }
});

test("TV, Export and Undo tips show once each in context; Help's “Show the tips again” brings them back", async ({ page }) => {
  await openQuiz(page);
  await expect(tip(page, "tv")).toHaveText("On a TV? After “Play”: Menu → “Open audience window”.");
  await expect(tip(page, "export")).toHaveCount(0); // one tip at a time
  await fitsTheWindow(page, "tv");
  await tip(page, "tv").getByRole("button", { name: "Close the tip" }).click();
  await expect(root(page).locator("[data-play-quiz]")).toBeFocused();
  // The next visit of the quiz: the Export tip, and the TV tip no more.
  await root(page).locator("[data-up]").first().click();
  await root(page).locator(".quiz-card-open").first().click();
  await expect(tip(page, "export")).toHaveText("“Export” makes one file of the quiz to keep or send.");
  await expect(tip(page, "tv")).toHaveCount(0);
  // The first delete with Undo says what Undo is for; the next one does not.
  await root(page).locator('[data-focus="round:r1"]').click();
  await root(page).getByRole("button", { name: "Delete question 1" }).first().click();
  await expect(page.locator("[data-toasts]")).toContainText("Question 1 deleted. Deleted by mistake? Press “Undo”.");
  await root(page).getByRole("button", { name: "Delete question 1" }).first().click();
  await expect(page.locator("[data-toasts]")).toContainText("Question 1 deleted");
  await expect(page.locator("[data-toasts]")).not.toContainText("by mistake");
  expect(await seenTips(page)).toEqual(["library", "tv", "export", "undo"]);
  // Help → Quizzes → "Show the tips again": all of them once more.
  await page.goto("./#help");
  const help = page.locator('dialog[data-dialog="help"][open]');
  await help.locator('[data-help-tool="quiz"] summary').scrollIntoViewIfNeeded();
  await expect(help.locator('[data-help-tool="quiz"]')).toContainText("Tips from the wizard");
  await help.locator('[data-tips-again="quiz"]').click();
  await expect(page.getByText("The tips will show again, each at its place ✓")).toBeVisible();
  expect(await seenTips(page)).toBeNull();
  await page.keyboard.press("Escape");
  await expect(help).toHaveCount(0);
  await page.goto("./#/quiz");
  await expect(screen(page, "library")).toBeVisible();
  await root(page).locator(".quiz-card-open").first().click();
  await expect(tip(page, "tv")).toBeVisible();
});

test("Bulgarian: the bubbles speak it, in two lines at most on a 360 px phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("./?lang=bg#/quiz");
  await expect(tip(page, "library")).toHaveText("Здравейте, аз съм Quizmage! Изиграйте примерен куиз.");
  await expect(tip(page, "library").getByRole("button", { name: "Затвори съвета" })).toBeVisible();
  expect(await lineCount(page, "library")).toBeLessThanOrEqual(2);
  await root(page).locator("[data-new-quiz]").first().click();
  await expect(tip(page, "editor")).toHaveText("Напишете въпрос и отговор — стига за игра.");
  expect(await lineCount(page, "editor")).toBeLessThanOrEqual(2);
});

test.describe("without the switch", () => {
  test("the e2e build shows no tip and stores nothing, so other specs never meet one", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("./#/quiz");
    await expect(root(page).locator(".quiz-empty")).toBeVisible();
    await expect(root(page).locator("[data-tip]")).toHaveCount(0);
    expect(await seenTips(page)).toBeNull();
    await context.close();
  });
});
