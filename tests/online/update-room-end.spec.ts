import { type Page, expect, test } from "@playwright/test";
import { control, view } from "../e2e/support/quiz-ux.ts";
import { TOOL_QUIET_MS, deployNext, hasReloaded, heldNote, isNothingWaiting, markPage, openControlled, soonNote, waitForWaiting } from "../e2e/support/update.ts";
import { openRoom } from "./support/join-page.ts";
import { savedOnline } from "./support/room-page.ts";
import { framesOf, recordSockets, roomSockets } from "./support/sockets.ts";
import { type SeatedStandIn, isHeld, leaveGame, recordHolds, routeRoom, seatStandIn, toOpenQuestion } from "./support/update.ts";

// The update hold ends with the room (online PLAN ON-B5; SPEC B5 (a)): after "Go on with points by hand" (the room lost,
// the game goes on on this device: online `host/sync.ts` lets the room and the hold go at once) and after the quiz's end
// (the final screen tells the room `end`). Until the host leaves the game the version still waits — a played quiz is
// never a moment for it (the game's busy mark, DECISIONS 2026-12-14) — and once the host is on the quiz's page it goes in
// by the ordinary rules: the note says "in a moment", never "once you are done here", and the page left alone takes it
// after a tool's quiet time, at the same address.

test.skip(({ browserName }) => browserName !== "chromium", "Service workers are Chromium-only in Playwright");

/** Opens a room under the worker with one stand-in team seated, and opens the first question. */
async function roomWithQuestion(page: Page, baseURL: string | undefined): Promise<{ readonly pin: string; readonly owls: SeatedStandIn }> {
  await openControlled(page, "./#/quiz?online=on");
  const { pin } = await openRoom(page);
  const owls = await seatStandIn(new URL(baseURL ?? "").origin, pin, { name: "Owls", hero: "duck" });
  await expect(view(page, "lobby").locator(".qp-team .qp-team-field")).toHaveValue("Owls");
  await toOpenQuestion(page);
  expect(await isHeld(page)).toBe(true);
  return { pin, owls };
}

/** Deploys a new version while the game is on and waits until it waits. */
async function newVersionWaits(page: Page): Promise<void> {
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
}

/** Still in the game: a tool's quiet time and more pass without a reload. */
async function noReloadInGame(page: Page): Promise<void> {
  await page.waitForTimeout(TOOL_QUIET_MS + 2_000);
  expect(await hasReloaded(page)).toBe(false);
}

/** Leaves the game: the hold is gone and the quiz's page, left alone, takes the version after a tool's quiet time. */
async function leaveAndExpectQuietReload(page: Page): Promise<void> {
  await leaveGame(page);
  const leftAt = Date.now();
  expect(await isHeld(page)).toBe(false);
  await expect(soonNote(page)).toBeVisible();
  await expect(heldNote(page)).toHaveCount(0);
  await expect.poll(() => hasReloaded(page), { timeout: 40_000 }).toBe(true);
  expect(Date.now() - leftAt).toBeGreaterThan(TOOL_QUIET_MS - 1_000);
  await expect.poll(() => isNothingWaiting(page)).toBe(true);
  await expect(page.locator('[data-miniapp="quiz"] [data-play-quiz]')).toBeVisible();
}

test("after points by hand the hold ends at once; the version waits for the end of the game, then goes in by the ordinary rules", async ({ page, context, baseURL }) => {
  test.setTimeout(150_000);
  await recordHolds(context);
  const line = await routeRoom(page);
  const { owls } = await roomWithQuestion(page, baseURL);
  try {
    await newVersionWaits(page);
    await test.step("the room is lost; „Go on with points by hand“: the game is no longer online and the hold ends in the game", async () => {
      line.cut();
      const banner = page.getByRole("alertdialog").filter({ hasText: "The connection to the room was lost" });
      await expect(banner).toBeVisible({ timeout: 15_000 });
      expect(await isHeld(page)).toBe(true);
      await banner.getByRole("button", { name: "Go on with points by hand" }).click();
      await expect.poll(async () => (await savedOnline(page)) === null).toBe(true);
      await expect.poll(() => isHeld(page)).toBe(false);
    });
    await test.step("not before the game is left: past a tool's quiet time in the game, no reload", async () => {
      await noReloadInGame(page);
    });
    await test.step("the game left: the quiz's page takes it after its quiet time", async () => {
      await leaveAndExpectQuietReload(page);
    });
  } finally {
    owls.phone.close();
  }
});

test("after the quiz's end (the room told `end`) the version waits on the final screen, and goes in once the host leaves it", async ({ page, context, baseURL }) => {
  test.setTimeout(150_000);
  await recordHolds(context);
  const sockets = recordSockets(page);
  const { pin, owls } = await roomWithQuestion(page, baseURL);
  try {
    await test.step("the quiz is played to its final screen; the room hears `end`", async () => {
      await expect(async () => {
        if (!(await view(page, "final").isVisible())) await control(page, "next").click();
        await expect(view(page, "final")).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: 30_000 });
      const sent = () => roomSockets(sockets, pin).flatMap((log) => framesOf(log.sent, "hostUp")).map((frame) => frame.message.t);
      await expect.poll(sent).toContain("end");
    });
    await newVersionWaits(page);
    await test.step("not before the game is left: past a tool's quiet time on the final screen, no reload", async () => {
      await noReloadInGame(page);
    });
    await test.step("the game left: the hold is gone, and the quiz's page takes it after its quiet time", async () => {
      await leaveAndExpectQuietReload(page);
    });
  } finally {
    owls.phone.close();
  }
});
