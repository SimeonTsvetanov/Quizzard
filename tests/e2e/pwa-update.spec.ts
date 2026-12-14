import { expect, test, type Page } from "@playwright/test";
import { app } from "../../app.config.ts";
import { putInLibrary } from "./support/quiz-db.ts";

// Updates go in by themselves at the first natural break (Moni 2026-12-13/14, DECISIONS 2026-12-13, 2026-12-14; the rule:
// app/src/update-moment.ts): a move between screens (the target opens in the new version), the page out of sight, an
// untouched start (or the first seconds of a start with a version downloaded before), Home left alone — never while a
// quiz is played, a window is open or a field has focus; until then a note says it goes in by itself when the person
// leaves the screen. After an update: "Updated to …" with What's new, no dialog.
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

/** The note while a version waits, whatever it says. */
const updateNote = (page: Page) => page.locator(".toast").filter({ hasText: "A new version is ready." });
/** It goes in by itself at the next break. */
const byItselfNote = (page: Page) => updateNote(page).filter({ hasText: "It goes in by itself when you leave this screen." });
/** Another tab of the app is open: it waits for that tab to close or for the tap. */
const otherTabsNote = (page: Page) => updateNote(page).filter({ hasText: `Close the other ${app.name} tabs or windows, or tap Update now.` });
/** Only the tap takes it (the loop guard). */
const tapNote = (page: Page) => updateNote(page).filter({ hasText: "Tap Update now to start it." });
const updateNow = (page: Page) => updateNote(page).getByRole("button", { name: "Update now" });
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
  await expect(byItselfNote(page)).toBeVisible();
  await page.waitForTimeout(6_500); // longer than Home's quiet time
  expect(await hasReloaded(page)).toBe(false);
  await expect(help).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(help).toHaveCount(0);
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true);
});

test("found on Home right after a touch: the note, then it goes in once Home is left alone a few seconds", async ({ page }) => {
  await openControlled(page);
  await markPage(page);
  await page.keyboard.press("Shift"); // a touch (a key): the app is in use
  await deployNext(page);
  await expect(byItselfNote(page)).toBeVisible();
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

const teamNames = (page: Page) => page.locator('[data-miniapp="teams"] #names');
const NAMES = "Ana\nBoris\nCveti";

/** Types names in Teams, then lets the field go: the tool is in use, nothing has focus that takes typing. */
async function useTeams(page: Page): Promise<void> {
  await openControlled(page, "./#/teams");
  await teamNames(page).click();
  await teamNames(page).fill("");
  await page.keyboard.type(NAMES);
  await teamNames(page).blur();
}

/**
 * Makes the page report itself hidden or visible, as switching to another app or turning the screen off does. Playwright
 * cannot hide a page, so `visibilityState` is overridden and `visibilitychange` sent; the reload brings a real document.
 */
async function setHidden(page: Page, isHidden: boolean): Promise<void> {
  await page.evaluate((hidden) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event("visibilitychange"));
  }, isHidden);
}

/** Deploys a new version while Home is in use (a key every moment), so that it waits for the next break. */
async function deployWhileUsingHome(page: Page): Promise<void> {
  await deployNext(page);
  await expect.poll(async () => {
    await page.keyboard.press("Shift");
    return page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting != null);
  }, { timeout: 15_000, intervals: [250] }).toBe(true);
}

test("found inside the Answer sheet with text (busy): no note and no reload there; going Home is no break from a busy tool, Home's quiet time takes it", async ({ page }) => {
  await useAnswerSheet(page);
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await page.waitForTimeout(6_500); // longer than Home's quiet time
  expect(await hasReloaded(page)).toBe(false);
  await expect(updateNote(page)).toHaveCount(0);
  await page.locator("[data-home-link]").click();
  await expect(page.locator("[data-view=home]")).toBeVisible();
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true);
});

test("found in a tool the person uses: the note says it goes in by itself, nothing reloads there; going Home takes it, and Home says 'Updated to …'", async ({ page }) => {
  await useQuizEditor(page);
  await seenOlderVersion(page);
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await expect(byItselfNote(page)).toBeVisible();
  await expect(updateNow(page)).toBeVisible();
  await page.waitForTimeout(6_500); // longer than Home's quiet time: a tool in use never reloads under the person's hands
  expect(await hasReloaded(page)).toBe(false);
  await page.locator("[data-home-link]").click();
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true);
  await expect(page.locator("[data-view=home]")).toBeVisible();
  await expect(updatedNote(page)).toBeVisible();
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting == null)).toBe(true);
});

