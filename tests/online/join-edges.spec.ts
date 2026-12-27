import { type Page, expect, test } from "@playwright/test";
import { QUESTIONS, answerPhone, ask, lockQuestion, saveLine } from "./support/answer-page.ts";
import { type HostSocket, standInRoom } from "./support/host-socket.ts";
import { joinAs, joinTitle, keptSeat, nameField, openJoinPhone, pinField, primaryButton, routePhone } from "./support/join-page.ts";
import { ROOMS } from "./support/room-page.ts";

// The edges of /join in a real browser (the review of the phone page, 2026-12-16): its chunks failing on a pub's Wi-Fi
// (the page's own loading line, the texts and the heroes' figures fetched again), "Join another game" for the second
// room of an evening, a pasted PIN with words before it, "Join the game" while the connection is down, and the Golden
// pyramid's window while the connection is lost. Real rooms (the local server) with stand-in hosts.

let room: { readonly pin: string; readonly host: HostSocket };

test.beforeEach(async ({ baseURL }) => {
  room = await standInRoom(ROOMS, new URL(baseURL ?? "").origin, "en");
});

test.afterEach(() => {
  room.host.close();
});

/**
 * Fails every request for a chunk of the page, as a pub's Wi-Fi drops them, until {@link letThrough} is called.
 * @param page - the phone
 * @param url - the chunk's address
 */
async function failChunk(page: Page, url: RegExp): Promise<{ readonly failed: () => number; letThrough(): void }> {
  const state = { failed: 0, isOpen: false };
  await page.route(url, async (route) => {
    if (state.isOpen) {
      await route.continue();
      return;
    }
    state.failed += 1;
    await route.abort("internetdisconnected");
  });
  return { failed: () => state.failed, letThrough: () => { state.isOpen = true; } };
}

test("the texts' chunk fails: the page says it is loading, fetches it again and draws itself", async ({ browser, baseURL }) => {
  const phone = await openJoinPhone(browser, baseURL ?? "");
  try {
    const chunk = await failChunk(phone.page, /\/join\/assets\/en-[\w-]+\.js$/);
    await phone.page.reload();
    await expect(phone.page.locator(".join-loading")).toHaveText("Quizmage…");
    await expect.poll(chunk.failed).toBeGreaterThan(1);
    await expect(phone.page.locator(".join-loading")).toHaveText("Quizmage…");
    chunk.letThrough();
    await expect(joinTitle(phone.page)).toHaveText("Join the game", { timeout: 20_000 });
    await expect(phone.page.locator(".join-loading")).toHaveCount(0);
  } finally {
    await phone.context.close();
  }
});

test("the heroes' chunk fails: the picker shows their names, and their figures once a try gets through", async ({ browser, baseURL }) => {
  const phone = await openJoinPhone(browser, baseURL ?? "", { hash: `#${room.pin}` });
  try {
    const chunk = await failChunk(phone.page, /\/join\/assets\/stills-[\w-]+\.js$/);
    await phone.page.reload();
    await expect(joinTitle(phone.page)).toHaveText("Your team");
    await expect.poll(chunk.failed).toBeGreaterThan(1);
    await expect(phone.page.locator(".join-hero-name").first()).toHaveText("Quizmage");
    await expect(phone.page.locator(".join-hero .qh-figure")).toHaveCount(0);
    chunk.letThrough();
    await expect(phone.page.locator(".join-hero .qh-figure").first()).toBeVisible({ timeout: 20_000 });
  } finally {
    await phone.context.close();
  }
});

test("„Join another game“ after the game is over: the PIN screen, the seat forgotten, and the next room joined", async ({ browser, baseURL }) => {
  const next = await standInRoom(ROOMS, new URL(baseURL ?? "").origin, "en");
  const phone = await openJoinPhone(browser, baseURL ?? "", { hash: `#${room.pin}` });
  try {
    await joinAs(phone.page, "Owls", "duck");
    room.host.send({ t: "show", show: { at: "end" } });
    await expect(joinTitle(phone.page)).toHaveText("The game is over");
    await phone.page.getByRole("button", { name: "Join another game" }).click();
    await expect(joinTitle(phone.page)).toHaveText("Join the game");
    await expect(pinField(phone.page)).toHaveValue("");
    expect(new URL(phone.page.url()).hash).toBe("");
    expect(await keptSeat(phone.page)).toBeNull();
    await pinField(phone.page).fill(next.pin);
    await pinField(phone.page).press("Enter");
    await joinAs(phone.page, "Owls", "duck");
    expect((await keptSeat(phone.page))?.pin).toBe(next.pin);
  } finally {
    next.host.close();
    await phone.context.close();
  }
});

