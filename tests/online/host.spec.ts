import { type Page, expect, test } from "@playwright/test";
import { encodeQr, qrPathData } from "../../packages/core/src/qr/index.ts";
import { control, stage } from "../e2e/support/quiz-ux.ts";
import { type SeatedPhone, answer, axeFindings, joinPhone, openRoom, toQuestion } from "./support/host.ts";
import { openTeamsScreen, savedOnline } from "./support/room-page.ts";
import { framesOf, recordSockets, roomSockets } from "./support/sockets.ts";

// The host's lobby and stage (docs/online/PLAN.md ON-05b; SPEC O1–O3, O5, O8, B6, B7; screens H2a–H3b, H6), one game
// from the room's opening to its loss — one room, because the room server lets five rooms a minute be opened
// (services/rooms/wrangler.jsonc) and the suite is run several times in a row. The lobby shows the room's PIN in two
// groups and a QR code of the join address (the modules online-core's encoder gives); Start waits for a team; three
// stand-in phones arrive with names and heroes; a rename and a removal reach the room (the removed phone hears `bye
// removed`); Start plays exactly the teams left. On the question a team's hero lights up once its phone answered,
// never what it wrote; "Close the round" (its only question) once all did locks the room's question and moves on. Then the room stops
// answering: the banner after a few seconds, and "Go on with points by hand" leaves a plain team game with the same
// teams and points, and no socket is tried again.

const ROOM_SOCKET = /\/rooms\/\d{6}\/socket$/;
const GAME_KEY = "quizzard-quiz:v1:game.online-open";

/** The saved game's team names and points, and whether it is still online. */
function savedGame(page: Page): Promise<{ readonly teams: readonly string[]; readonly scores: unknown; readonly isOnline: boolean }> {
  return page.evaluate((key) => {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    const read = (name: string): unknown => (typeof saved === "object" && saved !== null ? Reflect.get(saved, name) : undefined);
    const teams = read("teams");
    return {
      teams: Array.isArray(teams) ? teams.map((team: unknown) => String(typeof team === "object" && team !== null ? Reflect.get(team, "name") : "")) : [],
      scores: read("scores") ?? null,
      isOnline: read("online") !== undefined,
    };
  }, GAME_KEY);
}

