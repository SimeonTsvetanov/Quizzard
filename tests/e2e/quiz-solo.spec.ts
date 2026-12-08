import { expect, test, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { putInLibrary } from "./support/quiz-db.ts";
import { root, stage } from "./support/quiz-ux.ts";

// Playing alone (docs/quiz-creator/SOLO-PLAN.md SO-03, SOLO-SPEC S2): a quiz whose settings name one team starts as
// a solo game, and the person answers on the slide — options are buttons, a typed answer a field — kept at once,
// through a reload, and locked when the time is up. "Play alone" on the teams screen comes with SO-04; until then a
// game is solo from the quiz's `settings.teams`. The reducer and the controls are unit tested
// (miniapps/quiz/packages/player/test/solo-*.test.ts).

const PLANETS = [{ id: "a", text: "Mars" }, { id: "b", text: "Europa" }, { id: "c", text: "Venus" }];
const question = (id: string, prompt: string, answer: object, extra: object = {}): object => ({ id, kind: "text", prompt, answer, ...extra });
const round = (id: string, kind: string, questions: readonly object[], extra: object = {}): object => ({ id, kind, name: id, defaults: { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "open" }, questions, ...extra });

/** A quiz file for one team with these rounds. */
const quizFile = (id: string, rounds: readonly object[]): object => ({
  format: "quizzard-quiz",
  version: 1,
  media: [],
  quiz: { id, name: "Alone", createdAt: "2026-12-08T10:00:00.000Z", updatedAt: "2026-12-08T10:00:00.000Z", language: "en", settings: { teams: 1 }, rounds },
});

/** Every answer type of the slide, then a question that runs out of time; moved on by hand: a timer starts with T and waits when it is up. */
const QUIZ = quizFile("solo-quiz", [round("r1", "standard", [
  question("q1", "Which planet is red?", { type: "choice", options: PLANETS, correct: ["a"] }),
  question("q2", "Which of these are planets?", { type: "choice", options: PLANETS, correct: ["a", "c"] }),
  question("q3", "Mars has two moons.", { type: "trueFalse", correct: true }),
  question("q4", "Which river flows through Paris?", { type: "open", text: "The Seine" }),
  question("q5", "How many moons has Jupiter?", { type: "number", value: 95 }),
  question("q6", "Quick: the largest planet?", { type: "choice", options: [{ id: "a", text: "Jupiter" }, { id: "b", text: "Mars" }], correct: ["a"] }, { seconds: 5 }),
], { manualAdvance: true })]);

/** A Safe alone: its question slides take one digit. */
const SAFE = quizFile("solo-safe", [round("r2", "safe", [1, 2, 3, 4, 5].map((digit) => question(`d${String(digit)}`, `Digit ${String(digit)}?`, { type: "digit", digit })), { data: { bonus: 3 } })]);

const prompt = (page: Page): Locator => stage(page).locator(".quiz-slide-prompt");
const option = (page: Page, name: string): Locator => stage(page).getByRole("button", { name, exact: true });
const answerField = (page: Page): Locator => stage(page).getByRole("textbox", { name: "Your answer" });
const dial = (page: Page): Locator => stage(page).locator("[data-dial]");

/** Says that the slide draws its texts at their own size: the controls never made it look cut (render/fit.ts would draw it smaller). */
async function expectFullSize(page: Page): Promise<void> {
  await expect(stage(page).locator('.quiz-slide-canvas > [style*="zoom"]')).toHaveCount(0);
}

/** The names of the options pressed on the slide. */
async function picked(page: Page): Promise<string[]> {
  return stage(page).locator('button.qp-solo-option[aria-pressed="true"]').evaluateAll((buttons) => buttons.map((button) => button.textContent));
}

/** Puts a quiz into the library, plays it and walks from the title over the teams and the rules to its first question. */
async function playAlone(page: Page, file: object, firstPrompt: string): Promise<void> {
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [file]);
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await root(page).locator("[data-play-quiz]").click();
  await expect(stage(page).locator('[data-view="title"]')).toBeVisible();
  await page.keyboard.press("Space");
  await expect(stage(page).locator("[data-team-name]")).toHaveCount(1);
  for (let press = 0; press < 2; press += 1) await page.keyboard.press("Space");
  await expect(prompt(page)).toHaveText(firstPrompt);
}

