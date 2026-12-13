import { expect, test, type Page } from "@playwright/test";
import { app } from "../../app.config.ts";
import { putInLibrary } from "./support/quiz-db.ts";

// Updates go in by themselves at a safe moment (Moni 2026-12-13, DECISIONS 2026-12-13; the rule: app/src/update-moment.ts):
// on Home with nothing open once it is left alone (or untouched since the start), never in a tool the person touched,
// never while a quiz is played; there the Reload note waits. After an update: "Updated to …" with What's new, no dialog.
// "Check for updates" needs one tap: a pinned note while it checks and downloads, then the new version goes in.
// After the code review (DECISIONS 2026-12-13): never by itself while a window is open, not even untouched, and only in
// the app's only open tab (skip waiting hands every tab to the new worker, whose chunks replace the old ones).
// The next deploy is the preview seam in app/vite.config.ts (a changed worker; `e2e-slow-install` slows its install).

test.skip(({ browserName }) => browserName !== "chromium", "Service workers are Chromium-only in Playwright");

/** Opens the app and reloads once so the service worker controls the page; nothing is touched. */
async function openControlled(page: Page, path = "./"): Promise<void> {
  await page.goto(path);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
}

/** Marks this page load: the mark is gone once the page has reloaded. */
const markPage = (page: Page): Promise<void> => page.evaluate(() => { (window as unknown as { e2eMark?: boolean }).e2eMark = true; });
const hasReloaded = (page: Page): Promise<boolean> =>
  page.evaluate(() => (window as unknown as { e2eMark?: boolean }).e2eMark !== true).catch(() => false);

/** Deploys a new worker and asks the browser to look for it now, without waiting for it (it may go in at once). */
async function deployNext(page: Page, cookies: Record<string, string> = {}): Promise<void> {
  const url = page.url();
  await page.context().addCookies([{ name: "e2e-next-deploy", value: String(Date.now()), url }, ...Object.entries(cookies).map(([name, value]) => ({ name, value, url }))]);
  await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
}

/** Waits until the new worker is installed and waiting (the page hears of it a moment later). */
async function waitForWaiting(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting != null), { timeout: 15_000 }).toBe(true);
}

/** Pretends the person saw an older version last: after the next load the "Updated to …" note is due. */
const seenOlderVersion = (page: Page): Promise<void> => page.evaluate(() => { localStorage.setItem("quizzard:v1:last-seen-version", JSON.stringify("0.0.1")); });

const reloadNote = (page: Page) => page.locator(".toast").filter({ hasText: "New version available" });
const updatedNote = (page: Page) => page.locator(".toast").filter({ hasText: `Updated to ${app.version}` });

test("found on Home before any touch: it goes in by itself, then 'Updated to …' with What's new — and no dialog", async ({ page }) => {
  await openControlled(page);
  await seenOlderVersion(page);
  await markPage(page);
  await deployNext(page);
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true);
  await expect(updatedNote(page)).toBeVisible();
  await expect(page.locator('dialog[data-dialog="whats-new"]')).toHaveCount(0);
  await updatedNote(page).getByRole("button", { name: "What's new" }).click();
  await expect(page.locator('dialog[data-dialog="whats-new"][open]')).toBeVisible();
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting == null)).toBe(true);
});

test("found on an untouched start with a sheet open by its link: no reload while it is open; closed, Home takes it", async ({ page }) => {
  await openControlled(page, "./#help");
  const help = page.locator('dialog[data-dialog="help"][open]');
  await expect(help).toBeVisible();
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await expect(reloadNote(page)).toBeVisible();
  await page.waitForTimeout(6_500); // longer than Home's quiet time
  expect(await hasReloaded(page)).toBe(false);
  await expect(help).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(help).toHaveCount(0);
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true);
});

test("found on Home right after a touch: the Reload note, then it goes in once Home is left alone a few seconds", async ({ page }) => {
  await openControlled(page);
  await markPage(page);
  await page.keyboard.press("Shift"); // a touch (a key): the app is in use
  await deployNext(page);
  await expect(reloadNote(page)).toBeVisible();
  const seenAt = Date.now();
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true);
  expect(Date.now() - seenAt).toBeGreaterThan(1_000); // it waited for the quiet time, not at once
});

/** Writes a line in the Answer sheet: the tool is in use. */
async function useAnswerSheet(page: Page): Promise<void> {
  await openControlled(page, "./#/sheet");
  const first = page.locator('[data-miniapp="sheet"] .sheet-answer').first();
  await first.click();
  await page.keyboard.type("Paris");
  const pad = page.locator('[data-miniapp="sheet"] dialog.sheet-pad');
  if (await pad.isVisible()) await pad.locator("[data-pad-done]").click();
}

/** Opens a quiz in the quiz maker: the tool is in use. */
async function useQuizEditor(page: Page): Promise<void> {
  await openControlled(page, "./#/quiz");
  const root = page.locator('[data-miniapp="quiz"]');
  await expect(root.getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [QUIZ]);
  await page.reload();
  await root.locator(".quiz-card button").first().click();
  await expect(root.locator("[data-play-quiz]")).toBeVisible();
}

