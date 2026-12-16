import { expect, test } from "@playwright/test";
import { stage } from "../e2e/support/quiz-ux.ts";
import { openTeamsScreen, playOnline } from "./support/room-page.ts";

// The note under "Play online" on an upright phone (screen H1b). Found on the live site, 2026-12-16: there the row of
// buttons is a column, the note's basis of 100 % was a height, and the note went into a second column, cut by the
// screen's edge. It must stand under the button, whole, and the buttons keep the list's width.

test("on an upright phone the offline note stands under the button, inside the screen, and the buttons keep their width", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const page = await context.newPage();
  await openTeamsScreen(page);
  const button = playOnline(page);
  const before = await button.boundingBox();
  await context.setOffline(true);
  const note = stage(page).locator('[data-online-note="offline"]');
  await expect(note).toBeVisible();
  const [box, held] = [await button.boundingBox(), await note.boundingBox()];
  if (!before || !box || !held) throw new Error("the button and its note are drawn");
  expect(box.width, "the button is as wide as before the note").toBeCloseTo(before.width, 0);
  expect(held.y, "the note is under the button").toBeGreaterThanOrEqual(box.y + box.height);
  expect(held.x, "the note starts inside the screen").toBeGreaterThanOrEqual(0);
  expect(held.x + held.width, "the note ends inside the screen").toBeLessThanOrEqual(390);
  expect(held.width, "the note is as wide as the button").toBeCloseTo(box.width, 0);
  await context.close();
});
