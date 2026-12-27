import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { tool } from "./support/quiz-desk.ts";

// Sample quizzes (DESIGN-2026-12-05 §5 #2, Quizmage 0.51.0; WORKSPACE.md §2): the greeting of an empty library offers
// "Play a sample quiz" — tinted: "New quiz" is the screen's one filled button at every time —; a sample plays on the stage at once and leaves nothing in the library; "Make my own copy" adds one
// editable quiz; under the quizzes stands a row with a few of them and "All 6 samples". The samples' content is unit tested
// (miniapps/quiz/packages/miniapp/test/samples.test.ts).
const root = (page: Page) => page.locator('[data-miniapp="quiz"]');
const sheet = (page: Page) => root(page).locator("[data-sheet]");

/** How many quizzes the creator's IndexedDB database holds. */
const storedCount = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const request = indexedDB.open("quizzard-quiz");
        request.onsuccess = () => {
          const count = request.result.transaction("quizzes").objectStore("quizzes").count();
          count.onsuccess = () => {
            request.result.close();
            resolve(count.result);
          };
        };
      }),
  );

async function openEmpty(page: Page, lang: "en" | "bg" | "de" = "en"): Promise<void> {
  await page.goto(`./?lang=${lang}#/quiz`);
  await expect(root(page).locator(".quiz-empty")).toBeVisible();
}

/** "Play a sample quiz" → the sample's own sheet: what it holds, "Make my own copy" and "Play". */
async function pickSample(page: Page, name: string): Promise<void> {
  await root(page).locator("[data-samples]").click();
  await expect(sheet(page).getByRole("heading", { name: "Sample quizzes" })).toBeVisible();
  await sheet(page).getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await expect(sheet(page).getByRole("heading", { name })).toBeVisible();
}

test("an empty library leads with the samples: Play opens the stage, and Back leaves the library empty", async ({ page }) => {
  await openEmpty(page);
  await expect(root(page).locator(".quiz-empty").getByRole("button")).toHaveText(["Play a sample quiz"]);
  // One filled main button on the screen, the same with and without quizzes: "New quiz"; the file and AI are beside it.
  await expect(root(page).locator(".button--primary")).toHaveCount(1);
  await expect(root(page).locator(".button--primary")).toHaveText("New quiz");
  for (const name of ["New quiz", "Open a quiz file", "Make a quiz with AI"]) await expect(root(page).getByRole("button", { name })).toBeVisible();

  await root(page).locator("[data-samples]").click();
  // The app's language first; the others say theirs and carry it for screen readers.
  const lines = sheet(page).locator("[data-sample]");
  await expect(lines).toHaveCount(6); // two per language on show (German since 0.58.0)
  await expect(lines.nth(0)).toContainText("Around the world");
  await expect(lines.nth(1)).toContainText("Pop culture 2000s–today");
  await expect(lines.nth(2)).toContainText("In Bulgarian");
  await expect(lines.nth(2).locator('[lang="bg"]')).toHaveText("Около света");
  await expect(lines.nth(4)).toContainText("In German");
  await expect(lines.nth(4).locator('[lang="de"]')).toHaveText("Quer durch Deutschland");
  await lines.nth(0).click();
  await expect(sheet(page).getByRole("heading", { name: "Around the world" })).toBeVisible();
  await expect(sheet(page)).toContainText("3 rounds · 15 questions");

  await sheet(page).getByRole("button", { name: "Play", exact: true }).click();
  await expect(root(page).locator('[data-screen="play"]')).toBeVisible();
  await expect(root(page).locator('[data-screen="play"]')).toContainText("Around the world");
  expect(await storedCount(page)).toBe(0);

  await page.goBack();
  await expect(root(page).getByText("No quizzes yet")).toBeVisible();
  await expect(root(page).locator("[data-samples]")).toBeFocused();
  expect(await storedCount(page)).toBe(0);
});

test("a reload of a playing sample keeps it on the stage", async ({ page }) => {
  await openEmpty(page);
  await pickSample(page, "Pop culture 2000s–today");
  await sheet(page).getByRole("button", { name: "Play", exact: true }).click();
  await expect(root(page).locator('[data-screen="play"]')).toContainText("Pop culture 2000s–today");
  await page.reload();
  await expect(root(page).locator('[data-screen="play"]')).toContainText("Pop culture 2000s–today");
  expect(await storedCount(page)).toBe(0);
});