// The Answer sheet keeps the app busy while its game has anything in it (no update offer in the middle of a game), so
// there not even the note shows; the quiz maker is not busy: the note shows, and still nothing reloads by itself.
for (const [name, use, isNoteShown] of [["the Answer sheet with text", useAnswerSheet, false], ["the quiz maker", useQuizEditor, true]] as const) {
  test(`found inside ${name}: no reload there${isNoteShown ? ", the Reload note" : ""}; back on Home it goes in`, async ({ page }) => {
    await use(page);
    await markPage(page);
    await deployNext(page);
    await waitForWaiting(page);
    if (isNoteShown) await expect(reloadNote(page)).toBeVisible();
    await page.waitForTimeout(6_500); // longer than Home's quiet time: a tool never reloads by itself
    expect(await hasReloaded(page)).toBe(false);
    if (!isNoteShown) await expect(reloadNote(page)).toHaveCount(0);
    await page.locator("[data-home-link]").click();
    await expect(page.locator("[data-view=home]")).toBeVisible();
    await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true);
  });
}

const DEFAULTS = { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "open" };
const QUIZ = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: "update-night", name: "Update night", createdAt: "2026-12-13T10:00:00.000Z", updatedAt: "2026-12-13T10:00:00.000Z", language: "en", settings: { teams: 2 },
    rounds: [{ id: "r1", kind: "standard", name: "Rivers", manualAdvance: true, defaults: DEFAULTS, questions: [
      { id: "q1", kind: "text", prompt: "Which river flows through Paris?", answer: { type: "open", text: "The Seine" } },
    ] }],
  },
};

test("found while a quiz is played: nothing at all until the game ends, then the note, and Home takes it", async ({ page }) => {
  await useQuizEditor(page);
  await page.locator('[data-miniapp="quiz"] [data-play-quiz]').click();
  await expect(page.locator('.qp-stage[data-stage="live"] .qp-view')).toHaveAttribute("data-view", "title");
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await page.waitForTimeout(6_500);
  expect(await hasReloaded(page)).toBe(false);
  await expect(reloadNote(page)).toHaveCount(0);
  await page.goBack(); // on the title Back leaves the game at once
  await expect(page.locator(".qp-stage")).toHaveCount(0);
  await expect(reloadNote(page)).toBeVisible();
  expect(await hasReloaded(page)).toBe(false);
  await page.locator("[data-home-link]").click();
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true);
});

/** Taps Menu → Check for updates. */
async function checkForUpdates(page: Page): Promise<void> {
  await page.click("[data-menu-open]");
  await page.locator('dialog[data-menu] [data-action="update"]').click();
}

test("two tabs — one untouched on Home, one in the quiz maker: neither reloads by itself, both show the Reload note; a Reload in one, then Check for updates in the other takes it", async ({ page, context }) => {
  await useQuizEditor(page);
  const home = await context.newPage();
  await openControlled(home);
  await markPage(page);
  await markPage(home);
  await deployNext(home);
  await waitForWaiting(home);
  await expect(reloadNote(home)).toBeVisible();
  await expect(reloadNote(page)).toBeVisible();
  await home.waitForTimeout(6_500); // longer than Home's quiet time: an untouched Home alone would have gone in at once
  expect(await hasReloaded(home)).toBe(false);
  expect(await hasReloaded(page)).toBe(false);
  // A tap on Reload still puts it in (for every tab); the quiz maker, touched, keeps its note for the version now active.
  await reloadNote(home).getByRole("button", { name: "Reload" }).click();
  await expect.poll(() => hasReloaded(home), { timeout: 20_000 }).toBe(true);
  await expect(reloadNote(page)).toBeVisible();
  expect(await hasReloaded(page)).toBe(false);
  // Check for updates there takes that version at once: no "latest" that would drop the note and name the old version.
  await checkForUpdates(page);
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true);
  await home.close();
});

test("the update code cannot load on a first visit (offline): Check for updates says so, and the page does not reload", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => { errors.push(error.message); });
  await page.route(/\/assets\/pwa-update-[\w-]+\.js$/, (route) => route.abort("internetdisconnected"));
  await page.goto("./");
  await expect(page.locator("html")).not.toHaveAttribute("data-splash", /.*/, { timeout: 5_000 });
  await markPage(page);
  await checkForUpdates(page);
  await expect(page.locator(".toast").filter({ hasText: "No connection" })).toBeVisible();
  await page.waitForTimeout(1_000);
  expect(await hasReloaded(page)).toBe(false);
  expect(errors).toEqual([]);
});

test("Check for updates with a slow download: one tap, the progress note stays until the new version is in", async ({ page }) => {
  await openControlled(page);
  await page.keyboard.press("Shift");
  await page.context().addCookies([
    { name: "e2e-next-deploy", value: String(Date.now()), url: page.url() },
    { name: "e2e-slow-install", value: "6000", url: page.url() },
  ]);
  await markPage(page);
  let scriptChecks = 0;
  page.on("request", (request) => { if (request.url().endsWith("/service-worker.js")) scriptChecks += 1; });
  await checkForUpdates(page);
  const downloading = page.getByRole("status").filter({ hasText: "Downloading the new version…" });
  await expect(downloading).toBeVisible();
  await page.waitForTimeout(3_000); // longer than a plain note lives: this one stays
  await expect(downloading).toBeVisible();
  expect(await hasReloaded(page)).toBe(false);
  await checkForUpdates(page); // a second tap starts nothing new
  await expect(downloading).toBeVisible();
  expect(scriptChecks).toBe(1);
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting == null)).toBe(true);
  // The version the check applied was not counted as an automatic update too (its late `waiting` report is ignored).
  expect(await page.evaluate(() => sessionStorage.getItem("quizzard:v1:auto-update-at"))).toBeNull();
});
