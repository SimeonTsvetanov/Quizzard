import { expect, test } from "@playwright/test";
import { root } from "./support/quiz-ux.ts";

// "Join a game (Beta)" on Home (online PLAN ON-08c; WORKSPACE.md §2, DECISIONS 2026-12-27: it is for players; in Quizzes
// from 2026-12-17 until then): a team's phone goes from Home to the join page, where the PIN from the big screen is typed.
// In every language, and the page it opens speaks the app's language.

const CASES = [
  { path: "./", lang: "en", words: "Join a game (Beta)", title: "Join the game" },
  { path: "./bg/", lang: "bg", words: "Влез в игра (Beta)", title: "Влезте в играта" },
  { path: "./de/", lang: "de", words: "Spiel beitreten (Beta)", title: "Ins Spiel einsteigen" },
] as const;

for (const { path, lang, words, title } of CASES) {
  test(`${path}: "${words}" on Home opens the page where a team types the PIN`, async ({ page, baseURL }) => {
    await page.goto(path);
    const join = page.getByRole("link", { name: words, exact: true });
    await expect(join).toBeVisible();
    // The laid-out height (a bounding box shrinks while the screen fades in).
    expect(await join.evaluate((link) => (link as HTMLElement).offsetHeight)).toBeGreaterThanOrEqual(44);
    await join.click();
    await expect(page).toHaveURL(new URL(`join/?lang=${lang}`, baseURL).href);
    await expect(page.locator("#join-pin-input")).toBeVisible();
    // The page speaks the app's language, not the browser's (the test browser's is English).
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  });
}

test("the library has no Join a game: it is where quizzes are made", async ({ page }) => {
  await page.goto("./#/quiz");
  await expect(root(page).locator("[data-new-quiz]")).toBeVisible();
  await expect(root(page).locator("[data-join-game]")).toHaveCount(0);
});
