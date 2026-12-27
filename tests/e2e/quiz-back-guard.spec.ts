import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { tool } from "./support/quiz-desk.ts";

// D-10, the rest (DECISIONS 2026-12-11, P3): the browser's or the phone's Back in the middle of a game asks like ✕ —
// "Leave the game?", Cancel focused — and the page stays on the game while it asks; Cancel keeps playing, "Leave" or a
// second Back goes to the quiz, whose Play continues the game. The player's open menu closes first. On the title it
// leaves at once, as ✕ does.

const DEFAULTS = { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "open" };
const QUIZ = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: "back-guard", name: "Back night", createdAt: "2026-12-12T10:00:00.000Z", updatedAt: "2026-12-12T10:00:00.000Z", language: "en", settings: { teams: 2 },
    rounds: [{ id: "r1", kind: "standard", name: "Rivers", manualAdvance: true, defaults: DEFAULTS, questions: [
      { id: "q1", kind: "text", prompt: "Which river flows through Paris?", answer: { type: "open", text: "The Seine" } },
      { id: "q2", kind: "text", prompt: "Which river flows through Vienna?", answer: { type: "open", text: "The Danube" } },
    ] }],
  },
};

const root = (page: Page): Locator => page.locator('[data-miniapp="quiz"]');
const shown = (page: Page): Locator => page.locator('.qp-stage[data-stage="live"] .qp-view');
const ask = (page: Page): Locator => page.getByRole("alertdialog", { name: "Leave the game?" });

/** Opens the quiz and plays it; `presses` of Next after the title. */
async function play(page: Page, presses: number): Promise<void> {
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [QUIZ]);
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await tool(page).locator("[data-play-quiz]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "title");
  for (let press = 0; press < presses; press += 1) await page.locator('.qp-bar [data-control="next"]').click();
}

test("Back in the middle of a game asks first: Cancel plays on, a second Back leaves, Leave leaves and Play continues", async ({ page }) => {
  await play(page, 3);
  const view = await shown(page).getAttribute("data-view");
  await page.goBack();
  await expect(ask(page)).toBeVisible();
  await expect(ask(page).getByRole("button", { name: "Cancel" })).toBeFocused();
  await ask(page).getByRole("button", { name: "Cancel" }).click();
  await expect(ask(page)).toBeHidden();
  await expect(shown(page)).toHaveAttribute("data-view", view ?? "");
  // The game's entry was written again: Back asks again, and a second Back while it asks leaves.
  await page.goBack();
  await expect(ask(page)).toBeVisible();
  await page.goBack();
  await expect(root(page).locator('[data-screen="quiz"]')).toBeVisible();
  await expect(page.locator(".qp-stage")).toHaveCount(0);
  // Leave from the question: the quiz, and Play goes on where the game was.
  await tool(page).locator("[data-play-quiz]").click();
  await expect(shown(page)).toHaveAttribute("data-view", view ?? "");
  await page.goBack();
  await ask(page).getByRole("button", { name: "Leave" }).click();
  await expect(root(page).locator('[data-screen="quiz"]')).toBeVisible();
  await expect(page.locator(".qp-stage")).toHaveCount(0);
});

test("Back closes the player's open menu first and the game stays; on the title it leaves at once", async ({ page }) => {
  await play(page, 2);
  await page.locator('.qp-bar [data-control="menu"]').click();
  await expect(page.locator('[data-dialog="menu"]')).toBeVisible();
  await page.goBack();
  await expect(page.locator('[data-dialog="menu"]')).toBeHidden();
  await expect(ask(page)).toBeHidden();
  await expect(shown(page)).toBeVisible();
  await page.locator('.qp-bar [data-control="menu"]').click();
  await page.locator('[data-dialog="menu"] [data-jump-index="0"]').click();
  await expect(shown(page)).toHaveAttribute("data-view", "title");
  await page.goBack();
  await expect(root(page).locator('[data-screen="quiz"]')).toBeVisible();
  await expect(ask(page)).toHaveCount(0);
});

test("a link or a typed address in the middle of a game is not Back: it goes without asking, the game is kept", async ({ page }) => {
  await play(page, 3);
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await expect(ask(page)).toHaveCount(0);
});
