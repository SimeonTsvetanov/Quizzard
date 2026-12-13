import { expect, test, type Page } from "@playwright/test";
import { cutTexts, settled } from "./support/fit.ts";
import { sideways } from "./support/lines.ts";
import { axe, createNewQuiz, newQuizWindow, root, screen, stored } from "./support/quiz-ux.ts";

// The "New quiz" window (DECISIONS 2026-12-13, Moni: "не искам направо да ти отваря да правиш нов въпрос"): Quiz name
// (the free default name, selected) and Quiz language (the app's), Create or Enter → the quiz's page, stored at once;
// Back from that page is the library. A 320 px phone with its keyboard up still shows the name and Create.

const name = (page: Page) => newQuizWindow(page).locator("[data-new-quiz-name]");
const language = (page: Page) => newQuizWindow(page).locator("[data-new-quiz-language]");
const toolDepth = (page: Page): Promise<number> => page.evaluate(() => (history.state as { quizzardSub?: number } | null)?.quizzardSub ?? 0);

test("the window: the default name selected, the app's language, the AI form's list; axe", async ({ page }) => {
  await page.goto("./#/quiz");
  await root(page).locator("[data-new-quiz]").click();
  await expect(newQuizWindow(page).getByRole("heading", { name: "New quiz" })).toBeVisible();
  await expect(newQuizWindow(page).getByLabel("Quiz name")).toHaveValue("New quiz");
  await expect(name(page)).toBeFocused();
  // Selected whole: typing replaces it.
  expect(await name(page).evaluate((field: HTMLInputElement) => [field.selectionStart, field.selectionEnd])).toEqual([0, "New quiz".length]);
  await expect(newQuizWindow(page).getByLabel("Quiz language")).toHaveValue("en");
  expect(await language(page).locator("option").evaluateAll((options) => options.map((option) => [option.getAttribute("value"), option.textContent, option.getAttribute("lang")]))).toEqual([["bg", "Български", "bg"], ["en", "English", "en"], ["de", "Deutsch", "de"]]);
  await expect(name(page)).toHaveAttribute("maxlength", "80");
  await axe(page, "new quiz window");
});

test("Create makes the quiz in the language chosen, under the name typed; Enter in the name creates too", async ({ page }) => {
  await page.goto("./#/quiz");
  await root(page).locator("[data-new-quiz]").click();
  await expect(name(page)).toBeFocused(); // the window's code comes with the first press
  await page.keyboard.type("  Friday quiz  ");
  await language(page).selectOption("de");
  await newQuizWindow(page).getByRole("button", { name: "Create" }).click();
  await expect(screen(page, "quiz")).toBeVisible();
  await expect(root(page).locator("[data-quiz-name]")).toHaveValue("Friday quiz");
  await expect.poll(async () => (await stored(page)).map((one) => [one.quiz.name, one.quiz.language, one.quiz.rounds.map((round) => [round.kind, round.name, round.questions.length])]))
    .toEqual([["Friday quiz", "de", [["standard", "Round 1", 0]]]]);
  // The round is named in the app's words; the quiz's language is what the stage speaks.
  await root(page).locator(".quiz-quiz-head [data-up]").click();
  await expect(screen(page, "library")).toBeVisible();
  // Enter, with the name emptied: the default name.
  await root(page).locator("[data-new-quiz]").click();
  await name(page).fill("");
  await name(page).press("Enter");
  await expect(screen(page, "quiz")).toBeVisible();
  await expect(root(page).locator("[data-quiz-name]")).toHaveValue("New quiz");
  await expect.poll(async () => (await stored(page)).map((one) => [one.quiz.name, one.quiz.language]).sort()).toEqual([["Friday quiz", "de"], ["New quiz", "en"]]);
});

test("Bulgarian: the window offers Bulgarian for the quiz, and the quiz is stored in it", async ({ page }) => {
  await page.goto("./?lang=bg#/quiz");
  await root(page).getByRole("button", { name: "Нов куиз" }).click();
  await expect(newQuizWindow(page).getByLabel("Език на куиза")).toHaveValue("bg");
  await newQuizWindow(page).getByRole("button", { name: "Създай" }).click();
  await expect(root(page).locator(".quiz-round-open")).toContainText("Рунд 1");
  await expect.poll(async () => (await stored(page)).map((one) => [one.quiz.name, one.quiz.language])).toEqual([["Нов куиз", "bg"]]);
});

test("Back from the new quiz's page is the library; Back once more leaves the tool", async ({ page }) => {
  await page.goto("./#/quiz");
  await createNewQuiz(page, "Pub night");
  expect(await toolDepth(page)).toBe(1);
  await page.goBack();
  await expect(screen(page, "library")).toBeVisible();
  await expect(root(page).locator(".quiz-card")).toContainText("Pub night");
  await expect(root(page).locator(".quiz-card-open").first()).toBeFocused();
  await page.goBack();
  await expect(page.locator("[data-view=home]")).toBeVisible();
});

test("closed and opened again at once, the new window stays open (the step back over the old one's entry lands first)", async ({ page }) => {
  await page.goto("./#/quiz");
  const newQuiz = root(page).locator("[data-new-quiz]");
  await newQuiz.click();
  await expect(name(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await newQuiz.click(); // no wait between
  await expect(name(page)).toBeFocused();
  await page.waitForTimeout(300); // longer than any step back takes to land
  await expect(newQuizWindow(page)).toBeVisible();
  expect(await toolDepth(page)).toBe(1);
  await page.goBack();
  await expect(newQuizWindow(page)).toHaveCount(0);
  await expect.poll(() => toolDepth(page)).toBe(0);
});

test.describe("on a 320 px phone", () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true });

  test("nothing cut, no sideways scroll; with the keyboard up the name and Create are on screen", async ({ page }) => {
    await page.goto("./#/quiz");
    await root(page).locator("[data-new-quiz]").click();
    await expect(name(page)).toBeFocused();
    await settled(page);
    expect(await cutTexts(page)).toEqual([]);
    expect(await sideways(page)).toBe(0);
    // The keyboard: the page shrinks with it (interactive-widget=resizes-content), as on Android; 568 − 280 px of keys.
    await page.setViewportSize({ width: 320, height: 288 });
    await settled(page);
    for (const target of [name(page), newQuizWindow(page).getByRole("button", { name: "Create" }), newQuizWindow(page).getByRole("button", { name: "Cancel" })]) {
      const box = await target.boundingBox();
      expect(box).not.toBeNull();
      expect((box?.y ?? -1) >= 0 && (box?.y ?? 0) + (box?.height ?? 0) <= 288).toBe(true);
    }
    expect(await sideways(page)).toBe(0);
    await newQuizWindow(page).getByRole("button", { name: "Create" }).click();
    await expect(screen(page, "quiz")).toBeVisible();
  });
});
