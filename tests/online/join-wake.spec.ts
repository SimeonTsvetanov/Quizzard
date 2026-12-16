import { expect, test } from "@playwright/test";
import { WAKE_WAIT_MS } from "../../miniapps/quiz/packages/online/src/link/transport.ts";
import { QUESTIONS, showQuestion } from "./support/answer-page.ts";
import { type HostSocket, standInRoom } from "./support/host-socket.ts";
import { joinAs, joinTitle, openJoinPhone, routePhone, showPage } from "./support/join-page.ts";
import { ROOMS } from "./support/room-page.ts";

// A phone that wakes (SPEC O8; the review of /join, 2026-12-16): a team locks its phone between questions and its socket
// dies quietly — the room lets it go, the phone hears nothing and is told nothing. Unlocked, the page checks the socket
// at once (link `wake`: a ping, WAKE_WAIT_MS for an answer, then a new socket and `back`), so the question the quizmaster
// opened meanwhile is on the screen within seconds — not at the next keep-alive (a ping every 25 s, 10 s for its pong).
// A real room (the local server), a stand-in host, the page's socket through a route of the test, and the page told it
// is hidden and shown as a browser tells a locked phone's page.

let room: { readonly pin: string; readonly host: HostSocket };

test.beforeEach(async ({ baseURL }) => {
  room = await standInRoom(ROOMS, new URL(baseURL ?? "").origin, "en");
});

test.afterEach(() => {
  room.host.close();
});

test("unlocked after its socket died quietly, the phone shows the question opened meanwhile within seconds", async ({ browser, baseURL }) => {
  const phone = await openJoinPhone(browser, baseURL ?? "", { hash: `#${room.pin}` });
  try {
    const line = await routePhone(phone.page);
    await phone.page.reload();
    await joinAs(phone.page, "Owls", "duck");

    await test.step("the phone is locked, its socket dies quietly, the quizmaster opens a question", async () => {
      await showPage(phone.page, false);
      await line.silence();
      showQuestion(room.host, QUESTIONS.open);
      await phone.page.waitForTimeout(1_000);
      await expect(joinTitle(phone.page)).toHaveText("You're in the game");
    });

    await test.step("unlocked: the question is on the screen after the wake's ping went unanswered, on a new socket", async () => {
      const shownAt = Date.now();
      await showPage(phone.page, true);
      await expect(joinTitle(phone.page)).toHaveText(QUESTIONS.open.text, { timeout: WAKE_WAIT_MS + 2_000 });
      expect(Date.now() - shownAt).toBeLessThan(WAKE_WAIT_MS + 2_000);
      expect(line.tries()).toBe(2);
      await expect(phone.page.locator(".join-banner")).toBeHidden();
    });
  } finally {
    await phone.context.close();
  }
});

test("unlocked with its socket alive, the phone keeps it: no new socket, no banner", async ({ browser, baseURL }) => {
  const phone = await openJoinPhone(browser, baseURL ?? "", { hash: `#${room.pin}` });
  try {
    const line = await routePhone(phone.page);
    await phone.page.reload();
    await joinAs(phone.page, "Owls", "duck");
    await showPage(phone.page, false);
    await showPage(phone.page, true);
    await phone.page.waitForTimeout(WAKE_WAIT_MS + 1_000);
    expect(line.tries()).toBe(1);
    await expect(phone.page.locator(".join-banner")).toBeHidden();
    showQuestion(room.host, QUESTIONS.open);
    await expect(joinTitle(phone.page)).toHaveText(QUESTIONS.open.text);
  } finally {
    await phone.context.close();
  }
});
