import { type Page, expect, test } from "@playwright/test";
import { attachHost } from "./support/host-socket.ts";
import { type OpenRoom, heroButton, joinAs, joinTitle, keptSeat, nameField, openJoinPhone, openRoom, pinField } from "./support/join-page.ts";
import { ROOMS, savedOnline } from "./support/room-page.ts";

// The phone page /join with the real local room and the host's page (online PLAN ON-06a; SPEC O2, O8): the PIN typed by
// hand — a wrong one first (P1b) — or brought by the room's QR code, the team's name and hero, the team in the host's
// saved lobby; a second phone sees the first one's hero taken; a reload of the phone keeps its seat; the host removes
// the team (P8a). The host's lobby cannot remove a team yet (ON-05b): a stand-in host in Node does (support/host-socket.ts).
// One room for the file (the local room server lets one address open 5 rooms a minute): the tests run in order, each
// with heroes of its own, and the removal last — the stand-in host takes the room over from the host's page.

test.describe.configure({ mode: "serial" });

let host: Page;
let room: OpenRoom;

test.beforeAll(async ({ browser }) => {
  host = await browser.newPage();
  room = await openRoom(host);
});

test.afterAll(async () => {
  await host.close();
});

/** The team of this name in the host's saved lobby, polled until it is there. */
async function expectInHostLobby(name: string, hero: string): Promise<void> {
  await expect.poll(async () => (await savedOnline(host))?.lobby.filter((team) => team.name === name).map((team) => team.hero), { timeout: 10_000 }).toEqual([hero]);
}

test("a PIN typed by hand: a wrong one says so, the right one leads to the team, and the host's lobby gets it", async ({ browser, baseURL }) => {
  const phone = await openJoinPhone(browser, baseURL ?? "");
  try {
    await expect(joinTitle(phone.page)).toHaveText("Join the game");
    const wrong = room.pin === "000000" ? "000001" : "000000";
    await pinField(phone.page).fill(wrong);
    await phone.page.getByRole("button", { name: "Join", exact: true }).click();
    await expect(phone.page.getByRole("alert")).toHaveText("There is no room with this PIN. Check the digits on the big screen.");
    await pinField(phone.page).fill(`${room.pin.slice(0, 3)} ${room.pin.slice(3)}`);
    await expect(phone.page.getByText("There is no room with this PIN.")).toBeHidden();
    await pinField(phone.page).press("Enter");
    await expect(phone.page).toHaveURL(new RegExp(`/join/#${room.pin}$`));
    await joinAs(phone.page, "Owls", "duck");
    await expectInHostLobby("Owls", "duck");
  } finally {
    await phone.context.close();
  }
});

test("the QR code's PIN, a second phone that sees the hero taken, and a reload that keeps the seat", async ({ browser, baseURL }) => {
  const first = await openJoinPhone(browser, baseURL ?? "", { hash: `#${room.pin}` });
  const second = await openJoinPhone(browser, baseURL ?? "", { hash: `#${room.pin}` });
  try {
    await test.step("the PIN after # goes straight to the team screen", async () => {
      await expect(joinTitle(first.page)).toHaveText("Your team");
      await expect(first.page.locator(".join-kicker")).toHaveText(`Room ${room.pin.slice(0, 3)} ${room.pin.slice(3)}`);
    });

    await test.step("the first phone joins with the unicorn; the second one, picking, sees it taken", async () => {
      await expect(heroButton(second.page, "unicorn")).toBeEnabled();
      await joinAs(first.page, "Lions", "unicorn");
      await expect(heroButton(second.page, "unicorn")).toBeDisabled({ timeout: 10_000 });
      await expect(heroButton(second.page, "unicorn")).toHaveAccessibleName("Horny — taken");
      await joinAs(second.page, "Bears", "alien");
      await expectInHostLobby("Lions", "unicorn");
      await expectInHostLobby("Bears", "alien");
    });

    await test.step("a reload of the first phone comes back to its seat: no second team", async () => {
      const seat = (await keptSeat(first.page))?.seat;
      const teams = (await savedOnline(host))?.lobby.length;
      await first.page.reload();
      await expect(joinTitle(first.page)).toHaveText("You're in the game");
      await expect(first.page.locator(".join-team")).toHaveText("Lions");
      expect((await keptSeat(first.page))?.seat).toBe(seat);
      await expectInHostLobby("Lions", "unicorn");
      expect((await savedOnline(host))?.lobby.length).toBe(teams);
    });
  } finally {
    await first.context.close();
    await second.context.close();
  }
});

test("the host removes the team: the phone says so, forgets the seat, and may join again as a new team", async ({ browser, baseURL }) => {
  const phone = await openJoinPhone(browser, baseURL ?? "", { hash: `#${room.pin}` });
  const stand = await attachHost(ROOMS, room.pin, room.key, new URL(baseURL ?? "").origin);
  try {
    await joinAs(phone.page, "Wolves", "stichy");
    const seat = (await keptSeat(phone.page))?.seat ?? 0;
    stand.send({ t: "seat", seat, remove: true });
    await expect(joinTitle(phone.page)).toHaveText("The quizmaster removed your team");
    expect(await keptSeat(phone.page)).toBeNull();
    await phone.page.getByRole("button", { name: "Join again" }).click();
    await expect(joinTitle(phone.page)).toHaveText("Your team");
    await expect(nameField(phone.page)).toHaveValue("Wolves");
    await phone.page.getByRole("button", { name: "Join the game" }).click();
    await expect(joinTitle(phone.page)).toHaveText("You're in the game");
    expect((await keptSeat(phone.page))?.seat).toBeGreaterThan(seat);
  } finally {
    stand.close();
    await phone.context.close();
  }
});
