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

// Moni's window on the live site, 2026-12-16: about 1830 × 1900 (an upright desktop window), four teams — the note
// under the button ran past the stage's lower edge and was cut.
test("in a large upright window with four teams the whole note is on the stage", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1830, height: 1900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  await openTeamsScreen(page);
  const add = stage(page).locator("[data-add-team]");
  while ((await stage(page).locator(".qp-team-field").count()) < 4) await add.click();
  await context.setOffline(true);
  const note = stage(page).locator('[data-online-note="offline"]');
  await expect(note).toBeVisible();
  // The list scrolls inside the stage: what counts is the part of the note its scroller shows.
  const cut = async (): Promise<number> => note.evaluate((element) => {
    let box: Element | null = element.parentElement;
    while (box !== null && !["auto", "scroll"].includes(getComputedStyle(box).overflowY)) box = box.parentElement;
    const [held, frame] = [element.getBoundingClientRect(), (box ?? document.documentElement).getBoundingClientRect()];
    return Math.max(0, Math.round(held.bottom - frame.bottom), Math.round(frame.top - held.top));
  });
  // One px is the scroller's own rounding of where it stops.
  await expect.poll(cut, { message: "px of the note outside what its scroller shows" }).toBeLessThanOrEqual(1);
  // At the list's end its "more below" fade is gone, so nothing lies over the note's last line.
  await expect(stage(page).locator(".qp-teams-box")).not.toHaveAttribute("data-more");
  await page.screenshot({ path: test.info().outputPath("upright-window.png") });
  await context.close();
});

// Moni on the live site before the room was deployed, 2026-12-16: his laptop was connected, the room server did not
// answer, and the note said "No internet". A connected device is told the room could not be reached.
test("a connected device whose request gets no answer is told the room could not be reached, not 'No internet'", async ({ page }) => {
  await openTeamsScreen(page);
  await page.route(/\/rooms$/, (route) => route.abort("failed"));
  await playOnline(page).click();
  const note = stage(page).locator("[data-online-note]");
  await expect(note).toHaveAttribute("data-online-note", "unreachable");
  await expect(note).toHaveText("The room could not be reached. Check the internet connection and try again, or play with points by hand.");
  await expect(playOnline(page)).not.toHaveAttribute("aria-disabled", "true");
});
