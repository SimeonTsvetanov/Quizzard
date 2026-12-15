import { expect, test } from "@playwright/test";
import { stage } from "../e2e/support/quiz-ux.ts";
import { MOVE_RELOAD_MS, TOOL_QUIET_MS, deployNext, hasReloaded, heldNote, isNothingWaiting, markPage, openControlled, soonNote, waitForWaiting } from "../e2e/support/update.ts";
import { openRoom } from "./support/join-page.ts";
import { savedOnline } from "./support/room-page.ts";
import { framesOf, recordSockets, roomSockets } from "./support/sockets.ts";
import { answeredRow, isHeld, leaveGame, lobbyView, playButton, recordHolds, seatStandIn, toOpenQuestion } from "./support/update.ts";

// The host with a room open and a new version of the site (online PLAN ON-B5; SPEC B5 (a); DECISIONS 2026-12-13/14/15
// on the self-update): the room holds the update (online `host/live.ts` `hold`, the shell's `holdUpdates`) besides the
// game's own busy mark, so nothing reloads the host — not in the lobby, not with a question open, not past a tool's quiet
// time, not across a move of the game. The room's socket, PIN and seats stay as they are. Leaving the game for the
// quiz's page ends the hold with the player; then the version goes in by the ordinary rules: Play carries it, and the
// game reopened in the new version takes the same room back, its team still seated. The quiet time is real time: the
// page's clock also drives the room's keep-alive and the player, which a faked clock would run out from under them.

test.skip(({ browserName }) => browserName !== "chromium", "Service workers are Chromium-only in Playwright");

test("a room open: a new version never reloads the host — lobby, a move, an open question, past the quiet time; leaving the game lets it in, and Play takes the same room back", async ({ page, context, baseURL }) => {
  test.setTimeout(150_000);
  await recordHolds(context);
  const sockets = recordSockets(page);
  await openControlled(page, "./#/quiz?online=on");
  const { pin } = await openRoom(page);
  const origin = new URL(baseURL ?? "").origin;
  const owls = await seatStandIn(origin, pin, { name: "Owls", hero: "duck" });
  const owlsAnswered = answeredRow(page).locator(".qp-answered-team").filter({ hasText: "Owls" });

  try {
    await test.step("the room's lobby, its team, under the worker; the room holds updates", async () => {
      await expect(lobbyView(page).locator(".qp-team .qp-team-field")).toHaveValue("Owls");
      expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
      expect(await isHeld(page)).toBe(true);
    });

    await test.step("a new version waits; the lobby left alone past a tool's quiet time: no reload", async () => {
      await markPage(page);
      await deployNext(page);
      await waitForWaiting(page);
      await page.waitForTimeout(TOOL_QUIET_MS + 2_000);
      expect(await hasReloaded(page)).toBe(false);
    });

    await test.step("a move of the game (Start, then the question): no reload", async () => {
      await toOpenQuestion(page);
      await page.waitForTimeout(MOVE_RELOAD_MS);
      expect(await hasReloaded(page)).toBe(false);
    });

    await test.step("the question left alone past a tool's quiet time: no reload", async () => {
      await page.waitForTimeout(TOOL_QUIET_MS + 2_000);
      expect(await hasReloaded(page)).toBe(false);
      expect(await isHeld(page)).toBe(true);
    });

    await test.step("the same room: one socket all along, the same PIN, the team's answer reaches the stage", async () => {
      owls.phone.send({ t: "answer", q: "q1", n: 1, given: { type: "open", text: "Seine" } });
      await expect(owlsAnswered).toHaveAttribute("data-answered", "");
      expect(roomSockets(sockets, pin)).toHaveLength(1);
      expect((await savedOnline(page))?.pin).toBe(pin);
    });

    await test.step("leaving the game ends the hold; the version waits by the ordinary rules (the quiz's page: in a moment)", async () => {
      await leaveGame(page);
      await expect.poll(() => isHeld(page)).toBe(false);
      await expect(soonNote(page)).toBeVisible();
      await expect(heldNote(page)).toHaveCount(0);
      expect(await hasReloaded(page)).toBe(false);
    });

    await test.step("Play carries it: the game opens in the new version and takes the same room back, its team seated", async () => {
      // Right after a game Chromium may hold "skip waiting" while the worker in control still has work (pwa-update-tools.spec.ts).
      await page.waitForTimeout(2_000);
      const tappedAt = Date.now();
      await playButton(page).click({ delay: 120 });
      await expect.poll(() => hasReloaded(page), { timeout: 20_000, intervals: [50] }).toBe(true);
      expect(Date.now() - tappedAt).toBeLessThan(MOVE_RELOAD_MS);
      await expect.poll(() => isNothingWaiting(page)).toBe(true);
      await expect(owlsAnswered).toHaveAttribute("data-answered", "", { timeout: 15_000 });
      expect((await savedOnline(page))?.pin).toBe(pin);
      // The room's whole picture on the new page's socket (the recorder hears the frames a moment after the page).
      const pictureSeats = () => framesOf(roomSockets(sockets, pin)[1]?.received ?? [], "hostDown").flatMap((frame) => (frame.message.t === "room" ? frame.message.picture.seats.map((seat) => seat.name) : []));
      await expect.poll(pictureSeats, { timeout: 10_000 }).toContain("Owls");
      expect(roomSockets(sockets, pin)).toHaveLength(2);
      await expect(stage(page)).toBeVisible();
      expect(await isHeld(page)).toBe(true);
    });
  } finally {
    owls.phone.close();
  }
});
