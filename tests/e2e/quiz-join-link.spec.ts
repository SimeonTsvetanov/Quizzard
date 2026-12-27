import { expect, test } from "@playwright/test";
import { root } from "./support/quiz-ux.ts";

// "Have a code? Join a game (Beta)", the last line of the library's start tile (WORKSPACE.md §2; online PLAN ON-08c; Moni
// 2026-12-17: in Quizzes, not on Home or in the menu): a team's phone goes from the library to the join page, where the
// PIN from the big screen is typed. In every language, and the page it opens speaks the app's language.

const CASES = [
  { path: "./#/quiz", lang: "en", heading: "Your quizzes", words: "Join a game (Beta)", title: "Join the game" },
  { path: "./bg/#/quiz", lang: "bg", heading: "Вашите куизове", words: "Влез в игра (Beta)", title: "Влезте в играта" },
  { path: "./de/#/quiz", lang: "de", heading: "Deine Quizze", words: "Spiel beitreten (Beta)", title: "Ins Spiel einsteigen" },
] as const;

for (const { path, lang, heading, words, title } of CASES) {
  test(`${path}: "${words}" in Quizzes opens the page where a team types the PIN`, async ({ page, baseURL }) => {
    await page.goto(path);
    await expect(root(page).getByRole("heading", { name: heading })).toBeVisible();
    const join = root(page).getByRole("link", { name: words, exact: true });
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