test("a move from Home into a tool takes it: the tool opens in the new version, with no extra history entry, and Back leads Home", async ({ page }) => {
  await openControlled(page);
  const entries = await page.evaluate(() => history.length);
  await markPage(page);
  await deployWhileUsingHome(page);
  await expect(byItselfNote(page)).toBeVisible();
  expect(await hasReloaded(page)).toBe(false);
  await page.locator('[data-card="teams"]').click();
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true);
  await expect(teamNames(page)).toBeVisible();
  expect(new URL(page.url()).hash).toBe("#/teams");
  expect(await page.evaluate(() => history.length)).toBe(entries + 1); // the one entry of the move, as without an update
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting == null)).toBe(true);
  await expect(updateNote(page)).toHaveCount(0);
  await page.goBack();
  await expect(page.locator("[data-view=home]")).toBeVisible();
});

test("the page goes out of sight in a tool in use: the version goes in, and the same screen is back with what was typed", async ({ page }) => {
  await useTeams(page);
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await expect(byItselfNote(page)).toBeVisible();
  await page.waitForTimeout(1_000);
  expect(await hasReloaded(page)).toBe(false);
  await setHidden(page, true);
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true);
  expect(new URL(page.url()).hash).toBe("#/teams");
  await expect(teamNames(page)).toHaveValue(NAMES);
  await expect(updateNote(page)).toHaveCount(0);
});

test("a field with focus or a window open holds it, also out of sight; once closed, the next break takes it", async ({ page }) => {
  await useTeams(page);
  await teamNames(page).click(); // the field has focus
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await expect(byItselfNote(page)).toBeVisible();
  await setHidden(page, true);
  await page.waitForTimeout(1_500);
  expect(await hasReloaded(page)).toBe(false);
  await setHidden(page, false);
  await teamNames(page).blur();
  await page.click("[data-menu-open]");
  const menu = page.locator("dialog[data-menu][open]");
  await expect(menu).toBeVisible();
  await setHidden(page, true);
  await page.waitForTimeout(1_500);
  expect(await hasReloaded(page)).toBe(false);
  await setHidden(page, false);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await page.waitForTimeout(1_000); // closed, visible, in the tool: still no break
  expect(await hasReloaded(page)).toBe(false);
  await setHidden(page, true);
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true);
  expect(new URL(page.url()).hash).toBe("#/teams");
  await expect(teamNames(page)).toHaveValue(NAMES);
});

test("Back inside the quiz maker (editor → library) is no move between screens: nothing reloads; Home then takes it", async ({ page }) => {
  await useQuizEditor(page);
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await expect(byItselfNote(page)).toBeVisible();
  await page.goBack();
  await expect(page.locator('[data-miniapp="quiz"]').getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await page.waitForTimeout(1_500);
  expect(await hasReloaded(page)).toBe(false);
  await page.locator("[data-home-link]").click();
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true);
});

test("the loop guard holds: within minutes of an automatic update the note asks for the tap, and a move does not take it", async ({ page }) => {
  await useQuizEditor(page);
  await page.evaluate(() => { sessionStorage.setItem("quizzard:v1:auto-update-at", String(Date.now())); });
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await expect(tapNote(page)).toBeVisible();
  await page.locator("[data-home-link]").click();
  await expect(page.locator("[data-view=home]")).toBeVisible();
  await page.waitForTimeout(6_500); // longer than Home's quiet time
  expect(await hasReloaded(page)).toBe(false);
  await updateNow(page).click();
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true);
});

/** Counts the page's loads in this tab from now on (sessionStorage `e2e-loads`). */
async function countLoads(page: Page): Promise<() => Promise<number>> {
  await page.addInitScript(() => { sessionStorage.setItem("e2e-loads", String(Number(sessionStorage.getItem("e2e-loads") ?? "0") + 1)); });
  return () => page.evaluate(() => Number(sessionStorage.getItem("e2e-loads") ?? "0")).catch(() => 0);
}

