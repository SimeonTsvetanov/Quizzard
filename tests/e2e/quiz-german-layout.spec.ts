import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { app as config, type AppConfig } from "../../app.config.ts";
import { languagePath } from "../../scripts/seo.ts";
import { renderedLines, sideways } from "./support/lines.ts";
import { putInLibrary } from "./support/quiz-db.ts";
import { newQuizFirstQuestion, root, stage } from "./support/quiz-ux.ts";
import { tool } from "./support/quiz-desk.ts";

// The quiz creator and its stage after the layout review of the German version (2026-12-09, languages PLAN G-04):
// "Export" whole on a narrow phone, a one-line "Auswertung" over the solo marks, the answer field clear of the
// editor's floating bar even when the browser scrolls it into view by itself, and a round's gist that never leaves
// its "·" at a line end. Measured, not looked at (support/lines.ts).
const app: AppConfig = config;
test.use({ serviceWorkers: "block" });

type Lang = AppConfig["languages"][number];
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const choice = (id: string, prompt: string): object => ({
  id, kind: "text", prompt,
  answer: { type: "choice", options: [{ id: "a", text: "Rhein" }, { id: "b", text: "Elbe" }, { id: "c", text: "Donau" }], correct: ["a"] },
});

/** One team (a solo game) and five questions in its one round, each answered by a tap; the stage speaks `language`. */
const quizIn = (language: Lang): object => ({
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: "de-layout", name: "Flüsse", createdAt: "2026-12-09T10:00:00.000Z", updatedAt: "2026-12-09T10:00:00.000Z", language, settings: { teams: 1 },
    rounds: [{
      id: "r1", kind: "standard", name: "Flüsse", manualAdvance: true,
      defaults: { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "choice" },
      questions: [1, 2, 3, 4, 5].map((n) => choice(`q${String(n)}`, `Frage ${String(n)}: Welcher Fluss?`)),
    }],
  },
});

/** Opens the creator's library in a language, with {@link quizIn} that language in it. */
async function library(page: Page, lang: Lang): Promise<void> {
  await page.goto(`./${languagePath(app, lang)}#/quiz`);
  await expect(root(page).locator("#quiz-library-title")).toBeVisible();
  await putInLibrary(page, [quizIn(lang)]);
  await page.reload();
  await expect(root(page).locator(".quiz-card")).toHaveCount(1);
}

/** Opens the quiz of {@link library} from the library: its screen with Play, Preview and Export. */
async function openQuiz(page: Page, lang: Lang): Promise<void> {
  await library(page, lang);
  await root(page).locator(".quiz-card-open").first().click();
  await expect(tool(page).locator("[data-play-quiz]")).toBeVisible();
}

for (const width of [320, 360]) {
  test(`German at ${String(width)} px: "Export" is whole on its button; its full name stays its accessible name`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await openQuiz(page, "de");
    const button = root(page).locator("[data-export]");
    await expect(button).toHaveAccessibleName("Zum Spielen exportieren");
    await expect(button.locator("span")).toHaveText("Export");
    expect(await button.locator("span").evaluate((label) => label.scrollWidth - label.clientWidth)).toBeLessThanOrEqual(0);
  });
}

/** Plays the quiz of {@link library} alone at 1280×720 to its "Answers and scores" screen; returns the screen. */
async function marks(page: Page, lang: Lang): Promise<Locator> {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openQuiz(page, lang);
  await tool(page).locator("[data-play-quiz]").click();
  const view = stage(page).locator(".qp-view");
  for (let press = 0; press < 20 && (await view.getAttribute("data-view")) !== "score"; press += 1) await page.keyboard.press("Space");
  await expect(view).toHaveAttribute("data-view", "score");
  await expect(view.locator(".qp-solo-row")).toHaveCount(5);
  return view;
}

test("German solo marks at 1280×720: a one-line \"Auswertung\", and the rows have the room they have in English", async ({ page, isMobile }) => {
  test.skip(isMobile, "the stage on a desktop screen");
  const german = await marks(page, "de");
  await expect(german.locator(".qp-heading")).toHaveText("Auswertung");
  expect(await renderedLines(german.locator(".qp-heading"))).toHaveLength(1);
  const germanRows = await german.locator(".qp-solo-rows").evaluate((rows) => rows.clientHeight);
  const english = await marks(page, "en");
  await expect(english.locator(".qp-heading")).toHaveText("Answers and scores");
  const englishRows = await english.locator(".qp-solo-rows").evaluate((rows) => rows.clientHeight);
  expect(germanRows).toBeGreaterThanOrEqual(englishRows - 1);
});

test("German editor at 360×844: the answer field stays clear of the floating bar, also when the browser scrolls it into view", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 844 });
  await library(page, "de");
  await newQuizFirstQuestion(page);
  await root(page).locator("[data-prompt]").fill("Welcher deutsche Fluss fließt durch Köln, Düsseldorf und Duisburg, bevor er in die Nordsee mündet?");
  const answer = root(page).locator("input[data-open-answer]");
  // Fully on screen and above the bar (the bar spans the screen's width, so above is clear of it).
  const clearOfBar = (): Promise<boolean> => answer.evaluate((input) => {
    const bar = document.querySelector(".quiz-editor-bar");
    const box = input.getBoundingClientRect();
    return bar !== null && box.top >= 0 && box.bottom <= bar.getBoundingClientRect().top;
  });
  await answer.focus();
  await expect(answer).toBeFocused();
  expect(await clearOfBar()).toBe(true);
  // Axe reads final colours: every animation that ends has ended (the editor's entrance, the focus ring).
  await page.evaluate(() =>
    Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity).map((one) => one.finished.catch(() => undefined))),
  );
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
  // A shorter view (the keyboard, the browser's bars) with the field just behind the bar, and the answer typed in the way
  // a screen reader or an a11y checker sets it: that scroll reads no margin of the field, only the page's padding.
  // Before the fix it found the field "in view" and left it under the bar.
  await page.setViewportSize({ width: 360, height: 740 });
  await page.evaluate(() => { window.scrollTo({ top: 0 }); });
  expect(await clearOfBar()).toBe(false);
  await answer.fill("Rhein");
  expect(await clearOfBar()).toBe(true);
  // Leaving the editor takes its room away from the page.
  await root(page).locator("[data-done]").click();
  await expect(root(page).locator("[data-screen='editor']")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue("scroll-padding-bottom"))).toBe("");
});

for (const kind of ["pyramid", "safe", "laugh", "task"]) {
  test(`German at 360 px, a new ${kind} round: its gist keeps "1 Min." and "10 Punkte" whole and its "·" with what follows`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await openQuiz(page, "de");
    await root(page).locator("[data-add-round]").click();
    await page.locator(`[data-pick-${kind}]`).click();
    const gist = root(page).locator(".quiz-pane--round [data-round-gist]");
    await expect(gist).toBeVisible();
    const parts = (await gist.innerText()).split(" · ");
    const lines = (await renderedLines(gist)).map((line) => line.trim());
    for (const line of lines) expect(line, lines.join("|")).not.toMatch(/·$/);
    for (const part of parts) expect(lines.some((line) => line.includes(part)), `${part} in ${lines.join("|")}`).toBe(true);
    expect(await sideways(page)).toBe(0);
  });
}
