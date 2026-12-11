// The audience window over a reload of the host's page (C-02 of the 2026-12-11 audit, package P2): the room's window
// never shows an old slide as if it were live. The reloaded host finds the window again and takes it over; while
// the host is away the window says it waits; when the host's window is closed for good it says so.
import { pathToFileURL } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { control, openQuiz, panel, play, root, stage, view } from "./support/quiz-ux.ts";

test.skip(({ isMobile }) => isMobile, "the audience window is a wide screen's tool");

const notice = (page: Page) => page.locator('.qp-player[data-role="audience"] .qp-notice');

test("in the app: a reloaded host takes its audience window over again; the window waits while the host is away", async ({ page, context }) => {
  await play(page);
  const opened = context.waitForEvent("page");
  await page.keyboard.press("KeyM");
  await page.locator('[data-dialog="menu"] [data-menu="audience"]').click();
  const audience = await opened;
  await expect(view(audience, "title")).toBeVisible();
  await expect(panel(page).locator("[data-host-link]")).toHaveText("Audience window is open");
  await panel(page).locator('[data-control="next"]').click();
  await expect(view(audience, "teams-view")).toBeVisible();

  await page.reload();
  // Back in the panel with the same window: the room sees the game, and the host's moves reach it.
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).locator("[data-host-link]")).toHaveText("Audience window is open");
  await expect(view(audience, "teams-view")).toBeVisible();
  await panel(page).locator('[data-control="next"]').click();
  await expect(view(audience, "rules")).toBeVisible();
  // Keys pressed in the room's window drive the reloaded host again.
  await audience.keyboard.press("ArrowLeft");
  await expect(panel(page).locator('[data-card="now"] [data-view="teams-view"]')).toBeVisible();

  // The host leaves the page (not closed): the window says it waits, and shows no slide.
  await page.goto("about:blank");
  await expect(notice(audience)).toHaveText("Waiting for the host…");
  await expect(stage(audience)).toHaveCount(0);
  await page.goBack();
  await expect(root(page)).toBeVisible();
  await expect(view(audience, "teams-view")).toBeVisible();
  await expect(panel(page)).toBeVisible();

  // The host's window closed for good: the room's window says so.
  await page.close();
  await expect(notice(audience)).toHaveText("The host window was closed. You can close this window.");
});

test("in the exported file: the same window comes back after a reload; closed by hand, the host is told", async ({ page, browser }, testInfo) => {
  await openQuiz(page);
  const download = page.waitForEvent("download");
  await root(page).locator("[data-export]").click();
  const path = testInfo.outputPath("Pub night.html");
  await (await download).saveAs(path);

  const context = await browser.newContext({ offline: true, viewport: { width: 1280, height: 720 } });
  const host = await context.newPage();
  await host.goto(pathToFileURL(path).href);
  const opened = context.waitForEvent("page");
  await control(host, "audience").click();
  const audience = await opened;
  await expect(view(audience, "title")).toBeVisible();
  await control(host, "next").click();
  await expect(view(audience, "teams-view")).toBeVisible();

  await host.reload();
  await expect(panel(host)).toBeVisible();
  await expect(view(audience, "teams-view")).toBeVisible();
  await control(host, "next").click();
  await expect(view(audience, "rules")).toBeVisible();

  await audience.close();
  await expect(panel(host)).toHaveCount(0);
  await expect(host.getByRole("status").filter({ hasText: "The audience window was closed" })).toBeVisible();
  await expect(view(host, "rules")).toBeVisible();
  await context.close();
});