/** Moves on with Space to the question with this text. */
async function nextTo(page: Page, text: string): Promise<void> {
  await page.keyboard.press("Space");
  await expect(prompt(page)).toHaveText(text);
}

test("every answer type is given on the slide, changed, kept through a reload; Space and Enter on an option and typing never move on", async ({ page }) => {
  await playAlone(page, QUIZ, "Which planet is red?");
  await page.keyboard.press("KeyT");
  await expect(dial(page)).toHaveAttribute("data-status", "running");
  // One right option: a tap picks, another changes it, the picked one again clears it.
  await option(page, "B Europa").click();
  expect(await picked(page)).toEqual(["B Europa"]);
  await option(page, "A Mars").click();
  expect(await picked(page)).toEqual(["A Mars"]);
  await option(page, "A Mars").click();
  expect(await picked(page)).toEqual([]);
  // From the keyboard: Space and Enter press the focused option, never "next".
  await option(page, "C Venus").focus();
  await page.keyboard.press("Space");
  expect(await picked(page)).toEqual(["C Venus"]);
  await page.keyboard.press("Enter");
  expect(await picked(page)).toEqual([]);
  await expect(prompt(page)).toHaveText("Which planet is red?");
  // A tap lets the focus go: Space is "next" again. Answering stopped nothing.
  await option(page, "A Mars").click();
  await expect(option(page, "A Mars")).not.toBeFocused();
  await expect(dial(page)).toHaveAttribute("data-status", "running");

  // Several right options: each tap switches one.
  await nextTo(page, "Which of these are planets?");
  for (const name of ["A Mars", "C Venus", "A Mars"]) await option(page, name).click();
  expect(await picked(page)).toEqual(["C Venus"]);
  await option(page, "A Mars").click();
  expect(await picked(page)).toEqual(["A Mars", "C Venus"]);

  await nextTo(page, "Mars has two moons.");
  for (const name of ["False", "True"]) await option(page, name).click();
  expect(await picked(page)).toEqual(["True"]);

  // A typed answer: the same field all along (never drawn again), the focus and the caret kept; T and S are letters here.
  await nextTo(page, "Which river flows through Paris?");
  await expect(stage(page).locator(".quiz-slide-line")).toHaveCount(0);
  await answerField(page).evaluate((field) => { field.setAttribute("data-e2e", "first"); });
  await page.keyboard.press("KeyT");
  await expect(dial(page)).toHaveAttribute("data-status", "running");
  await answerField(page).click();
  await answerField(page).pressSequentially("The Seine");
  await expect(stage(page).locator('input[data-e2e="first"]')).toBeFocused();
  await expect(answerField(page)).toHaveValue("The Seine");
  expect(await answerField(page).evaluate((field: HTMLInputElement) => field.selectionStart)).toBe(9);
  await expect(dial(page)).toHaveAttribute("data-status", "running");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(answerField(page)).not.toBeFocused();

  await nextTo(page, "How many moons has Jupiter?");
  await expect(answerField(page)).toHaveAttribute("inputmode", "decimal");
  await answerField(page).fill("95");
  await page.keyboard.press("Enter");

  // A reload, then back through the questions: every answer is there.
  await page.reload();
  await expect(prompt(page)).toHaveText("How many moons has Jupiter?");
  await expect(answerField(page)).toHaveValue("95");
  await page.keyboard.press("ArrowLeft");
  await expect(answerField(page)).toHaveValue("The Seine");
  await page.keyboard.press("ArrowLeft");
  await expect(prompt(page)).toHaveText("Mars has two moons.");
  expect(await picked(page)).toEqual(["True"]);
  await page.keyboard.press("ArrowLeft");
  await expect(prompt(page)).toHaveText("Which of these are planets?");
  expect(await picked(page)).toEqual(["A Mars", "C Venus"]);
  await page.keyboard.press("ArrowLeft");
  await expect(prompt(page)).toHaveText("Which planet is red?");
  expect(await picked(page)).toEqual(["A Mars"]);
});

