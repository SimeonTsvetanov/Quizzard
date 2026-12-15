import { join } from "node:path";
import { type Browser, type Locator, type Page, type WebSocketRoute, expect, test } from "@playwright/test";
import { PROTOCOL } from "../../miniapps/quiz/packages/online-core/src/index.ts";
import { type HostSocket, attachHost } from "../online/support/host-socket.ts";
import { type Phone, openPhone } from "../online/support/phone.ts";
import { joinTitle, openJoinPhone } from "../online/support/join-page.ts";
import { ROOMS } from "../online/support/room-page.ts";

// The real /join screens as the mock-ups show them (playwright.join-pictures.config.ts; never part of a suite run): a
// Bulgarian room opened by a stand-in host in Node (the host's page would open an English one for its quiz), a phone
// per scheme at 360 × 740 (P1 also at 320), each screen photographed under the mock-up's file name. P7 (the connection
// lost) is made by closing the page's socket and refusing it until the picture is taken (`routeWebSocket`).

const OUT = process.env["JOIN_PICTURES"] ?? join(import.meta.dirname, "../../test-results/join-pictures");
const SCHEMES = ["light", "dark"] as const;
const HEIGHT = 740;

/** The fields, by their Bulgarian labels. */
const pinField = (page: Page): Locator => page.getByLabel("ПИН", { exact: true });
const nameField = (page: Page): Locator => page.getByLabel("Име на отбора");

/** A Bulgarian room, opened as the host's page opens one, with a stand-in host attached. */
async function bulgarianRoom(origin: string): Promise<{ readonly pin: string; readonly host: HostSocket }> {
  const response = await fetch(`${ROOMS}/rooms`, { method: "POST", body: JSON.stringify({ v: PROTOCOL, lang: "bg" }), headers: { Origin: origin } });
  expect(response.status).toBe(201);
  const { pin, key } = (await response.json()) as { pin: string; key: string };
  return { pin, host: await attachHost(ROOMS, pin, key, origin) };
}

/** Other teams in the room, as in the mock-up of P2 (their heroes show as taken): stand-in phones in Node. */
async function otherTeams(pin: string, origin: string): Promise<Phone[]> {
  const teams = [["Умните глави", "wizard"], ["MonkY", "monkey"], ["MishiMaus", "rat"], ["Последните", "stichy"]] as const;
  return Promise.all(teams.map(async ([name, hero]) => {
    const phone = await openPhone(ROOMS, pin, origin);
    phone.send({ t: "look" });
    await phone.next("lobby");
    phone.send({ t: "join", name, hero });
    await phone.next("joined");
    return phone;
  }));
}

/** Writes the page's picture under the mock-up's name. */
async function shoot(page: Page, name: string): Promise<void> {
  await page.evaluate(() => Promise.all(document.getAnimations().filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished.catch(() => undefined))));
  await page.screenshot({ path: join(OUT, `${name}.png`) });
}

/** A phone in Bulgarian whose sockets can be cut (P7). */
async function bulgarianPhone(browser: Browser, baseURL: string, colorScheme: "light" | "dark", options: { readonly width?: number; readonly hash?: string } = {}): Promise<{ readonly page: Page; cut(): Promise<void>; close(): Promise<void> }> {
  const phone = await openJoinPhone(browser, baseURL, { colorScheme, locale: "bg-BG", height: HEIGHT, width: options.width ?? 360, hash: options.hash ?? "" });
  let isCut = false;
  const open: WebSocketRoute[] = [];
  await phone.page.routeWebSocket(/\/rooms\/\d{6}\/socket$/, (socket) => {
    if (isCut) {
      void socket.close({ code: 4000, reason: "cut" });
      return;
    }
    socket.connectToServer();
    open.push(socket);
  });
  // The route applies to sockets opened from now on: the page starts again under it.
  await phone.page.reload();
  return {
    page: phone.page,
    cut: async () => {
      isCut = true;
      await Promise.all(open.splice(0).map((socket) => socket.close({ code: 4000, reason: "cut" })));
    },
    close: () => phone.context.close(),
  };
}

