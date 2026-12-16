import { type Page, type WebSocketRoute, expect, test } from "@playwright/test";
import { deployNext, hasReloaded, markPage, openControlled } from "../e2e/support/update.ts";
import { QUESTIONS, answerField, ask, lockQuestion, saveLine } from "./support/answer-page.ts";
import { type HostSocket, standInRoom } from "./support/host-socket.ts";
import { joinAs, joinTitle, keptSeat } from "./support/join-page.ts";
import { ROOMS } from "./support/room-page.ts";
import { NEWER, OLDER, ROOM_SOCKET, byeVersion, isLook, phoneContext, recordLoads, versionOf } from "./support/update.ts";

// The phone page /join and updates during a room (online PLAN ON-B5; SPEC B5 (a), (b); ARCHITECTURE §4 "Version (B5)",
// §7 "Service worker and updates"): the app's new version, which takes the /join tab's worker over, never reloads a phone
// with a question open and an answer typed in (it saves itself, Moni 2026-12-16); a page older than its room reloads
// exactly once, with `?v=` and the PIN, then joins — a second `bye version` shows "out of date" and never loops; a seated
// phone told `bye version` in the middle of a question does not reload; "Reload" by hand loads every time it is pressed;
// a page newer than its room speaks the room's version. The rooms are real (the local server) with a stand-in host; the versions the real room
// does not have are written by a route of the test.

test.skip(({ browserName }) => browserName !== "chromium", "Service workers are Chromium-only in Playwright");

const OUTDATED = "This page is out of date";

let room: { readonly pin: string; readonly host: HostSocket };

test.beforeEach(async ({ baseURL }) => {
  room = await standInRoom(ROOMS, new URL(baseURL ?? "").origin, "en");
});

test.afterEach(() => {
  room.host.close();
});

/**
 * Routes the page's sockets to the room: the first `look` of each of the first sockets is answered with a `bye version`
 * of the next version of `versions` and the socket closed, as a room of that version does; every other socket passes
 * through, and what the page sends on it is kept.
 */
async function roomOfVersion(page: Page, versions: readonly number[]): Promise<{ readonly tries: () => number; readonly passed: string[]; stopByes(): void }> {
  const state = { tries: 0, left: [...versions], passed: [] as string[] };
  await page.routeWebSocket(ROOM_SOCKET, (socket) => {
    state.tries += 1;
    const v = state.left.shift();
    if (v === undefined) {
      const server = socket.connectToServer();
      socket.onMessage((message) => {
        state.passed.push(String(message));
        server.send(message);
      });
      return;
    }
    socket.onMessage((message) => {
      if (!isLook(message)) return;
      socket.send(byeVersion(v));
      void socket.close({ code: 1000, reason: "bye" });
    });
  });
  return { tries: () => state.tries, passed: state.passed, stopByes: () => { state.left = []; } };
}

