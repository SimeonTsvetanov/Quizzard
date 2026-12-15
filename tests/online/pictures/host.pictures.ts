import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { type Browser, type Page, expect, test } from "@playwright/test";
import { control, stage } from "../../e2e/support/quiz-ux.ts";
import { BG_QUIZ, BG_QUIZ_ID, PAPER_TEAMS, type SeatedPhone, answer, joinPhone, openRoom, toQuestion } from "../support/host.ts";
import { openTeamsScreen, playOnline } from "../support/room-page.ts";

// The host's screens of "Play online" (H1–H6 of docs/online/screens/README.md) in Bulgarian, desktop 1280×800 and phone
// 390×844, light and dark, at device scale 2 — as the screens on paper are shot (docs/online/screens/shoot.mjs).

const OUT = process.env["ONLINE_PICTURES_DIR"] ?? join(process.cwd(), "test-results", "online-pictures");
const DEVICES = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } } as const;
const THEMES = ["light", "dark"] as const;
const ROOM_SOCKET = /\/rooms\/\d{6}\/socket$/;

type Device = keyof typeof DEVICES;
type Theme = (typeof THEMES)[number];

/** A new page of the device and theme. */
async function pageOf(browser: Browser, device: Device, theme: Theme): Promise<Page> {
  const context = await browser.newContext({ viewport: DEVICES[device], deviceScaleFactor: 2, colorScheme: theme, reducedMotion: "reduce", ...(device === "phone" ? { isMobile: true, hasTouch: true } : {}) });
  return context.newPage();
}

/** Writes one picture, after the focus ring and any moving part are gone. */
async function shoot(page: Page, id: string, device: Device, theme: Theme): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, `${id}-${device}-${theme}.png`), animations: "disabled", caret: "hide" });
}

/** Takes the focus off the stage, as the screens on paper have none. */
async function blur(page: Page): Promise<void> {
  await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
}

for (const device of Object.keys(DEVICES) as Device[]) {
  for (const theme of THEMES) {
    test(`H1, H1b, H1c · ${device} ${theme}`, async ({ browser }) => {
      const page = await pageOf(browser, device, theme);
      await openTeamsScreen(page, BG_QUIZ);
      await blur(page);
      await shoot(page, "H1", device, theme);
      await page.context().setOffline(true);
      await expect(stage(page).locator('[data-online-note="offline"]')).toBeVisible();
      await shoot(page, "H1b", device, theme);
      await page.context().setOffline(false);
      await expect(stage(page).locator("[data-online-note]")).toHaveCount(0);
      await page.route(/\/rooms$/, (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "full" }) }));
      await playOnline(page).click();
      await expect(stage(page).locator('[data-online-note="full"]')).toBeVisible();
      await blur(page);
      await shoot(page, "H1c", device, theme);
      await page.context().close();
    });

    test(`H2a–H6 · ${device} ${theme}`, async ({ browser, baseURL }) => {
      test.setTimeout(90_000);
      const page = await pageOf(browser, device, theme);
      const room: { cut: (() => void) | null } = { cut: null };
      let isCut = false;
      await page.routeWebSocket(ROOM_SOCKET, (socket) => {
        if (isCut) {
          void socket.close({ code: 1011 });
          return;
        }
        const server = socket.connectToServer();
        room.cut = () => { void server.close(); void socket.close({ code: 1011 }); };
      });
      await openTeamsScreen(page, BG_QUIZ);
      const pin = await openRoom(page, BG_QUIZ_ID);
      await blur(page);
      await shoot(page, "H2a", device, theme);
      const origin = new URL(baseURL ?? "").origin;
      const phones: SeatedPhone[] = [];
      try {
        for (const team of PAPER_TEAMS) phones.push(await joinPhone(origin, pin, team));
        await expect(stage(page).locator('[data-view="lobby"] .qh-figure')).toHaveCount(PAPER_TEAMS.length);
        await blur(page);
        await shoot(page, "H2b", device, theme);
        await control(page, "exit").click();
        await expect(page.getByRole("alertdialog")).toBeVisible();
        await shoot(page, "H2c", device, theme);
        await page.getByRole("alertdialog").getByRole("button", { name: "Отказ" }).click();
        await control(page, "next").click();
        await toQuestion(page);
        for (const index of [0, 2, 4]) { const seated = phones[index]; if (seated) answer(seated, "q1", "Буш"); }
        await expect(stage(page).locator(".qp-answered-team[data-answered]")).toHaveCount(3);
        await blur(page);
        await shoot(page, "H3", device, theme);
        for (const index of [1, 3]) { const seated = phones[index]; if (seated) answer(seated, "q1", "Обама"); }
        await expect(control(page, "next")).toHaveAccessibleName("Затвори въпроса");
        await blur(page);
        await shoot(page, "H3b", device, theme);
        isCut = true;
        room.cut?.();
        await expect(page.getByRole("alertdialog")).toBeVisible({ timeout: 15_000 });
        await shoot(page, "H6", device, theme);
      } finally {
        for (const seated of phones) seated.phone.close();
        await page.context().close();
      }
    });
  }
}