for (const colorScheme of SCHEMES) {
  test(`the /join screens, ${colorScheme}`, async ({ browser, baseURL }) => {
    test.setTimeout(90_000);
    const origin = new URL(baseURL ?? "").origin;
    const room = await bulgarianRoom(origin);
    // The small phone of the mock-up: 320 × 568.
    const narrow = await openJoinPhone(browser, baseURL ?? "", { colorScheme, locale: "bg-BG", width: 320, height: 568 });
    await pinField(narrow.page).fill("482913");
    await pinField(narrow.page).blur();
    await shoot(narrow.page, `P1-phone320-${colorScheme}`);
    await narrow.context.close();

    const others = await otherTeams(room.pin, origin);
    const phone = await bulgarianPhone(browser, baseURL ?? "", colorScheme);
    try {
      await expect(pinField(phone.page)).toBeVisible();
      await pinField(phone.page).fill("482913");
      await pinField(phone.page).blur();
      await shoot(phone.page, `P1-phone360-${colorScheme}`);
      await pinField(phone.page).fill(room.pin === "482931" ? "482930" : "482931");
      await phone.page.getByRole("button", { name: "Влез", exact: true }).click();
      await expect(phone.page.getByRole("alert")).not.toBeEmpty();
      await shoot(phone.page, `P1b-phone360-${colorScheme}`);

      await pinField(phone.page).fill(room.pin);
      await phone.page.getByRole("button", { name: "Влез", exact: true }).click();
      await expect(nameField(phone.page)).toBeVisible();
      await nameField(phone.page).fill("Бирени детективи");
      await phone.page.locator('.join-hero:has([data-hero="duck"])').click();
      await expect(phone.page.locator(".join-hero .qh-still").first()).toBeVisible();
      await shoot(phone.page, `P2-phone360-${colorScheme}`);

      await phone.page.getByRole("button", { name: "Влез в играта" }).click();
      await expect(joinTitle(phone.page)).toHaveText("Вие сте в играта");
      await shoot(phone.page, `P3-phone360-${colorScheme}`);

      room.host.send({ t: "show", show: { at: "question", q: { id: "q3", no: 3, of: 12, text: "Коя е най-близката планета до Слънцето?", type: "choice", options: [{ id: "a", text: "Венера" }, { id: "b", text: "Меркурий" }] }, clock: { run: true, leftMs: 30_000 } } });
      await expect(phone.page.locator(".join-q-text")).toBeVisible();
      await phone.cut();
      await expect(phone.page.locator(".join-banner")).toBeVisible();
      await shoot(phone.page, `P7-phone360-${colorScheme}`);
    } finally {
      await phone.close();
    }

    const removed = await bulgarianPhone(browser, baseURL ?? "", colorScheme, { hash: `#${room.pin}` });
    try {
      await nameField(removed.page).fill("Нощни сови");
      await removed.page.getByRole("button", { name: "Влез в играта" }).click();
      await expect(joinTitle(removed.page)).not.toHaveText("Вашият отбор");
      const seat = await removed.page.evaluate(() => (JSON.parse(localStorage.getItem("quizzard:v1:join") ?? "null") as { seat: number } | null)?.seat ?? 0);
      room.host.send({ t: "seat", seat, remove: true });
      await expect(joinTitle(removed.page)).toHaveText("Водещият премахна отбора ви");
      await shoot(removed.page, `P8a-phone360-${colorScheme}`);
    } finally {
      await removed.close();
    }

    // The bear's team leaves, so the team of P8b can have it, as in the mock-up.
    others.at(-1)?.send({ t: "leave" });
    const ended = await bulgarianPhone(browser, baseURL ?? "", colorScheme, { hash: `#${room.pin}` });
    try {
      await nameField(ended.page).fill("Последните в класирането, първи на бара!");
      await ended.page.locator('.join-hero:has([data-hero="stichy"])').click();
      await ended.page.getByRole("button", { name: "Влез в играта" }).click();
      await expect(joinTitle(ended.page)).not.toHaveText("Вашият отбор");
      room.host.send({ t: "show", show: { at: "end" } });
      await expect(joinTitle(ended.page)).toHaveText("Играта свърши");
      room.host.send({ t: "close" });
      await expect(ended.page.getByText("Стаята е затворена", { exact: false })).toBeVisible();
      await shoot(ended.page, `P8b-phone360-${colorScheme}`);
    } finally {
      await ended.close();
      for (const other of others) other.close();
      room.host.close();
    }
  });
}
