import { pathToFileURL } from "node:url";
import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import { watchCsp } from "./support/csp.ts";
import { putInLibrary } from "./support/quiz-db.ts";
import { pressExport } from "./support/quiz-desk.ts";

// Playing alone in the exported one-file quiz (docs/quiz-creator/SOLO-PLAN.md SO-05; SOLO-SPEC S7, S11): the page
// exported from the creator, opened from disk with the network off, has "Play alone" and its bubble on the teams
// screen; the answers are given on the slide, the typed one is marked on the score screen after "next" asked for it;
// a reload keeps the answers and the marks (the page's own `quizzard-play:<quizId>`), and nothing is requested,
// logged as an error or blocked by the file's CSP. A Golden pyramid typed alone in the file (SOLO-SPEC §8) survives a
// reload the same way: its answers on the pyramid's screen, their marks on the score screen.
const QUIZ_ID = "solo-export";
const PLANETS = [
  { id: "a", text: "Mars" },
  { id: "b", text: "Europa" },
  { id: "c", text: "Venus" },
];
const QUIZ = {
  format: "quizzard-quiz",
  version: 1,
  media: [],
  quiz: {
    id: QUIZ_ID,
    name: "Alone to go",
    createdAt: "2026-12-08T10:00:00.000Z",
    updatedAt: "2026-12-08T10:00:00.000Z",
    language: "en",
    settings: { teams: 4 },
    rounds: [
      {
        id: "r1",
        kind: "standard",
        name: "Space",
        manualAdvance: true,
        defaults: { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "open" },
        questions: [
          {
            id: "c1",
            kind: "text",
            prompt: "Which planet is red?",
            answer: { type: "choice", options: PLANETS, correct: ["a"] },
          },
          {
            id: "o1",
            kind: "text",
            prompt: "Which river flows through Paris?",
            answer: { type: "open", text: "The Seine" },
          },
        ],
      },
    ],
  },
};

const stage = (page: Page): Locator => page.locator('.qp-stage[data-stage="live"]');
const view = (page: Page, name: string): Locator => stage(page).locator(`[data-view="${name}"]`);
const prompt = (page: Page): Locator => stage(page).locator(".quiz-slide-prompt");
/** A typed answer that would run a script if it were ever read as markup. */
const MARKUP = '<img src=x onerror="window.hacked=1">';
const mark = (page: Page, mark: "right" | "wrong"): Locator =>
  stage(page).locator(`[data-solo-row="o1"] [data-solo-mark="${mark}"]`);

/** A quiz of one Golden pyramid, for the exported file played alone. */
const PYRAMID_QUIZ = {
  format: "quizzard-quiz",
  version: 1,
  media: [],
  quiz: {
    ...QUIZ.quiz,
    id: "solo-export-pyramid",
    settings: { teams: 1 },
    rounds: [
      {
        id: "rp",
        kind: "pyramid",
        name: "Golden pyramid",
        manualAdvance: true,
        defaults: { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "list" },
        questions: [
          ["Name a planet with rings.", ["Saturn", "Jupiter"]],
          ["Name two Nordic capitals.", ["Oslo", "Stockholm", "Helsinki"]],
          ["Name three rivers in Europe.", ["Danube", "Rhine", "Seine"]],
          ["Name four countries that border Germany.", ["France", "Poland", "Austria", "Denmark"]],
        ].map(([prompt, items], index) => ({ id: `p${String(index + 1)}`, kind: "text", prompt, answer: { type: "list", items } })),
      },
    ],
  },
};

/** Exports the quiz from the app and saves the downloaded page; returns its path. */
async function exportFile(page: Page, testInfo: TestInfo, quiz: { readonly quiz: { readonly name: string } } = QUIZ): Promise<string> {
  await page.goto("./#/quiz");
  await expect(
    page.locator('[data-miniapp="quiz"]').getByRole("heading", { name: "Your quizzes" }),
  ).toBeVisible();
  await putInLibrary(page, [quiz]);
  await page.reload();
  await page.locator('[data-miniapp="quiz"] .quiz-card button').first().click();
  const download = page.waitForEvent("download");
  await pressExport(page);
  const path = testInfo.outputPath(`${quiz.quiz.name}.html`);
  await (await download).saveAs(path);
  return path;
}