test("the host's room: lobby, rename and removal, Start, who has answered, Close the round, and points by hand", async ({ page, baseURL }) => {
  test.setTimeout(90_000);
  // The room's socket passes through the test, which can cut it and refuse every try after.
  const room: { cut: (() => void) | null; isCut: boolean; tries: number } = { cut: null, isCut: false, tries: 0 };
  await page.routeWebSocket(ROOM_SOCKET, (socket) => {
    room.tries += 1;
    if (room.isCut) {
      void socket.close({ code: 1011, reason: "e2e: the room is gone" });
      return;
    }
    const server = socket.connectToServer();
    room.cut = () => {
      void server.close();
      void socket.close({ code: 1011, reason: "e2e: the room is gone" });
    };
  });
  const sockets = recordSockets(page);
  await openTeamsScreen(page);
  const pin = await openRoom(page);
  const sent = () => framesOf(roomSockets(sockets, pin).flatMap((log) => log.sent), "hostUp").map((frame) => frame.message);
  const lobby = stage(page).locator('[data-view="lobby"]');
  const origin = new URL(baseURL ?? "").origin;
  const phones: SeatedPhone[] = [];

  try {
    await test.step("the lobby shows the room's PIN in two groups, the address and a QR code of the join address", async () => {
      await expect(lobby.locator(".qp-lobby-pin > [aria-hidden]")).toHaveText(`${pin.slice(0, 3)} ${pin.slice(3)}`);
      await expect(lobby.locator(".qp-lobby-address")).toHaveText(`${new URL(origin).host}/join`);
      const encoded = encodeQr(`${origin}/join#${pin}`);
      if (!encoded.ok) throw new Error(encoded.error.message);
      await expect(lobby.locator(".qp-lobby-qr-code path")).toHaveAttribute("d", qrPathData(encoded.value));
      await expect(lobby.getByRole("img", { name: /join/i })).toBeVisible();
    });

    await test.step("Start waits for a team and says why; the empty lobby passes axe", async () => {
      await expect(control(page, "next")).toHaveAccessibleName("Start");
      await expect(control(page, "next")).toHaveAttribute("aria-disabled", "true");
      await expect(control(page, "next")).toHaveAccessibleDescription(/once one team is in/i);
      expect(await axeFindings(page)).toEqual([]);
    });

    await test.step("three phones join: each row has its name and hero, Start is on, and the lobby passes axe", async () => {
      for (const team of [{ name: "Owls", hero: "duck" }, { name: "Cats", hero: "wizard" }, { name: "Dogs", hero: "monkey" }]) phones.push(await joinPhone(origin, pin, team));
      const fields = lobby.locator(".qp-team .qp-team-field");
      await expect(fields).toHaveCount(3);
      await expect(fields.nth(0)).toHaveValue("Owls");
      await expect(fields.nth(1)).toHaveValue("Cats");
      await expect(fields.nth(2)).toHaveValue("Dogs");
      await expect(lobby.locator(".qp-team .qh-figure")).toHaveCount(3);
      await expect(control(page, "next")).not.toHaveAttribute("aria-disabled", "true");
      expect(await axeFindings(page)).toEqual([]);
    });

    await test.step("a rename reaches the room as the seat's new name", async () => {
      const field = lobby.getByRole("textbox", { name: "Name of team 2" });
      await field.fill("Lions");
      await field.press("Enter");
      await expect.poll(sent).toContainEqual(expect.objectContaining({ t: "seat", seat: phones[1]?.seat, name: "Lions" }));
    });

    await test.step("a removal asks first (Cancel has the focus), takes the row out and tells the phone `bye removed`", async () => {
      await lobby.getByRole("button", { name: "Remove Owls" }).click();
      const dialog = page.getByRole("alertdialog");
      await expect(dialog).toContainText("Owls");
      await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
      await dialog.getByRole("button", { name: "Remove", exact: true }).click();
      await expect(lobby.locator(".qp-team")).toHaveCount(2);
      expect(await phones[0]?.phone.next("bye")).toMatchObject({ why: "removed" });
    });

    await test.step("Start plays exactly the teams left, and no default team", async () => {
      await control(page, "next").click();
      await expect(lobby).toBeHidden();
      await expect.poll(async () => (await savedGame(page)).teams).toEqual(["Lions", "Dogs"]);
    });

    const [, lions, dogs] = phones;
    if (lions === undefined || dogs === undefined) throw new Error("three phones");
    const row = stage(page).locator("[data-answered-row]");
    const team = (name: string) => row.locator(".qp-answered-team").filter({ hasText: name });

    await test.step("on the question Lions answers: its hero is lit, Dogs' is not, and the main button is the usual one", async () => {
      await toQuestion(page);
      answer(lions, "q1", "Seine");
      await expect(team("Lions")).toHaveAttribute("data-answered", "");
      await expect(team("Dogs")).not.toHaveAttribute("data-answered", "");
      await expect(row.locator(".qp-answered-count")).toContainText("1");
      await expect(row).not.toContainText("Seine");
      await expect(control(page, "next")).toHaveAccessibleName("Next");
      expect(await axeFindings(page)).toEqual([]);
    });

    await test.step("Dogs answers: all have, and the main button reads Close the round, as this is its only question", async () => {
      answer(dogs, "q1", "Thames");
      await expect(team("Dogs")).toHaveAttribute("data-answered", "");
      await expect(control(page, "next")).toHaveAccessibleName("Close the round");
      await expect(page.locator("[data-round-note]")).toHaveText("Teams can still change their answers until you close the round.");
    });

    await test.step("a tap locks the question in the room and the game moves on", async () => {
      await control(page, "next").click();
      await expect.poll(sent).toContainEqual(expect.objectContaining({ t: "lock", q: "q1" }));
      await expect(row).toBeHidden();
      await expect.poll(async () => (await savedOnline(page))?.phase).toMatch(/^(play|revealed)$/);
    });

    const before = await savedGame(page);
    const banner = page.getByRole("alertdialog").filter({ hasText: "The connection to the room was lost" });

    await test.step("the room stops answering: no banner at once, the banner after the grace (Wait has the focus)", async () => {
      room.isCut = true;
      room.cut?.();
      await page.waitForTimeout(1_500);
      await expect(banner).toBeHidden();
      await expect(banner).toBeVisible({ timeout: 10_000 });
      await expect(banner.getByRole("button", { name: "Wait" })).toBeFocused();
      expect(await axeFindings(page)).toEqual([]);
    });

    await test.step("points by hand: a plain team game with the same teams and points", async () => {
      await banner.getByRole("button", { name: "Go on with points by hand" }).click();
      await expect(banner).toBeHidden();
      await expect.poll(() => savedGame(page)).toEqual({ ...before, isOnline: false });
    });

    await test.step("and no socket is tried again", async () => {
      const tried = room.tries;
      // Longer than the longest wait between tries the link had reached (reconnectDelay, about 8 s after the grace).
      await page.waitForTimeout(10_000);
      expect(room.tries).toBe(tried);
    });
  } finally {
    for (const seated of phones) seated.phone.close();
  }
});