test("a seat kept for one room, and the QR code of another: the address's PIN wins", async ({ browser, baseURL }) => {
  const next = await standInRoom(ROOMS, new URL(baseURL ?? "").origin, "en");
  const phone = await openJoinPhone(browser, baseURL ?? "", { hash: `#${room.pin}` });
  try {
    await joinAs(phone.page, "Owls", "duck");
    await phone.page.goto(`join/#${next.pin}`);
    await phone.page.reload();
    await expect(joinTitle(phone.page)).toHaveText("Your team");
    await expect(phone.page.locator(".join-kicker")).toHaveText(`Room ${next.pin.slice(0, 3)} ${next.pin.slice(3)}`);
    // The seat of the game before is let go only once the new room seats the team (DECISIONS 2026-12-27).
    expect((await keptSeat(phone.page))?.pin).toBe(room.pin);
    await joinAs(phone.page, "Owls", "duck");
    expect((await keptSeat(phone.page))?.pin).toBe(next.pin);
  } finally {
    next.host.close();
    await phone.context.close();
  }
});

test("a PIN pasted with words before it is read whole", async ({ browser, baseURL }) => {
  const phone = await openJoinPhone(browser, baseURL ?? "");
  try {
    await pinField(phone.page).focus();
    await phone.page.keyboard.insertText(`PIN: ${room.pin.slice(0, 3)} ${room.pin.slice(3)}`);
    await expect(pinField(phone.page)).toHaveValue(`${room.pin.slice(0, 3)} ${room.pin.slice(3)}`);
    await pinField(phone.page).press("Enter");
    await expect(joinTitle(phone.page)).toHaveText("Your team");
  } finally {
    await phone.context.close();
  }
});

test("„Join the game“ while the connection is down: the team screen says so, and the team joins once it is back", async ({ browser, baseURL }) => {
  const phone = await openJoinPhone(browser, baseURL ?? "", { hash: `#${room.pin}` });
  try {
    const line = await routePhone(phone.page);
    await phone.page.reload();
    await expect(joinTitle(phone.page)).toHaveText("Your team");
    await nameField(phone.page).fill("Owls");
    await line.cut();
    await expect(phone.page.getByText("No connection to the room. Check your internet — we keep trying.")).toBeVisible();
    await expect(primaryButton(phone.page)).toHaveAttribute("aria-busy", "true");
    await primaryButton(phone.page).click();
    line.restore();
    await expect(joinTitle(phone.page)).toHaveText("You're in the game", { timeout: 20_000 });
    expect(await room.host.next("seat")).toMatchObject({ name: "Owls", state: "in" });
  } finally {
    await phone.context.close();
  }
});

test("the Golden pyramid's window while the connection is lost: it keeps the words, says so, and they reach the room", async ({ browser, baseURL }) => {
  const phone = await answerPhone(browser, baseURL ?? "", { pin: room.pin, name: "Owls", hero: "duck" });
  try {
    await ask(room.host, phone.page, QUESTIONS.list);
    await phone.page.locator(".join-pyramid-field").click();
    const window = phone.page.locator("dialog[open]");
    const inputs = window.locator(".join-entry-input");
    await inputs.nth(0).fill("Colossus");
    await phone.cut();
    await expect(window.getByText("The connection dropped. We send your answers when it is back.")).toBeVisible();
    await inputs.nth(1).fill("Lighthouse");
    await window.getByRole("button", { name: "Done" }).click();
    await expect(window).toHaveCount(0);
    await expect(phone.page.locator(".join-pyramid-field")).toHaveText("Colossus, Lighthouse");
    phone.restore();
    await expect(phone.page.locator(".join-banner")).toBeHidden({ timeout: 20_000 });
    await expect(saveLine(phone.page)).toHaveText("Saved. You can change them while the time runs.");
    expect((await lockQuestion(room.host, QUESTIONS.list))[phone.seat]).toEqual({ type: "list", items: ["Colossus", "Lighthouse", "", ""] });
  } finally {
    await phone.context.close();
  }
});
