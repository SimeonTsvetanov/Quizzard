import { expect, test, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { putInLibrary } from "./support/quiz-db.ts";
import { axe, control, root, stage, view } from "./support/quiz-ux.ts";
import { tool } from "./support/quiz-desk.ts";

// Playing alone (docs/quiz-creator/SOLO-PLAN.md SO-03, SO-04; SOLO-SPEC S1–S8): a quiz whose settings name one team
// starts as a solo game, and "Play alone" on the teams screen makes one of any other; the person answers on the slide
// — options are buttons, a typed answer a field — kept at once, through a reload, and locked when the time is up. The
// round's score screen lists the answers with their marks: typed ones are marked by the person, and "next" waits for
// every mark. The reducer and the controls are unit tested (miniapps/quiz/packages/player/test/solo-*.test.ts).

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

/** Puts a quiz into the library and plays it: the title is on the stage. */
async function openPlayer(page: Page, file: object): Promise<void> {
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [file]);
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await tool(page).locator("[data-play-quiz]").click();
  await expect(stage(page).locator('[data-view="title"]')).toBeVisible();
}

/** Puts a quiz into the library, plays it and walks from the title over the teams and the rules to its first question. */
async function playAlone(page: Page, file: object, firstPrompt: string): Promise<void> {
  await openPlayer(page, file);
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

// || SO-04: "Play alone", the score screen of a round scored from its marks, the answer slides, the Scores dialog.

/** A round with every answer type the score screen marks; {@link FOUR_TEAMS} is it for the default four teams. */
const ROUND = quizFile("solo-round", [round("r1", "standard", [
  question("c1", "Which planet is red?", { type: "choice", options: PLANETS, correct: ["a"] }),
  question("c2", "Which of these are planets?", { type: "choice", options: PLANETS, correct: ["a", "c"] }),
  question("tf", "Mars has rings.", { type: "trueFalse", correct: false }),
  question("o1", "Which river flows through Paris?", { type: "open", text: "The Seine" }),
  question("o2", "Which river flows through Vienna?", { type: "open", text: "Danube" }),
  question("n1", "How many moons has Jupiter?", { type: "number", value: 95 }),
], { manualAdvance: true })]);
const FOUR_TEAMS = { ...ROUND, quiz: { ...(ROUND as { quiz: object }).quiz, settings: { teams: 4 } } };

const NOTE = "Playing alone: tap or type your answer on the screen. Tapped answers are scored for you. Typed answers you mark right or wrong yourself after the round.";
const soloRow = (page: Page, id: string): Locator => stage(page).locator(`[data-solo-row="${id}"]`);
const markButton = (page: Page, id: string, mark: "right" | "wrong"): Locator => soloRow(page, id).locator(`[data-solo-mark="${mark}"]`);
const roundSum = (page: Page): Locator => stage(page).locator("[data-solo-sum]");
/** How the text of each picked option is drawn: struck through only on an answer slide, for a wrong pick. */
const struck = (page: Page): Promise<string[]> => stage(page).locator("[data-picked] .quiz-slide-option-text").evaluateAll((texts) => texts.map((text) => getComputedStyle(text).textDecorationLine));
const gate = (page: Page): Locator => stage(page).locator(".qp-solo-gate .qp-bubble");

/** From the title to the teams screen, "Play alone" there: one team and the bubble. */
async function aloneFromTeams(page: Page): Promise<void> {
  await openPlayer(page, FOUR_TEAMS);
  await page.keyboard.press("Space");
  const teams = view(page, "teams-view");
  await expect(teams.locator("[data-team-name]")).toHaveCount(4);
  await expect(teams.locator(".qp-hint")).toHaveText("1 to 13 teams. Type each team's name. Select a hero to change it.");
  await teams.getByRole("button", { name: "Play alone" }).click();
  await expect(teams.locator("[data-team-name]")).toHaveCount(1);
  await expect(teams.getByRole("note")).toHaveText(NOTE);
  await expect(teams.locator("[data-team-remove], [data-play-alone]")).toHaveCount(0);
}

/** Moves on with Space until the round's score screen is on show. */
async function toScore(page: Page): Promise<void> {
  for (let press = 0; press < 12 && !(await view(page, "score").isVisible()); press += 1) await page.keyboard.press("Space");
  await expect(view(page, "score")).toBeVisible();
}

/** Plays the round: c1 and c2 right, tf wrong, o1 typed as proposed right, o2 typed otherwise (to mark), n1 the number. */
async function playRound(page: Page): Promise<void> {
  await page.keyboard.press("Space");
  await nextTo(page, "Which planet is red?");
  await option(page, "A Mars").click();
  expect(await struck(page)).toEqual(["none"]);
  await nextTo(page, "Which of these are planets?");
  for (const name of ["A Mars", "C Venus"]) await option(page, name).click();
  await nextTo(page, "Mars has rings.");
  await option(page, "True").click();
  await nextTo(page, "Which river flows through Paris?");
  await answerField(page).fill("  the seine ");
  await page.keyboard.press("Enter");
  await nextTo(page, "Which river flows through Vienna?");
  await answerField(page).fill("Donau");
  await page.keyboard.press("Enter");
  await nextTo(page, "How many moons has Jupiter?");
  await answerField(page).fill("95");
  await page.keyboard.press("Enter");
}

test("Play alone from four teams; a round's answers on its answer slides and its score screen; Next waits for every mark; the board, a reload and the Scores dialog follow the marks", async ({ page, isMobile }) => {
  await aloneFromTeams(page);
  await playRound(page);
  // The answer slides: the pick beside the check, a wrong pick crossed, the typed answer under the right one.
  await page.keyboard.press("Space");
  await expect(view(page, "answers")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(stage(page).locator("[data-picked]")).toHaveText(["AMars (your pick)"]);
  await expect(stage(page).locator("[data-picked][data-correct]")).toHaveCount(1);
  await page.keyboard.press("Space");
  await page.keyboard.press("Space");
  await expect(prompt(page)).toHaveText("Mars has rings.");
  await expect(stage(page).locator("[data-picked]")).toHaveText("True (your pick)");
  await expect(stage(page).locator("[data-picked]:not([data-correct]) svg")).toHaveCount(1);
  expect(await struck(page)).toEqual(["line-through"]);
  await expect(stage(page).locator("[data-correct]")).toHaveText("False");
  await page.keyboard.press("Space");
  await page.keyboard.press("Space");
  await expect(prompt(page)).toHaveText("Which river flows through Vienna?");
  await expect(stage(page).locator(".qp-solo-given")).toHaveText("Your answer: Donau");
  await expect(stage(page).locator(".quiz-slide-answer").locator("button, input")).toHaveCount(0);

  await toScore(page);
  await expect(stage(page).locator("[data-solo-row]")).toHaveCount(6);
  await expect(stage(page).locator(".qp-score-table")).toHaveCount(0);
  for (const id of ["c1", "c2", "tf"]) await expect(soloRow(page, id).locator("button")).toHaveCount(0);
  await expect(soloRow(page, "c1")).toHaveAttribute("data-mark", "right");
  await expect(soloRow(page, "tf")).toHaveAttribute("data-mark", "wrong");
  await expect(markButton(page, "o1", "right")).toHaveAttribute("aria-pressed", "true");
  await expect(markButton(page, "n1", "right")).toHaveAttribute("aria-pressed", "true");
  await expect(soloRow(page, "o2")).toHaveAttribute("data-mark", "none");
  await expect(soloRow(page, "o2")).toContainText("Mark it");
  await expect(roundSum(page)).toHaveText("This round: 4 points");
  if (isMobile) {
    const sizes = await stage(page).locator("button[data-solo-mark]").evaluateAll((buttons) => buttons.map((button) => Math.min(button.getBoundingClientRect().width, button.getBoundingClientRect().height)));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44);
  }

  // Next is refused, said why, and the first answer to mark has the focus; the bar's button is not disabled.
  await page.keyboard.press("Space");
  await expect(view(page, "score")).toBeVisible();
  await expect(gate(page)).toHaveText("Mark each typed answer as right or wrong first.");
  await expect(markButton(page, "o2", "right")).toBeFocused();
  await expect(control(page, "next")).toBeEnabled();
  await control(page, "next").click();
  await expect(view(page, "score")).toBeVisible();
  await expect(markButton(page, "o2", "right")).toBeFocused();

  await markButton(page, "o2", "wrong").click();
  await expect(roundSum(page)).toHaveText("This round: 4 points");
  await expect(gate(page)).toHaveCount(0);
  await markButton(page, "o2", "right").click();
  await expect(roundSum(page)).toHaveText("This round: 5 points");
  await expect(markButton(page, "o2", "wrong")).toHaveAttribute("aria-pressed", "false");

  // A reload keeps the marks; the Scores dialog shows the round's points read only.
  await page.reload();
  await expect(markButton(page, "o2", "right")).toHaveAttribute("aria-pressed", "true");
  await expect(roundSum(page)).toHaveText("This round: 5 points");
  await page.keyboard.press("KeyS");
  const cell = page.locator('[data-dialog="scores"] [data-cell="t1:r1"]');
  await expect(cell).toHaveText("5 (From your answers)");
  await expect(cell).toHaveAttribute("title", "From your answers");
  expect(await cell.evaluate((element) => element.tagName)).toBe("SPAN");
  await page.keyboard.press("Escape");

  await page.keyboard.press("Space");
  await expect(view(page, "board").locator("[data-board-total]")).toHaveText("5");
});

/** Moves on with Space, up to 20 presses, until the round's score screen is on show. */
async function spaceToScore(page: Page): Promise<void> {
  for (let press = 0; press < 20 && !(await view(page, "score").isVisible()); press += 1) await page.keyboard.press("Space");
  await expect(view(page, "score")).toBeVisible();
}

test("an answer is final once its screen is left: Back shows it locked; the round's points stay hidden until its score screen", async ({ page }) => {
  await playAlone(page, ROUND, "Which planet is red?");
  await option(page, "A Mars").click();
  await nextTo(page, "Which of these are planets?");
  // The Scores dialog in the middle of the round: no number that would tell whether the tap was right.
  await page.keyboard.press("KeyS");
  const cell = page.locator('[data-dialog="scores"] [data-cell="t1:r1"]');
  await expect(cell).toHaveText("– (From your answers)");
  await expect(page.locator('[data-dialog="scores"] [data-table-total="t1"]')).toHaveText("0");
  await page.keyboard.press("Escape");
  // Back to the question left: the pick is shown, locked, and a tap changes nothing.
  await page.keyboard.press("ArrowLeft");
  await expect(prompt(page)).toHaveText("Which planet is red?");
  for (const button of await stage(page).locator("button.qp-solo-option").all()) await expect(button).toHaveAttribute("aria-disabled", "true");
  // Forced: Playwright waits for an aria-disabled button to be enabled; a person's tap does reach it.
  await option(page, "B Europa").click({ force: true });
  expect(await picked(page)).toEqual(["A Mars"]);
  await spaceToScore(page);
  await expect(roundSum(page)).toHaveText("This round: 1 point");
  await page.keyboard.press("KeyS");
  await expect(cell).toHaveText("1 (From your answers)");
});

test("a round with nothing answered lists every question as \"No answer\" for 0 points, and \"next\" goes on", async ({ page }) => {
  await playAlone(page, ROUND, "Which planet is red?");
  await spaceToScore(page);
  await expect(stage(page).locator(".qp-stepper")).toHaveCount(0);
  await expect(stage(page).locator('[data-solo-row][data-mark="wrong"]')).toHaveCount(6);
  await expect(stage(page).locator("[data-solo-row] .qp-solo-line:first-of-type .qp-solo-text")).toHaveText(Array<string>(6).fill("No answer"));
  await expect(roundSum(page)).toHaveText("This round: 0 points");
  for (let press = 0; press < 2 && !(await view(page, "board").isVisible()); press += 1) await page.keyboard.press("Space");
  await expect(view(page, "board").locator("[data-board-total]")).toHaveText("0");
});

test("a long typed answer wraps in its row: the score screen never gets wider than the page", async ({ page }) => {
  await playAlone(page, quizFile("solo-long", [round("r1", "standard", [question("o", "Say it long.", { type: "open", text: "Short" })])]), "Say it long.");
  await answerField(page).fill(`${"Pneumonoultramicroscopicsilicovolcanoconiosis".repeat(5)} and ${"many words ".repeat(12)}`);
  await page.keyboard.press("Enter");
  await toScore(page);
  const row = soloRow(page, "o");
  await expect(row).toBeVisible();
  expect(await row.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test.describe("Play alone on a phone", () => {
  test.skip(({ isMobile }) => !isMobile, "the sizes a finger needs");

  for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    test(`at ${String(viewport.width)} × ${String(viewport.height)} "Play alone" and the marks are at least 44 px, and the bubble covers no control`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await openPlayer(page, FOUR_TEAMS);
      await page.keyboard.press("Space");
      const alone = view(page, "teams-view").locator("[data-play-alone]");
      await expect(view(page, "teams-view").locator(".qh-pick")).toHaveCount(4); // the heroes' arrival draws the screen again
      const box = await alone.boundingBox();
      expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
      await alone.click();
      const note = view(page, "teams-view").getByRole("note");
      await expect(note).toBeVisible();
      // Nothing under the note: every control of the screen takes its own tap.
      for (const control of await view(page, "teams-view").locator("button, input").all()) {
        const covered = await control.evaluate((element, noteBox) => {
          const rect = element.getBoundingClientRect();
          return !(rect.right <= noteBox.left || rect.left >= noteBox.right || rect.bottom <= noteBox.top || rect.top >= noteBox.bottom);
        }, await note.evaluate((element) => element.getBoundingClientRect().toJSON() as DOMRect));
        expect(covered).toBe(false);
      }
      const noteBox = await note.boundingBox();
      const stageBox = await stage(page).boundingBox();
      expect((noteBox?.y ?? 0) + (noteBox?.height ?? 0)).toBeLessThanOrEqual((stageBox?.y ?? 0) + (stageBox?.height ?? 0) + 1);
    });
  }
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the teams screen with the bubble and the solo score screen have no serious accessibility problem (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await aloneFromTeams(page);
    await axe(page, `teams (${colorScheme})`);
    await playRound(page);
    await toScore(page);
    await page.keyboard.press("Space");
    await expect(gate(page)).toBeVisible();
    await axe(page, `score (${colorScheme})`);
  });
}

// || SO-05: a whole game alone, from the creator's library to the final (SOLO-SPEC §7 "Done when").

/** A standard round of every answer type, a Safe (bonus 3) and a free game worth 3: the most points are 5 + 8 + 3. */
const WALK = { ...quizFile("solo-walk", [
  round("r1", "standard", [
    question("c1", "Which planet is red?", { type: "choice", options: PLANETS, correct: ["a"] }),
    question("c2", "Which of these are planets?", { type: "choice", options: PLANETS, correct: ["a", "c"] }),
    question("tf", "Mars has rings.", { type: "trueFalse", correct: false }),
    question("o1", "Which river flows through Paris?", { type: "open", text: "The Seine" }),
    question("n1", "How many moons has Jupiter?", { type: "number", value: 95 }),
  ], { manualAdvance: true }),
  round("r2", "safe", [1, 2, 3, 4, 5].map((digit) => question(`d${String(digit)}`, `Digit ${String(digit)}?`, { type: "digit", digit })), { data: { bonus: 3 }, manualAdvance: true }),
  round("r3", "task", [question("t1", "Draw the quizmaster.", { type: "none" })], { data: { points: 3 }, manualAdvance: true }),
]) };
const WALK_FOUR = { ...WALK, quiz: { ...(WALK as { quiz: object }).quiz, settings: { teams: 4 } } };

/** Axe on the screen on show in the light and the dark theme; the page is left light. */
async function axeBothThemes(page: Page, name: string): Promise<void> {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await axe(page, `${name} (${colorScheme})`);
  }
  await page.emulateMedia({ colorScheme: "light" });
}

test("a whole game alone: Play alone from four teams, every answer on the slide, the marks, the Safe with its bonus, the free game by hand, the boards and the final's 13 of 16 points; left and resumed with the answers kept", async ({ page }) => {
  test.slow(); // a game of sixteen screens and four accessibility checks
  await openPlayer(page, WALK_FOUR);
  await page.keyboard.press("Space");
  await expect(view(page, "teams-view").locator("[data-team-name]")).toHaveCount(4);
  await view(page, "teams-view").getByRole("button", { name: "Play alone" }).click();
  await expect(view(page, "teams-view").locator("[data-team-name]")).toHaveCount(1);
  await page.keyboard.press("Space");
  await nextTo(page, "Which planet is red?");
  await option(page, "A Mars").click();
  await nextTo(page, "Which of these are planets?");
  for (const name of ["A Mars", "C Venus"]) await option(page, name).click();
  await nextTo(page, "Mars has rings.");
  await option(page, "True").click();
  await nextTo(page, "Which river flows through Paris?");
  await answerField(page).fill("the seine");
  await page.keyboard.press("Enter");
  await nextTo(page, "How many moons has Jupiter?");
  await answerField(page).fill("94");
  await page.keyboard.press("Enter");

  // Left for the creator and opened again: the game goes on where it was, every answer kept.
  await control(page, "exit").click();
  await page.locator('[data-dialog="confirm"] [data-confirm="ok"]').click(); // in the middle of a game ✕ asks first (D-10)
  await expect(tool(page).locator("[data-play-quiz]")).toBeFocused();
  await tool(page).locator("[data-play-quiz]").click();
  await expect(prompt(page)).toHaveText("How many moons has Jupiter?");
  await expect(page.locator("[data-undo-strip]")).toContainText("Continuing your last game");
  await expect(answerField(page)).toHaveValue("94");
  await page.keyboard.press("ArrowLeft");
  await expect(answerField(page)).toHaveValue("the seine");
  await page.keyboard.press("ArrowLeft");
  expect(await picked(page)).toEqual(["True"]);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");

  // Round 1: c1 and c2 right, tf wrong, "the seine" proposed right, 94 to mark — "next" waits for it.
  await toScore(page);
  await expect(roundSum(page)).toHaveText("This round: 3 points");
  await page.keyboard.press("Space");
  await expect(gate(page)).toBeVisible();
  await markButton(page, "n1", "wrong").click();
  await expect(roundSum(page)).toHaveText("This round: 3 points");
  await page.keyboard.press("Space");
  const board = view(page, "board");
  await expect(board.locator("[data-board-total]")).toHaveText("3");
  await expect(board.locator(".qp-board-move")).toHaveText("");
  await axeBothThemes(page, "board");

  // The Safe: five digits, all right — 5 points and the bonus of 3, with no entry.
  await page.keyboard.press("Space");
  for (const digit of [1, 2, 3, 4, 5]) {
    await nextTo(page, `Digit ${String(digit)}?`);
    await answerField(page).pressSequentially(String(digit));
    await page.keyboard.press("Enter");
  }
  await toScore(page);
  await expect(stage(page).locator("[data-solo-row]")).toHaveCount(5);
  await expect(stage(page).locator('[data-solo-row][data-mark="right"]')).toHaveCount(5);
  await expect(roundSum(page)).toHaveText("This round: 8 points");
  await page.keyboard.press("Space");
  await expect(view(page, "board").locator("[data-board-total]")).toHaveText("11");

  // The free game: the team gives its own points with the stepper.
  await page.keyboard.press("Space");
  await expect(view(page, "rules")).toContainText("Up to 3 points");
  await page.keyboard.press("Space");
  await expect(view(page, "slide-view")).toContainText("Draw the quizmaster.");
  await page.keyboard.press("Space");
  const tally = stage(page).locator('[data-view="score"][data-tally]');
  await expect(tally).toBeVisible();
  for (let press = 0; press < 2; press += 1) await tally.getByRole("button", { name: /^One point more for / }).click();
  await expect(tally.getByRole("textbox", { name: /^Points of / })).toHaveValue("2");
  await page.keyboard.press("Space");
  await expect(view(page, "board").locator("[data-board-total]")).toHaveText("13");

  // The final: one place on the podium and the points out of all there were.
  await page.keyboard.press("Space");
  const final = view(page, "final");
  await expect(final.locator(".qp-heading")).toHaveText("13 of 16 points");
  await expect(final.locator("[data-podium-team]")).toHaveCount(1);
  await expect(final.locator("[data-podium-team]")).toContainText(/Quizmage|B[1-3]|Resident|Farty|Horny|Stichy|MonkY|MishiMaus|Drago|Presteak|Bóbr Curvy/); // its hero's name
  await axeBothThemes(page, "final");
});
