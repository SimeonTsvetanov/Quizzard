import { expect, test } from "@playwright/test";
import { openPhone } from "./support/phone.ts";
import { ROOMS, openTeamsScreen, playOnline, savedOnline } from "./support/room-page.ts";
import { framesOf, recordSockets, roomSockets } from "./support/sockets.ts";

// A phone joins the host's room (docs/online/ARCHITECTURE.md §6 step 2; PLAN ON-05a): with the room open in the page, a
// stand-in phone in Node (support/phone.ts — the phone page is ON-06) looks at the room and joins it with a team name
// and a hero. The room seats it and tells the host, whose saved game has the team in its lobby; after a reload of the
// page the room's picture brings the seat back and the lobby still has it.

test("a phone looks and joins: the host's lobby has its team, and keeps it over a reload", async ({ page, baseURL }) => {
  const sockets = recordSockets(page);
  await openTeamsScreen(page);
  await playOnline(page).click();
  await expect.poll(async () => (await savedOnline(page))?.pin, { timeout: 10_000 }).toMatch(/^\d{6}$/);
  const pin = (await savedOnline(page))?.pin ?? "";
  await expect.poll(() => framesOf(roomSockets(sockets, pin)[0]?.received ?? [], "hostDown").length, { timeout: 10_000 }).toBeGreaterThan(0);

  const phone = await openPhone(ROOMS, pin, new URL(baseURL ?? "").origin);
  try {
    await test.step("the phone looks: a room in its lobby, no hero taken yet", async () => {
      phone.send({ t: "look" });
      expect(await phone.next("lobby")).toMatchObject({ lang: "en", state: "lobby", taken: [] });
    });

    await test.step("the phone joins as Owls with the duck: it is seated, and the host's lobby has the team", async () => {
      phone.send({ t: "join", name: "Owls", hero: "duck" });
      const joined = await phone.next("joined");
      expect(joined.seat).toBe(1);
      expect(joined.token).not.toBe("");
      await expect.poll(async () => (await savedOnline(page))?.lobby, { timeout: 10_000 }).toEqual([{ seat: 1, name: "Owls", hero: "duck" }]);
      const told = framesOf(roomSockets(sockets, pin)[0]?.received ?? [], "hostDown").map((frame) => frame.message);
      expect(told).toContainEqual({ t: "seat", seat: 1, name: "Owls", hero: "duck", state: "in" });
    });

    await test.step("after a reload the room's picture has the seat and the lobby still has the team", async () => {
      await page.reload();
      await expect.poll(() => framesOf(roomSockets(sockets, pin)[1]?.received ?? [], "hostDown").length, { timeout: 10_000 }).toBeGreaterThan(0);
      const [picture] = framesOf(roomSockets(sockets, pin)[1]?.received ?? [], "hostDown");
      expect(picture?.message).toMatchObject({ t: "room", picture: { state: "lobby", seats: [{ seat: 1, name: "Owls", hero: "duck", state: "in" }] } });
      await expect.poll(async () => (await savedOnline(page))?.lobby, { timeout: 10_000 }).toEqual([{ seat: 1, name: "Owls", hero: "duck" }]);
    });
  } finally {
    phone.close();
  }
});