test("when the time is up the options lock and still show the pick", async ({ page }) => {
  test.slow(); // the question's real 5 s
  await playAlone(page, QUIZ, "Which planet is red?");
  for (const text of ["Which of these are planets?", "Mars has two moons.", "Which river flows through Paris?", "How many moons has Jupiter?", "Quick: the largest planet?"]) await nextTo(page, text);
  await page.keyboard.press("KeyT");
  await option(page, "A Jupiter").click();
  await expect(stage(page).locator(".qp-cue")).toContainText("Time is up", { timeout: 9000 });
  await expect(stage(page).locator("button.qp-solo-option")).toHaveCount(2);
  for (const button of await stage(page).locator("button.qp-solo-option").all()) await expect(button).toBeDisabled();
  expect(await picked(page)).toEqual(["A Jupiter"]);
  await expect(prompt(page)).toHaveText("Quick: the largest planet?");
});

test("the Safe's question slide takes one digit: the last one typed, a letter refused, kept through a reload", async ({ page }) => {
  await playAlone(page, SAFE, "Digit 1?");
  const field = answerField(page);
  await expect(field).toHaveAttribute("inputmode", "numeric");
  await field.click();
  await field.pressSequentially("7");
  await expect(field).toHaveValue("7");
  await field.pressSequentially("x");
  await expect(field).toHaveValue("7");
  await field.pressSequentially("3");
  await expect(field).toHaveValue("3");
  await expectFullSize(page);
  await page.keyboard.press("Enter");
  await page.reload();
  await expect(answerField(page)).toHaveValue("3");
});

test.describe("on a phone", () => {
  test.skip(({ isMobile }) => !isMobile, "the sizes a finger needs");

  for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    test(`at ${String(viewport.width)} × ${String(viewport.height)} every option is at least 44 × 44 px and the field's text at least 16 px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await playAlone(page, QUIZ, "Which planet is red?");
      const smallest = async (): Promise<number> => Math.min(...await stage(page).locator("button.qp-solo-option").evaluateAll((buttons) => buttons.map((button) => Math.min(button.getBoundingClientRect().width, button.getBoundingClientRect().height))));
      expect(await smallest()).toBeGreaterThanOrEqual(44);
      await expectFullSize(page);
      await nextTo(page, "Which of these are planets?");
      await nextTo(page, "Mars has two moons.");
      expect(await smallest()).toBeGreaterThanOrEqual(44);
      await nextTo(page, "Which river flows through Paris?");
      // The size on the screen: the computed size times the stage's scale (its height on screen against its own).
      const shown = await answerField(page).evaluate((field) => {
        const style = getComputedStyle(field);
        const scale = field.getBoundingClientRect().height / Number.parseFloat(style.height);
        return { font: Number.parseFloat(style.fontSize) * scale, height: field.getBoundingClientRect().height };
      });
      expect(shown.font).toBeGreaterThanOrEqual(16);
      expect(shown.height).toBeGreaterThanOrEqual(44);
      await expectFullSize(page);
    });
  }
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`a question slide with a picked option has no serious accessibility problem (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await playAlone(page, QUIZ, "Which planet is red?");
    await option(page, "B Europa").click();
    await page.evaluate(() => Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished.catch(() => undefined))));
    const result = await new AxeBuilder({ page }).include('[data-miniapp="quiz"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(result.violations.filter((violation) => violation.impact === "serious" || violation.impact === "critical").map((violation) => `${violation.id} ${violation.nodes.map((node) => node.target.join(" ")).join(" | ")}`)).toEqual([]);
  });
}
