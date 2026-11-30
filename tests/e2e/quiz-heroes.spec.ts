import { expect, test, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";

// Heroes on stage (docs/quiz-creator/HEROES-PLAN.md): the main side's seams and the menu switch (H-06).
// Every view on a live stage or a preview is marked `data-hero-mode` while the heroes are on and loaded:
// `play` = the stage arrived from another screen (its scene plays once), `end` = a first draw or a redraw
// (no scene), `still` = a preview. The screens with heroes in them follow from H-07 on.
const root = (page: Page) => page.locator('[data-miniapp="quiz"]');
const stage = (page: Page) => page.locator('.qp-stage[data-stage="live"]');
const shown = (page: Page) => stage(page).locator(".qp-view");
const panel = (page: Page) => page.locator("[data-panel]");
const menu = (page: Page) => page.locator('[data-dialog="menu"]');
/** Anything of the heroes in the page: a hero element, or a view marked for its heroes. */
const anyHero = (page: Page) => page.locator("[data-qh], [data-hero-mode]");

/** A quiz with a few screens to move through. */
const QUIZ = {
  format: "quizzard-quiz",
  version: 1,
  media: [],
  quiz: {
    id: "heroes-quiz", name: "Heroes night", createdAt: "2026-11-30T10:00:00.000Z", updatedAt: "2026-11-30T10:00:00.000Z", language: "en", settings: { teams: 3 },
    rounds: [{
      id: "r1", kind: "standard", name: "History", rules: "No phones.", defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" },
      questions: [{ id: "q1", kind: "text", prompt: "Which river flows through Paris?", answer: { type: "open", text: "The Seine" } }],
    }],
  },
};

/** Puts the quiz into the creator's library and starts playing it: the title on the stage. */
async function play(page: Page): Promise<void> {
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [QUIZ]);
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await root(page).locator("[data-play-quiz]").click();
  await expect(stage(page).locator('[data-view="title"]')).toBeVisible();
}

test("presenter mode: the audience window opened mid-game shows the end state, the host's scene ends, and closing the window does not replay it", async ({ page, context }) => {
  await play(page);
  // The heroes' chunk arrives after the first draw: the title is drawn again, in its end state.
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end");
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "play");
  const opened = context.waitForEvent("page");
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-menu="audience"]').click();
  const audience = await opened;
  await expect(shown(audience)).toHaveAttribute("data-view", "teams-view");
  await expect(shown(audience)).toHaveAttribute("data-hero-mode", "end"); // opened mid-game: a first draw
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end"); // the host's hidden stage stopped its scene
  await expect(panel(page).locator('[data-card="now"] .qp-view')).toHaveAttribute("data-hero-mode", "still");
  // A move while presenting plays in the room's window.
  await panel(page).locator('[data-control="next"]').click();
  await expect(shown(audience)).not.toHaveAttribute("data-view", "teams-view");
  await expect(shown(audience)).toHaveAttribute("data-hero-mode", "play");
  const now = await shown(audience).getAttribute("data-view");
  await audience.close();
  await expect(panel(page)).toHaveCount(0);
  await expect(shown(page)).toHaveAttribute("data-view", now ?? "");
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end"); // back on the host's stage: no replay
});

test("Heroes on stage in the menu: off leaves no hero anywhere and is kept over a reload; on brings them back", async ({ page }) => {
  await play(page);
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end");
  await page.keyboard.press("KeyM");
  const box = menu(page).getByRole("checkbox", { name: "Heroes on stage" });
  await expect(box).toBeChecked(); // on by default
  await expect(menu(page)).toContainText("Each team has a hero that acts out the standings and the award ceremony.");
  await box.uncheck();
  await page.keyboard.press("Escape");
  await expect(anyHero(page)).toHaveCount(0);
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  await expect(anyHero(page)).toHaveCount(0);
  await page.reload();
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  await expect(anyHero(page)).toHaveCount(0);
  await page.keyboard.press("KeyM");
  await expect(box).not.toBeChecked();
  await box.check();
  await page.keyboard.press("Escape");
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end"); // loaded now, drawn again: no scene
});