// In the quiz maker: Teams puts the focus in its names field at the start on a computer, and a focused field holds every
// automatic update (DECISIONS 2026-12-13, code review), the start's too.
test("a version downloaded in an earlier visit goes in at the start, in a tool, although the person taps in the first moments", async ({ page }) => {
  await useQuizEditor(page);
  // The loop guard keeps the downloaded version waiting through this visit, as a closed app would.
  await page.evaluate(() => { sessionStorage.setItem("quizzard:v1:auto-update-at", String(Date.now())); });
  await deployNext(page);
  await waitForWaiting(page);
  await expect(tapNote(page)).toBeVisible();
  const loads = await countLoads(page);
  await page.evaluate(() => { sessionStorage.removeItem("quizzard:v1:auto-update-at"); });
  await page.reload({ waitUntil: "commit" });
  for (let tap = 0; tap < 12 && (await loads()) < 2; tap += 1) await page.keyboard.press("Shift"); // taps from the first moment on
  await expect.poll(loads, { timeout: 20_000 }).toBe(2);
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting == null)).toBe(true);
  expect(new URL(page.url()).hash).toBe("#/quiz");
  await expect(page.locator('[data-miniapp="quiz"] [data-play-quiz]')).toBeVisible(); // the same quiz, open in the editor
  await expect(updateNote(page)).toHaveCount(0);
});

test("a deploy is found by the start alone (no update() call): an untouched start puts it in", async ({ page }) => {
  await openControlled(page);
  await page.context().addCookies([{ name: "e2e-next-deploy", value: String(Date.now()), url: page.url() }]);
  const loads = await countLoads(page);
  await page.reload();
  await expect.poll(loads, { timeout: 20_000 }).toBe(2);
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting == null)).toBe(true);
});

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

test("found while a quiz is played: nothing at all, not even out of sight, until the game ends; then the note, and Home takes it", async ({ page }) => {
  await useQuizEditor(page);
  await page.locator('[data-miniapp="quiz"] [data-play-quiz]').click();
  await expect(page.locator('.qp-stage[data-stage="live"] .qp-view')).toHaveAttribute("data-view", "title");
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await setHidden(page, true);
  await page.waitForTimeout(6_500);
  expect(await hasReloaded(page)).toBe(false);
  await setHidden(page, false);
  await expect(updateNote(page)).toHaveCount(0);
  await page.goBack(); // on the title Back leaves the game at once
  await expect(page.locator(".qp-stage")).toHaveCount(0);
  await expect(byItselfNote(page)).toBeVisible();
  expect(await hasReloaded(page)).toBe(false);
  await page.locator("[data-home-link]").click();
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true);
});

/** Taps Menu → Check for updates. */
async function checkForUpdates(page: Page): Promise<void> {
  await page.click("[data-menu-open]");
  await page.locator('dialog[data-menu] [data-action="update"]').click();
}

test("two tabs — one untouched on Home, one in the quiz maker: neither reloads by itself, not even on a move; both say why; Update now in one, then Check for updates in the other takes it", async ({ page, context }) => {
  await useQuizEditor(page);
  const home = await context.newPage();
  await openControlled(home);
  // Both are on show (headless pages are never hidden): each could be hurt, so each answers the other's ask.
  expect(await page.evaluate(() => document.visibilityState)).toBe("visible");
  await markPage(page);
  await markPage(home);
  await deployNext(home);
  await waitForWaiting(home);
  await expect(otherTabsNote(home)).toBeVisible();
  await expect(otherTabsNote(page)).toBeVisible();
  await home.waitForTimeout(6_500); // longer than Home's quiet time: an untouched Home alone would have gone in at once
  expect(await hasReloaded(home)).toBe(false);
  expect(await hasReloaded(page)).toBe(false);
  await home.locator('[data-card="teams"]').click(); // a move: in this page, as the other tab could be hurt
  await expect(teamNames(home)).toBeVisible();
  await home.waitForTimeout(1_000);
  expect(await hasReloaded(home)).toBe(false);
  // A tap on Update now still puts it in (for every tab); the quiz maker, in use, keeps a note for the version now active.
  await updateNow(home).click();
  await expect.poll(() => hasReloaded(home), { timeout: 20_000 }).toBe(true);
  await expect(byItselfNote(page)).toBeVisible();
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