test("the app's update with a question open: the /join tab keeps its seat, its question and the answer typed and not sent", async ({ browser, baseURL }) => {
  test.setTimeout(60_000);
  const context = await phoneContext(browser, baseURL ?? "");
  try {
    const app = await context.newPage();
    await test.step("the phone has the app open, under its worker; /join opens in another tab, under the same worker", async () => {
      await openControlled(app);
    });
    const join = await context.newPage();
    await join.goto(`join/#${room.pin}`);
    expect(await join.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    await joinAs(join, "Owls", "duck");
    const seat = (await keptSeat(join))?.seat ?? 0;

    await test.step("a question is open and the team types an answer without pressing Save: it saves itself", async () => {
      await ask(room.host, join, QUESTIONS.open);
      await answerField(join).fill("George Bush");
      await expect(saveLine(join)).toHaveText("Saved. You can change it while the time runs.");
    });

    const loads = recordLoads(join);
    await markPage(join);
    await join.evaluate(() => {
      navigator.serviceWorker.addEventListener("controllerchange", () => { document.documentElement.dataset["e2eTakenOver"] = "1"; });
    });
    await test.step("a new version is deployed: the app tab takes it and reloads; its worker takes the /join tab too", async () => {
      await markPage(app);
      await deployNext(app);
      await expect.poll(() => hasReloaded(app), { timeout: 25_000 }).toBe(true);
      await expect(join.locator("html")).toHaveAttribute("data-e2e-taken-over", "1", { timeout: 10_000 });
    });

    await test.step("the /join tab did not reload: the question, the typed words and the seat are as they were", async () => {
      await join.waitForTimeout(2_000);
      expect(await hasReloaded(join)).toBe(false);
      expect(loads).toEqual([]);
      await expect(joinTitle(join)).toHaveText(QUESTIONS.open.text);
      await expect(answerField(join)).toHaveValue("George Bush");
      await expect(saveLine(join)).toHaveText("Saved. You can change it while the time runs.");
      expect((await keptSeat(join))?.seat).toBe(seat);
    });

    await test.step("the room holds the team's answer: the lock freezes it", async () => {
      expect((await lockQuestion(room.host, QUESTIONS.open))[seat]).toEqual({ type: "open", text: "George Bush" });
    });
  } finally {
    await context.close();
  }
});

test("an old page meets a newer room: it reloads once, with ?v= and the PIN kept, then joins the real room", async ({ browser, baseURL }) => {
  const context = await phoneContext(browser, baseURL ?? "");
  try {
    const page = await context.newPage();
    const line = await roomOfVersion(page, [NEWER]);
    const loads = recordLoads(page);
    await page.goto(`join/#${room.pin}`);
    await test.step("the room's `bye version` at the first look: one reload, to the same page with ?v= and the PIN", async () => {
      await expect.poll(() => loads.length).toBe(2);
      expect(loads[1]).toBe(new URL(`join/?v=${String(NEWER)}`, baseURL).href);
      expect(new URL(page.url()).hash).toBe(`#${room.pin}`);
    });
    await test.step("the reloaded page passes through to the real room and joins it", async () => {
      await joinAs(page, "Owls", "duck");
      expect(await room.host.next("seat")).toMatchObject({ name: "Owls", state: "in" });
      expect(line.tries()).toBe(2);
      expect(loads).toHaveLength(2);
    });
  } finally {
    await context.close();
  }
});

test("a second `bye version` after the reload shows that the page is out of date, and never reloads again", async ({ browser, baseURL }) => {
  const context = await phoneContext(browser, baseURL ?? "");
  try {
    const page = await context.newPage();
    // The second room is newer still: its reload would go to another address (`?v=` of that version), so only the
    // page's one-reload mark keeps it from loading again.
    const line = await roomOfVersion(page, [NEWER, NEWER + 1]);
    const loads = recordLoads(page);
    await page.goto(`join/#${room.pin}`);
    await test.step("one reload, then the second `bye`: out of date, no loop, no socket tried again", async () => {
      await expect(joinTitle(page)).toHaveText(OUTDATED, { timeout: 10_000 });
      expect(loads).toHaveLength(2);
      const tries = line.tries();
      await page.waitForTimeout(3_000);
      expect(loads).toHaveLength(2);
      expect(line.tries()).toBe(tries);
      await expect(joinTitle(page)).toHaveText(OUTDATED);
    });
    await test.step("Reload, by hand, loads the page once more; a room it speaks takes it in", async () => {
      line.stopByes();
      await page.getByRole("button", { name: "Reload" }).click();
      await joinAs(page, "Owls", "duck");
      expect(loads).toHaveLength(3);
    });
  } finally {
    await context.close();
  }
});

test("„Reload“ pressed again on a page still out of date loads it again, each time asking for the room's version", async ({ browser, baseURL }) => {
  const context = await phoneContext(browser, baseURL ?? "");
  try {
    const page = await context.newPage();
    // The automatic reload, then a room still newer at every load: the page stays out of date, the team presses twice.
    const line = await roomOfVersion(page, [NEWER, NEWER + 1, NEWER + 1, NEWER + 1]);
    const loads = recordLoads(page);
    await page.goto(`join/#${room.pin}`);
    await expect(joinTitle(page)).toHaveText(OUTDATED, { timeout: 10_000 });
    expect(loads).toHaveLength(2);
    for (const pressed of [1, 2]) {
      await page.getByRole("button", { name: "Reload" }).click();
      await expect.poll(() => loads.length).toBe(2 + pressed);
      await expect(joinTitle(page)).toHaveText(OUTDATED, { timeout: 10_000 });
      const url = new URL(loads.at(-1) ?? "");
      expect([url.searchParams.get("v"), new URL(page.url()).hash]).toEqual([String(NEWER + 1), `#${room.pin}`]);
    }
    expect(new Set(loads).size).toBe(loads.length);
    expect(line.tries()).toBe(4);
  } finally {
    await context.close();
  }
});

test("a seated phone told `bye version` in the middle of a question does not reload inside it", async ({ browser, baseURL }) => {
  const context = await phoneContext(browser, baseURL ?? "");
  try {
    const page = await context.newPage();
    const sockets: WebSocketRoute[] = [];
    await page.routeWebSocket(ROOM_SOCKET, (socket) => {
      socket.connectToServer();
      sockets.push(socket);
    });
    await page.goto(`join/#${room.pin}`);
    await joinAs(page, "Owls", "duck");
    await ask(room.host, page, QUESTIONS.open);
    await answerField(page).fill("George Bush");
    const loads = recordLoads(page);
    await test.step("the room says `bye version` (a version this page does not speak) and lets the socket go", async () => {
      sockets.at(-1)?.send(byeVersion(NEWER));
      await sockets.at(-1)?.close({ code: 1000, reason: "bye" });
    });
    await test.step("no reload: the page says it is out of date and keeps the seat for a reload by hand", async () => {
      await expect(joinTitle(page)).toHaveText(OUTDATED);
      await page.waitForTimeout(3_000);
      expect(loads).toEqual([]);
      expect((await keptSeat(page))?.pin).toBe(room.pin);
    });
  } finally {
    await context.close();
  }
});

test("a page newer than its room speaks the room's version, on a new socket, without a reload", async ({ browser, baseURL }) => {
  const context = await phoneContext(browser, baseURL ?? "");
  try {
    const page = await context.newPage();
    const line = await roomOfVersion(page, [OLDER]);
    const loads = recordLoads(page);
    await page.goto(`join/#${room.pin}`);
    await joinAs(page, "Owls", "duck");
    expect(await room.host.next("seat")).toMatchObject({ name: "Owls", state: "in" });
    expect(loads).toHaveLength(1);
    expect(line.tries()).toBe(2);
    const spoken = line.passed.map(versionOf).filter((v) => v !== undefined);
    expect(spoken.length).toBeGreaterThan(1);
    expect(spoken.filter((v) => v !== OLDER)).toEqual([]);
  } finally {
    await context.close();
  }
});