test("the exported file plays alone, offline: Play alone, answers on the slide, the gate and the marks, all kept through a reload", async ({
  page,
  browser,
  isMobile,
}, testInfo) => {
  const path = await exportFile(page, testInfo);
  const context = await browser.newContext({
    offline: true,
    ...(isMobile
      ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
      : { viewport: { width: 1280, height: 720 } }),
  });
  const violations = await watchCsp(context);
  const requests: string[] = [];
  const errors: string[] = [];
  await context.route(/^(?!file:|data:|blob:)/, (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  context.on("weberror", (error) => errors.push(error.error().message));
  context.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const file = await context.newPage();
  await file.goto(pathToFileURL(path).href);
  await expect(view(file, "title")).toBeVisible();

  // The teams screen: four teams, "Play alone" leaves one and the bubble says how a game alone is played.
  await file.keyboard.press("Space");
  await expect(view(file, "teams-view").locator("[data-team-name]")).toHaveCount(4);
  await view(file, "teams-view").getByRole("button", { name: "Play alone" }).click();
  await expect(view(file, "teams-view").locator("[data-team-name]")).toHaveCount(1);
  await expect(view(file, "teams-view").getByRole("note")).toContainText("Playing alone");

  // The answers on the slide.
  for (let press = 0; press < 2; press += 1) await file.keyboard.press("Space");
  await expect(prompt(file)).toHaveText("Which planet is red?");
  await stage(file).getByRole("button", { name: "A Mars", exact: true }).click();
  await file.keyboard.press("Space");
  await expect(prompt(file)).toHaveText("Which river flows through Paris?");
  // Typed with markup: only ever text (on the score list below too).
  await stage(file).getByRole("textbox", { name: "Your answer" }).fill(MARKUP);
  await file.keyboard.press("Enter");

  // The score screen: "next" waits for the typed answer's mark.
  for (let press = 0; press < 8 && !(await view(file, "score").isVisible()); press += 1)
    {await file.keyboard.press("Space");}
  await expect(stage(file).locator("[data-solo-row]")).toHaveCount(2);
  await expect(stage(file).locator('[data-solo-row="o1"] .qp-solo-text').first()).toHaveText(MARKUP);
  await expect(file.locator('img[src="x"]')).toHaveCount(0);
  expect(await file.evaluate(() => "hacked" in window)).toBe(false);
  await file.keyboard.press("Space");
  await expect(stage(file).locator(".qp-solo-gate .qp-bubble")).toBeVisible();
  await expect(mark(file, "right")).toBeFocused();
  await mark(file, "right").click();
  await expect(stage(file).locator("[data-solo-sum]")).toHaveText("This round: 2 points");

  // A reload: the mark and the answers are still there.
  expect(
    await file.evaluate((key) => localStorage.getItem(key) ?? "", `quizzard-play:${QUIZ_ID}`),
  ).toContain('"solo"');
  await file.reload();
  await expect(mark(file, "right")).toHaveAttribute("aria-pressed", "true");
  await expect(stage(file).locator("[data-solo-sum]")).toHaveText("This round: 2 points");
  await expect(stage(file).locator('[data-solo-row="c1"]')).toHaveAttribute("data-mark", "right");
  await file.keyboard.press("Space");
  await expect(view(file, "board").locator("[data-board-total]")).toHaveText("2");

  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
  expect(violations).toEqual([]);
  await context.close();
});

test("the exported file: a Golden pyramid typed alone keeps its answers and marks through a reload", async ({ page, browser, isMobile }, testInfo) => {
  const path = await exportFile(page, testInfo, PYRAMID_QUIZ);
  const context = await browser.newContext({
    offline: true,
    ...(isMobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 720 } }),
  });
  const violations = await watchCsp(context);
  const errors: string[] = [];
  context.on("weberror", (error) => errors.push(error.error().message));
  const file = await context.newPage();
  await file.goto(pathToFileURL(path).href);
  const next = file.locator('.qp-bar [data-control="next"]');
  const field = (n: number): Locator => stage(file).locator(`[data-pyramid-field="${String(n)}"]`);
  for (let press = 0; press < 6 && !(await view(file, "pyramid").isVisible()); press += 1) await next.click();
  await field(2).click();
  await file.keyboard.type("Oslo");
  await file.keyboard.press("Enter");
  await file.keyboard.type("Bergen");
  await file.keyboard.press("Enter");
  await expect(field(2).locator(".qp-pyramid-field-text")).toHaveText("Oslo · Bergen");
  await file.reload();
  await expect(field(2).locator(".qp-pyramid-field-text")).toHaveText("Oslo · Bergen");

  for (let press = 0; press < 8 && !(await view(file, "score").isVisible()); press += 1) await next.click();
  const bergen = stage(file).locator('[data-solo-row="p2"] [data-solo-item="1"] [data-solo-mark="right"]');
  await bergen.click();
  await expect(stage(file).locator("[data-solo-sum]")).toHaveText("This round: 2 points");
  await file.reload();
  await expect(bergen).toHaveAttribute("aria-pressed", "true");
  await expect(stage(file).locator("[data-solo-sum]")).toHaveText("This round: 2 points");
  expect(errors).toEqual([]);
  expect(violations).toEqual([]);
  await context.close();
});