test("Make my own copy adds one editable quiz; a full library still offers the samples under its cards", async ({ page }) => {
  await openEmpty(page);
  await pickSample(page, "Around the world");
  await sheet(page).getByRole("button", { name: "Make my own copy" }).click();
  await expect(tool(page).locator("[data-play-quiz]")).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "“Around the world” is now in your quizzes" })).toBeVisible();
  expect(await storedCount(page)).toBe(1);

  await page.goBack();
  const cards = root(page).locator(".quiz-card");
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText("Around the world");
  await expect(cards.first()).toContainText("3 rounds · 15 questions");
  // "New quiz" is the main button as before; under the quizzes a few samples stand as cards, with the way to all of them.
  await expect(root(page).locator(".button--primary")).toHaveText("New quiz");
  await root(page).getByRole("button", { name: "All 6 samples" }).click();
  await sheet(page).locator("[data-sample]").first().click();
  await sheet(page).getByRole("button", { name: "Make my own copy" }).click();
  await expect(tool(page).locator("[data-play-quiz]")).toBeFocused();
  await page.goBack();
  // A second copy gets a name no quiz has.
  await expect(cards).toHaveCount(2);
  await expect(root(page).locator(".quiz-card-name")).toHaveText(["Around the world 2", "Around the world"]);
});

test("a sample's card under the quizzes opens that sample: Play, or an own copy; the focus comes back to the card", async ({ page }) => {
  await openEmpty(page);
  const card = root(page).locator("[data-sample-card]").nth(1);
  await card.click();
  await expect(sheet(page).getByRole("heading", { name: "Pop culture 2000s–today" })).toBeVisible();
  await expect(sheet(page).locator("[data-sample-copy]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toBeFocused();
  await card.click();
  await sheet(page).getByRole("button", { name: "Play", exact: true }).click();
  await expect(root(page).locator('[data-screen="play"]')).toContainText("Pop culture 2000s–today");
  expect(await storedCount(page)).toBe(0);
});

test("in Bulgarian the Bulgarian samples come first", async ({ page }) => {
  await openEmpty(page, "bg");
  await expect(root(page).locator("[data-samples]")).toHaveText("Изиграй примерен куиз");
  await expect(root(page).locator("[data-sample-card]").first()).toContainText("Около света");
  await root(page).locator("[data-samples]").click();
  const lines = sheet(page).locator("[data-sample]");
  await expect(lines.nth(0)).toContainText("Около света");
  await expect(lines.nth(1)).toContainText("България и светът");
  await expect(lines.nth(2)).toContainText("На английски");
  await expect(lines.nth(4)).toContainText("На немски");
  await lines.nth(1).click();
  await sheet(page).getByRole("button", { name: "Играй", exact: true }).click();
  await expect(root(page).locator('[data-screen="play"]')).toContainText("България и светът");
});

test("in German the German samples come first, then the English and the Bulgarian ones, by the same rule", async ({ page }) => {
  await openEmpty(page, "de");
  await expect(root(page).locator("[data-samples]")).toHaveText("Beispielquiz spielen");
  await expect(root(page).locator("[data-sample-card]").first()).toContainText("Quer durch Deutschland");
  await root(page).locator("[data-samples]").click();
  const lines = sheet(page).locator("[data-sample]");
  await expect(lines).toHaveCount(6);
  await expect(lines.nth(0)).toContainText("Quer durch Deutschland");
  await expect(lines.nth(1)).toContainText("Musik, Film & Sport");
  await expect(lines.nth(2)).toContainText("Auf Englisch");
  await expect(lines.nth(4)).toContainText("Auf Bulgarisch");
  await lines.nth(0).click();
  await sheet(page).getByRole("button", { name: "Spielen", exact: true }).click();
  await expect(root(page).locator('[data-screen="play"]')).toContainText("Quer durch Deutschland");
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`the samples have no serious accessibility problem (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    const check = async (name: string): Promise<void> => {
      await page.evaluate(() => Promise.all(document.getAnimations().filter((one) => one.effect?.getComputedTiming().iterations !== Infinity).map((one) => one.finished.catch(() => undefined))));
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(result.violations.filter((one) => one.impact === "serious" || one.impact === "critical").map((one) => `${name}: ${one.id} ${one.nodes.map((node) => node.target.join(" ")).join(" | ")}`)).toEqual([]);
    };
    await openEmpty(page);
    await check("empty library");
    await root(page).locator("[data-samples]").click();
    await expect(sheet(page).locator("[data-sample]")).toHaveCount(6);
    await check("sample quizzes");
    await sheet(page).locator("[data-sample]").first().click();
    await expect(sheet(page).getByRole("button", { name: "Play", exact: true })).toBeVisible();
    await check("one sample");
    await sheet(page).getByRole("button", { name: "Make my own copy" }).click();
    await expect(tool(page).locator("[data-play-quiz]")).toBeFocused();
    await page.goBack();
    await expect(root(page).locator(".quiz-card")).toHaveCount(1);
    await check("library with the samples under it");
  });
}
