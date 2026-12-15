import { expect, test } from "@playwright/test";
import { framesOf, recordSockets, roomSockets, type SocketLog } from "./support/sockets.ts";
import { ROOMS, openAudience, openTeamsScreen, playOnline, publishedCount, publishedOnline, recordPublishedGames, savedOnline } from "./support/room-page.ts";

// Play online, the host opens a room (docs/online/PLAN.md ON-05a; SPEC B1): the beta switch turned on by the address,
// "Play online" on the teams screen, a tap fetches the online host's own chunk and opens a room on the local room server
// (playwright.online.config.ts) — the saved game has its six-digit PIN and the key the room gave. The socket says
// `host { key }` and the room answers with its picture, so the game is online, in the lobby, with the link on; after a
// reload the same room is taken back over a new socket in the same way. Every socket is recorded from the moment it
// opens: the picture comes within milliseconds of the key, before any step could start waiting for it.

/** The host's frames and the room's on one socket, read as the protocol reads them. */
function exchange(log: SocketLog | undefined) {
  return { up: framesOf(log?.sent ?? [], "hostUp"), down: framesOf(log?.received ?? [], "hostDown") };
}

test("the switch on: 'Play online' opens a room, the room's picture puts the game online, and a reload takes the same room back", async ({ page, context }) => {
  await recordPublishedGames(context);
  const sockets = recordSockets(page);
  let pin = "";

  await test.step("the address turns the switch on; Play shows 'Play online' on the teams screen", async () => {
    await openTeamsScreen(page);
  });

  await test.step("a tap fetches the online host's chunk and opens a room: a six-digit PIN and the room's key are saved", async () => {
    const chunk = page.waitForResponse((response) => /\/assets\/miniapp-quiz-online-host-[\w-]+\.js$/.test(response.url()));
    await playOnline(page).click();
    expect((await chunk).ok()).toBe(true);
    await expect.poll(async () => (await savedOnline(page))?.pin, { timeout: 10_000 }).toMatch(/^\d{6}$/);
    pin = (await savedOnline(page))?.pin ?? "";
  });

  await test.step("the socket says `host { key }` with that key, and the room answers with its picture: the lobby", async () => {
    await expect.poll(() => exchange(roomSockets(sockets, pin)[0]).down.length, { timeout: 10_000 }).toBeGreaterThan(0);
    const [first] = roomSockets(sockets, pin);
    expect(first?.url).toBe(`${ROOMS.replace(/^http/, "ws")}/rooms/${pin}/socket`);
    const { up, down } = exchange(first);
    expect(up[0]?.message).toEqual({ t: "host", key: (await savedOnline(page))?.key });
    expect(down[0]?.message).toMatchObject({ t: "room", picture: { state: "lobby", seats: [] } });
  });

  // The game as the player publishes it to the audience window: the only place the link (never saved) shows.
  const audience = await openAudience(page);
  await test.step("the game is online, in the lobby, with the link on", async () => {
    await expect.poll(() => publishedOnline(audience), { timeout: 10_000 }).toMatchObject({ pin, phase: "lobby", link: "on" });
    expect(await savedOnline(page)).toMatchObject({ pin, phase: "lobby", lobby: [] });
  });

  let since = 0;
  await test.step("after a reload the same PIN and key are kept, a new socket says the key again and gets the picture", async () => {
    const before = await savedOnline(page);
    since = await publishedCount(audience);
    await page.reload();
    await expect.poll(() => roomSockets(sockets, pin).length, { timeout: 10_000 }).toBe(2);
    await expect.poll(() => exchange(roomSockets(sockets, pin)[1]).down.length, { timeout: 10_000 }).toBeGreaterThan(0);
    const { up, down } = exchange(roomSockets(sockets, pin)[1]);
    expect(up[0]?.message).toEqual({ t: "host", key: before?.key });
    expect(down[0]?.message).toMatchObject({ t: "room", picture: { state: "lobby" } });
    expect(await savedOnline(page)).toEqual(before);
  });

  await test.step("the room takes the host back: the game is online in the lobby with the link on again", async () => {
    await expect.poll(() => publishedOnline(audience, since), { timeout: 10_000 }).toMatchObject({ pin, phase: "lobby", link: "on" });
  });
});
