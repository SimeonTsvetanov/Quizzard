import { type Page, type WebSocket, expect, test } from "@playwright/test";
import { putInLibrary } from "../e2e/support/quiz-db.ts";
import { root, stage } from "../e2e/support/quiz-ux.ts";

// Play online, the host opens a room (docs/online/PLAN.md ON-05a; SPEC B1): the beta switch turned on by the address, "Play
// online" on the teams screen, a tap opens a room on the local room server (playwright.online.config.ts) — the saved game
// has its six-digit PIN — and after a reload the same room is taken back over a new socket that hears the room's picture.

/** The room server's socket origin, as the e2e build has it (playwright.online.config.ts). */
const ROOMS_WS = `ws://localhost:${process.env["E2E_ROOMS_PORT"] ?? "8787"}`;
const QUIZ_ID = "online-open";
const QUIZ = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: QUIZ_ID, name: "Room night", createdAt: "2026-12-15T10:00:00.000Z", updatedAt: "2026-12-15T10:00:00.000Z", language: "en", settings: { teams: 2 },
    rounds: [{
      id: "r1", kind: "standard", name: "r1", manualAdvance: true, defaults: { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "open" },
      questions: [{ id: "q1", kind: "text", prompt: "Which river flows through Paris?", answer: { type: "open", text: "The Seine" } }],
    }],
  },
};

const shown = (page: Page) => stage(page).locator(".qp-view");

/** The PIN of the saved game of the quiz, if it is online. */
const savedPin = (page: Page): Promise<string | null> => page.evaluate((key) => {
  const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
  if (typeof saved !== "object" || saved === null || !("online" in saved)) return null;
  const online: unknown = saved.online;
  return typeof online === "object" && online !== null && "pin" in online && typeof online.pin === "string" ? online.pin : null;
}, `quizzard-quiz:v1:game.${QUIZ_ID}`);

/** The next socket to the room of the saved game. */
const roomSocket = (page: Page, pin: () => string | null): Promise<WebSocket> =>
  page.waitForEvent("websocket", { predicate: (each) => each.url().endsWith(`/rooms/${pin() ?? ""}/socket`) });

test("the switch on: 'Play online' opens a room, its PIN is saved, and a reload takes the same room back", async ({ page }) => {
  let pin: string | null = null;

  await test.step("the address turns the switch on; Play shows 'Play online' on the teams screen", async () => {
    await page.goto("./#/quiz?online=on");
    await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
    await putInLibrary(page, [QUIZ]);
    await page.reload();
    await root(page).locator(".quiz-card button").first().click();
    await root(page).locator("[data-play-quiz]").click();
    await expect(shown(page)).toHaveAttribute("data-view", "title");
    await page.keyboard.press("Space");
    await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
    await expect(page.locator("[data-play-online]")).toBeVisible();
  });

  await test.step("a tap opens a room: the saved game has a six-digit PIN and a socket goes to the room", async () => {
    const opened = page.waitForEvent("websocket", { predicate: (each) => /\/rooms\/\d{6}\/socket$/.test(each.url()) });
    await page.locator("[data-play-online]").click();
    await expect.poll(() => savedPin(page), { timeout: 10_000 }).toMatch(/^\d{6}$/);
    pin = await savedPin(page);
    expect((await opened).url()).toBe(`${ROOMS_WS}/rooms/${pin ?? ""}/socket`);
  });

  const room: { socket: WebSocket | null } = { socket: null };
  await test.step("after a reload the same PIN is kept and a new socket goes to the same room", async () => {
    const back = roomSocket(page, () => pin);
    await page.reload();
    room.socket = await back;
    expect(await savedPin(page)).toBe(pin);
  });

  await test.step("the room takes the host back: its picture comes on the new socket", async () => {
    if (room.socket === null) throw new Error("no socket after the reload");
    await room.socket.waitForEvent("framereceived", { timeout: 10_000 });
  });
});
