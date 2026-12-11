import { expect, test } from "@playwright/test";
import { openQuiz, root } from "./support/quiz-ux.ts";
import { seenTips, showTips, tip } from "./support/tips.ts";

// The wizard's tips as a new phone user meets them (code review 2026-12-11): a phone opens a round as the list until a
// view is chosen (audit 2026-12-11, B-06), so the first delete — from a row's More — is where the Undo tip shows.
// quiz-tips.spec.ts runs every tip in the cards.

test.use({ viewport: { width: 390, height: 844 } });
test.beforeEach(async ({ context }) => { await showTips(context); });

test("in the list: the quiz's TV tip, then the first delete from a row says what Undo is for and the next one does not", async ({ page }) => {
  await openQuiz(page);
  await expect(tip(page, "tv")).toHaveText("On a TV? After “Play”: Menu → “Open audience window”.");
  await tip(page, "tv").getByRole("button", { name: "Close the tip" }).click();
  await root(page).locator('[data-focus="round:r1"]').click();
  await expect(root(page).locator('[data-view-mode="list"]')).toHaveAttribute("aria-pressed", "true");
  const rows = root(page).locator(".quiz-qrow");
  const count = await rows.count();
  const deleteFirst = async (): Promise<void> => {
    await rows.nth(0).locator("[data-more]").click();
    await root(page).locator("[data-sheet] [data-delete]").click();
  };
  await deleteFirst();
  await expect(rows).toHaveCount(count - 1);
  await expect(page.locator("[data-toasts]")).toContainText("Question 1 deleted. Deleted by mistake? Press “Undo”.");
  await deleteFirst();
  await expect(rows).toHaveCount(count - 2);
  await expect(page.locator("[data-toasts]")).toContainText("Question 1 deleted");
  await expect(page.locator("[data-toasts]")).not.toContainText("by mistake");
  expect(await seenTips(page)).toEqual(["library", "tv", "undo"]);
});
