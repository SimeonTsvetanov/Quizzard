import { expect, test } from "@playwright/test";
import { control } from "../e2e/support/quiz-ux.ts";
import { seenTips, showTips, tip } from "../e2e/support/tips.ts";
import { MARK_TEAMS, answerAndClose, open, startedRoom, toMarking } from "./support/marking.ts";
import { openTeamsScreen, playOnline } from "./support/room-page.ts";

// The wizard's two tips of a game played online (Moni 2026-12-17; miniapp screens/stage-tip.ts): on the teams screen,
// where "Play online" is offered, what it does; at the first answers to mark, what to do with them. Each shows once per
// device, after the stage's own first tip has gone, never two at once, and goes with the next move.

const PROMPT_Q1 = "Кой американски президент обяви „войната срещу тероризма“?";

test("a first online game: the tip at \"Play online\", then the tip at the first marking", async ({ page, baseURL }) => {
  test.setTimeout(90_000);
  await showTips(page.context());
  const { phones } = await startedRoom(page, new URL(baseURL ?? "").origin, MARK_TEAMS.slice(0, 2), "online-tips-bg");
  // The teams screen was passed on the way in: its tip was shown there (and the stage's own before it).
  expect(await seenTips(page)).toEqual(expect.arrayContaining(["stage", "online"]));
  await expect(tip(page, "online")).toHaveCount(0);
  await answerAndClose(page, phones, { q1: [open("Буш"), open("Клинтън")] });
  await toMarking(page, PROMPT_Q1);
  await expect(tip(page, "marking")).toHaveText("Mark each answer ✓ or ✗. One that is the same as the right answer already has ✓.");
  await expect(page.locator('[data-miniapp="quiz"] [data-tip]')).toHaveCount(1);
  // Escape closes it; the marking stays as it was.
  await page.keyboard.press("Escape");
  await expect(tip(page, "marking")).toHaveCount(0);
  await expect(control(page, "next")).toBeVisible();
  expect(await seenTips(page)).toEqual(expect.arrayContaining(["stage", "online", "marking"]));
});

test("the tip at \"Play online\" stands on the teams screen and goes with the tap", async ({ page }) => {
  await showTips(page.context());
  await openTeamsScreen(page);
  await expect(tip(page, "online")).toHaveText("Teams have phones? “Play online” sends them every question. They can change a round’s answers until you leave its questions.");
  await expect(tip(page, "stage")).toHaveCount(0);
  if (process.env["TIP_SHOT"] !== undefined) await page.screenshot({ path: process.env["TIP_SHOT"] });
  await playOnline(page).click();
  await expect(tip(page, "online")).toHaveCount(0);
});
