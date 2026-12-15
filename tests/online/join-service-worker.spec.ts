import { expect, test } from "@playwright/test";
import { deployNext, hasReloaded, markPage, openControlled } from "../e2e/support/update.ts";
import { joinAs, joinTitle, openRoom } from "./support/join-page.ts";

// The app's service worker and a /join tab (online ARCHITECTURE §7 "Service worker and updates", risk 6 of PLAN ON-06a).
// The worker's scope is the whole site, so a phone that has used Quizmage has /join under it: the page is fetched from the
// network (navigations are NetworkOnly; nothing of /join is precached, `pnpm size` checks it) and registers no worker of
// its own. An update of the app goes in by itself when no other tab of the APP answers (tab-presence.ts) — /join does not
// answer, so the new worker takes the /join tab too (`controllerchange`). Nothing in the page listens to that: it stays,
// with its room. The next deploy is the preview's seam (app/vite.config.ts `previewNextDeploy`, as pwa-update.spec.ts).

test.skip(({ browserName }) => browserName !== "chromium", "Service workers are Chromium-only in Playwright");

test("a fresh phone: /join registers no service worker", async ({ page }) => {
  await page.goto("join/");
  await expect(joinTitle(page)).toHaveText("Join the game");
  await page.waitForLoadState("networkidle");
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
});

test("the app's update takes the /join tab's worker over, and the page in its room does not reload", async ({ page, context, browser, baseURL }) => {
  test.setTimeout(60_000);
  const host = await browser.newPage();
  const room = await openRoom(host);
  await test.step("the phone has the app open, under its worker; /join opens in another tab, under the same worker", async () => {
    await openControlled(page);
  });
  const join = await context.newPage();
  await join.goto(`join/#${room.pin}`);
  const navigations: string[] = [];
  join.on("framenavigated", (frame) => { if (frame === join.mainFrame()) navigations.push(frame.url()); });
  await test.step("the /join tab is controlled by the app's worker and has none of its own", async () => {
    expect(await join.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(new URL("service-worker.js", baseURL).href);
    expect(await join.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map((found) => found.scope))).toEqual([baseURL]);
  });
  await joinAs(join, "Owls", "duck");
  await markPage(join);
  await join.evaluate(() => {
    navigator.serviceWorker.addEventListener("controllerchange", () => { document.documentElement.dataset["e2eTakenOver"] = "1"; });
  });

  await test.step("a new version is deployed: the app takes it and reloads; the new worker takes the /join tab too", async () => {
    await markPage(page);
    await deployNext(page);
    await expect.poll(() => hasReloaded(page), { timeout: 25_000 }).toBe(true);
    await expect(join.locator("html")).toHaveAttribute("data-e2e-taken-over", "1", { timeout: 10_000 });
  });

  await test.step("the /join tab did not reload, and is still in its room", async () => {
    await join.waitForTimeout(2_000);
    expect(await hasReloaded(join)).toBe(false);
    expect(navigations).toEqual([]);
    await expect(joinTitle(join)).toHaveText("You're in the game");
    await expect(join.locator(".join-banner")).toBeHidden();
  });
  await host.close();
});
