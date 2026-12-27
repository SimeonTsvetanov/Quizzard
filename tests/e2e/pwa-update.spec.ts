import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { putInLibrary } from "./support/quiz-db.ts";
import { closeQuizTool, openQuizTool, pressExport, tool } from "./support/quiz-desk.ts";
import {
  MOVE_RELOAD_MS, TOOL_QUIET_MS, UPDATING, deployNext, hasReloaded, markPage, oldPageLog, openControlled, otherTabsNote, recordOldPage, seenOlderVersion,
  setHidden, soonNote, tapNote, updateNote, updateNow, updatedNote, waitForWaiting,
} from "./support/update.ts";

// Updates go in by themselves at the first natural break (Moni 2026-12-13/14, DECISIONS 2026-12-13, 2026-12-14; the rule:
// app/src/update-moment.ts): a move between screens (the target opens in the new version), the page out of sight, an
// untouched start (or the first seconds of a start with a version downloaded before), Home left alone — never while a
// quiz is played, a window is open or a field has focus; until then a note says it goes in by itself in a moment. After
// an update: "Updated to …" with What's new, no dialog. Since 2026-12-15 also inside a tool (a move inside it, the start
// of a game, its screen left alone for TOOL_QUIET_MS; the download note): pwa-update-tools.spec.ts.
// "Check for updates" needs one tap: a pinned note while it checks and downloads, then the new version goes in.
// After the code review (DECISIONS 2026-12-13): never by itself while a window is open, not even untouched, and only in
// the app's only open tab (skip waiting hands every tab to the new worker, whose chunks replace the old ones).
// The next deploy is the preview seam in app/vite.config.ts (a changed worker; `e2e-slow-install` slows its install).

test.skip(({ browserName }) => browserName !== "chromium", "Service workers are Chromium-only in Playwright");

/**
 * Taps `target` as a finger does — the focus moves first (from `focused`, which has it), the click comes 120 ms later —
 * and waits for the reload the move starts. Asserts that it was the move's: the "Updating…" note, no `tool=<shownBefore>`
 * in the old page, and the reload within {@link MOVE_RELOAD_MS}.
 */
async function tapMoveThatTakesIt(page: Page, { focused, target, notShown }: { focused: string; target: string; notShown: string }): Promise<void> {
  await page.locator(focused).first().focus(); // a tap's focusout starts a check of the page just before the move arrives
  await recordOldPage(page);
  const tappedAt = Date.now();
  await page.locator(target).click({ delay: 120 });
  await expect.poll(() => hasReloaded(page), { timeout: 20_000, intervals: [50] }).toBe(true);
  expect(Date.now() - tappedAt).toBeLessThan(MOVE_RELOAD_MS);
  const old = await oldPageLog(page);
  expect(old).toContain(`toast=${UPDATING}`);
  expect(old).not.toContain(`tool=${notShown}`);
}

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
  await expect(soonNote(page)).toBeVisible();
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
  await expect(soonNote(page)).toBeVisible();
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
  await expect(tool(page).locator("[data-play-quiz]")).toBeVisible();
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

/** Deploys a new version while Home is in use (a key every moment), so that it waits for the next break. */
async function deployWhileUsingHome(page: Page): Promise<void> {
  await deployNext(page);
  await expect.poll(async () => {
    await page.keyboard.press("Shift");
    return page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting != null);
  }, { timeout: 15_000, intervals: [250] }).toBe(true);
}

test("found inside the Answer sheet with text (busy): no note and no reload there, not even after a tool's quiet time; going Home is no break from a busy tool, Home's quiet time takes it", async ({ page }) => {
  test.setTimeout(60_000);
  await useAnswerSheet(page);
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await page.waitForTimeout(TOOL_QUIET_MS + 1_500); // longer than a tool's quiet time: the sheet being filled holds it (busy)
  expect(await hasReloaded(page)).toBe(false);
  await expect(updateNote(page)).toHaveCount(0);
  await page.locator("[data-home-link]").click();
  await expect(page.locator("[data-view=home]")).toBeVisible();
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true);
});

// Changed 2026-12-15: the note said "when you leave this screen"; a tool's quiet time (15 s) now takes it too, after Home's 5 s.
test("found in a tool the person uses: the note says it goes in in a moment, nothing reloads there within Home's quiet time; going Home takes it, and Home says 'Updated to …'", async ({ page }) => {
  await useQuizEditor(page);
  await seenOlderVersion(page);
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await expect(soonNote(page)).toBeVisible();
  await expect(updateNow(page)).toBeVisible();
  await page.waitForTimeout(6_500); // longer than Home's quiet time: a tool in use waits longer (TOOL_QUIET_MS)
  expect(await hasReloaded(page)).toBe(false);
  await tapMoveThatTakesIt(page, { focused: "[data-play-quiz]", target: "[data-home-link]", notShown: "home" });
  await expect(page.locator("[data-view=home]")).toBeVisible();
  await expect(updatedNote(page)).toBeVisible();
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting == null)).toBe(true);
});

test("a tap from Home into a tool takes it: the tool never opens in the old version, it opens in the new one at once, with no extra history entry, and Back leads Home", async ({ page }) => {
  await openControlled(page);
  const entries = await page.evaluate(() => history.length);
  await markPage(page);
  await deployWhileUsingHome(page);
  await expect(soonNote(page)).toBeVisible();
  expect(await hasReloaded(page)).toBe(false);
  await tapMoveThatTakesIt(page, { focused: '[data-card="sheet"]', target: '[data-card="teams"]', notShown: "teams" });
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
  await expect(soonNote(page)).toBeVisible();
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
  await expect(soonNote(page)).toBeVisible();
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
  await page.waitForTimeout(1_000); // closed, visible, in the tool, touched a moment ago: no break yet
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
  await expect(soonNote(page)).toBeVisible();
  await page.goBack();
  await expect(page.locator('[data-miniapp="quiz"]').getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await page.waitForTimeout(1_500);
  expect(await hasReloaded(page)).toBe(false);
  await tapMoveThatTakesIt(page, { focused: '[data-miniapp="quiz"] .quiz-card button', target: "[data-home-link]", notShown: "home" });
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
  await expect(tool(page).locator("[data-play-quiz]")).toBeVisible(); // the same quiz, open in the editor
  await expect(updateNote(page)).toHaveCount(0);
});

test("a deploy is found by the start alone (no update() call): an untouched start puts it in", { tag: "@key" }, async ({ page }) => {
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

// Changed 2026-12-15 (DECISIONS "A waiting version also goes in inside a tool"): after the game the quiz's page took it only
// when the person left for Home; now its quiet time takes it there, at the same address.
test("found while a quiz is played: nothing at all, not even out of sight or after a tool's quiet time, until the game ends; then the note, and the quiz's page left alone takes it", async ({ page }) => {
  test.setTimeout(90_000);
  await useQuizEditor(page);
  await tool(page).locator("[data-play-quiz]").click();
  await expect(page.locator('.qp-stage[data-stage="live"] .qp-view')).toHaveAttribute("data-view", "title");
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await page.waitForTimeout(TOOL_QUIET_MS + 1_500); // on show and left alone: a played quiz is never a quiet moment
  expect(await hasReloaded(page)).toBe(false);
  await setHidden(page, true);
  await page.waitForTimeout(1_500);
  expect(await hasReloaded(page)).toBe(false);
  await setHidden(page, false);
  await expect(updateNote(page)).toHaveCount(0);
  await page.goBack(); // on the title Back leaves the game at once
  await expect(page.locator(".qp-stage")).toHaveCount(0);
  await page.keyboard.press("Shift"); // the person is still there
  const touchedAt = Date.now();
  await expect(soonNote(page)).toBeVisible();
  await page.waitForTimeout(1_500);
  expect(await hasReloaded(page)).toBe(false); // the game is over, the quiz's page was touched a moment ago: not yet
  // Right after a game Chromium may hold "skip waiting" while the worker in control still has work (the "reload never
  // comes" test): the reload then comes a little later, never before the quiet time.
  await expect.poll(() => hasReloaded(page), { timeout: 45_000 }).toBe(true);
  expect(Date.now() - touchedAt).toBeGreaterThan(TOOL_QUIET_MS - 1_000);
  expect(new URL(page.url()).hash).toBe("#/quiz");
  await expect(tool(page).locator("[data-play-quiz]")).toBeVisible(); // the same quiz's page
  await expect(page.locator(".qp-stage")).toHaveCount(0);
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
  // A tap on Update now still puts it in (for every tab); the quiz maker, in use (a key a moment ago: its quiet time has
  // not run out), keeps a note for the version now active.
  await page.keyboard.press("Shift");
  await updateNow(home).click();
  await expect.poll(() => hasReloaded(home), { timeout: 20_000 }).toBe(true);
  await expect(soonNote(page)).toBeVisible();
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

// After the code review of 2026-12-14 (DECISIONS): a tap's move, Back, a hidden second tab, the fallback of a move whose
// reload never comes, what lives only in memory (Teams' teams, an Undo) and a task that runs (an export).

test("browser Back from a tool to Home is a move: Home opens in the new version, never in the old one, and Forward leads back to the tool", async ({ page }) => {
  await openControlled(page);
  await page.locator('[data-card="teams"]').click();
  await teamNames(page).fill(NAMES);
  await teamNames(page).blur();
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await expect(soonNote(page)).toBeVisible();
  await recordOldPage(page);
  await page.goBack();
  await expect.poll(() => hasReloaded(page), { timeout: 20_000, intervals: [50] }).toBe(true);
  await expect(page.locator("[data-view=home]")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
  const old = await oldPageLog(page);
  expect(old).toContain(`toast=${UPDATING}`);
  expect(old).not.toContain("tool=home");
  await page.goForward();
  await expect(teamNames(page)).toHaveValue(NAMES);
  expect(new URL(page.url()).hash).toBe("#/teams");
});

test("a second tab out of sight with nothing open stays silent: the tab on show puts the version in, and the hidden one reloads itself on its screen", async ({ page, context }) => {
  await useTeams(page);
  const home = await context.newPage();
  await openControlled(home);
  await setHidden(page, true); // switched away from: it could be handed over, so it does not answer the ask
  await markPage(page);
  await markPage(home);
  await deployNext(home); // Home untouched: it goes in at once, for every tab
  await expect.poll(() => hasReloaded(home), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true); // its own rule: hidden is a break
  expect(new URL(page.url()).hash).toBe("#/teams");
  await expect(teamNames(page)).toHaveValue(NAMES);
  await home.close();
});

/**
 * Keeps the new worker waiting although the page asks it to take over (as if it went away): the "skip waiting" message
 * is held back until `window.e2eSkipWaiting()` sends it.
 */
async function holdSkipWaiting(page: Page): Promise<void> {
  await page.evaluate(() => {
    const send: unknown = Object.getOwnPropertyDescriptor(ServiceWorker.prototype, "postMessage")?.value;
    if (typeof send !== "function") throw new Error("no ServiceWorker.postMessage");
    const held: (() => void)[] = [];
    (window as unknown as { e2eSkipWaiting: () => void }).e2eSkipWaiting = () => { for (const go of held) go(); };
    Object.defineProperty(ServiceWorker.prototype, "postMessage", {
      configurable: true,
      value(this: ServiceWorker, ...args: unknown[]): void {
        const [message] = args;
        const isSkip = typeof message === "object" && message !== null && Reflect.get(message, "type") === "SKIP_WAITING";
        if (isSkip) held.push(() => { Reflect.apply(send, this, args); });
        else Reflect.apply(send, this, args);
      },
    });
  });
}

test("a taken move whose reload never comes happens in the page after 5 s; a late switch of worker then never reloads while the person types, and goes in at the next break", async ({ page }) => {
  await openControlled(page);
  await markPage(page);
  await deployWhileUsingHome(page);
  await expect(soonNote(page)).toBeVisible();
  await holdSkipWaiting(page);
  await page.locator('[data-card="sheet"]').focus();
  const tappedAt = Date.now();
  await page.locator('[data-card="teams"]').click({ delay: 120 });
  await expect(page.locator(".toast").filter({ hasText: UPDATING })).toBeVisible();
  await page.waitForTimeout(2_000);
  await expect(teamNames(page)).toHaveCount(0); // held: the move waits for the reload
  await expect(teamNames(page)).toBeVisible({ timeout: 10_000 }); // MOVE_FALLBACK_MS: the move happens in this page
  expect(Date.now() - tappedAt).toBeGreaterThan(4_500);
  expect(await hasReloaded(page)).toBe(false);
  await teamNames(page).click();
  await teamNames(page).fill("");
  await page.keyboard.type("Ana\nBo");
  await page.evaluate(() => { (window as unknown as { e2eSkipWaiting: () => void }).e2eSkipWaiting(); }); // the worker switches now
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state)).toBe("activated");
  await page.waitForTimeout(1_500);
  expect(await hasReloaded(page)).toBe(false); // mid-typing: no reload without the safety check
  await page.keyboard.type("ris");
  await expect(teamNames(page)).toHaveValue("Ana\nBoris");
  // No reload happened, so the loop guard's mark was taken back: the tool says it goes in by itself, and it does at a break.
  await expect(soonNote(page)).toBeVisible();
  await teamNames(page).blur();
  await setHidden(page, true);
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true);
  expect(new URL(page.url()).hash).toBe("#/teams");
  await expect(teamNames(page)).toHaveValue("Ana\nBoris");
});

test("Teams: the teams made are still on screen after the version went in while the page was out of sight", async ({ page }) => {
  await useTeams(page);
  await page.locator('[data-miniapp="teams"]').getByRole("button", { name: "Generate teams" }).click();
  const cards = page.locator('[data-miniapp="teams"] article.team-card');
  await expect(cards).toHaveCount(2);
  const made = await cards.allTextContents();
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await setHidden(page, true);
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true);
  expect(new URL(page.url()).hash).toBe("#/teams");
  await expect(cards).toHaveCount(2);
  expect(await cards.allTextContents()).toEqual(made);
});

test("an Undo that can still be pressed holds the version off, also out of sight; once it is gone, the version goes in", async ({ page }) => {
  await useAnswerSheet(page);
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await page.getByRole("banner").getByRole("button", { name: "Clear game" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Clear game" }).click();
  const undo = page.locator(".toast").getByRole("button", { name: "Undo" });
  await expect(undo).toBeVisible();
  await page.mouse.move(1, (page.viewportSize()?.height ?? 600) - 1); // away from the note: hovering it would hold it
  await setHidden(page, true); // the game is empty now (not busy): only the Undo holds it
  await page.waitForTimeout(2_000);
  expect(await hasReloaded(page)).toBe(false);
  await expect(undo).toBeVisible();
  await expect.poll(() => hasReloaded(page), { timeout: 20_000 }).toBe(true); // the Undo timed out
  expect(new URL(page.url()).hash).toBe("#/sheet");
});

// Changed after the code review 2026-12-15: the hold ends a minute after the download, not with it — a reload revokes the
// file's address, and a phone's download prompt may not have started yet (dom/download.ts); the line naming the file
// stays after the reload (entry-keep.ts).
test("an export in progress holds the version off, also out of sight; a minute after its download the version goes in, and the file is still named", async ({ page }) => {
  test.setTimeout(150_000);
  await openControlled(page, "./#/quiz");
  const root = page.locator('[data-miniapp="quiz"]');
  await expect(root.getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  const picture = readFileSync(new URL("./fixtures/quiz-media/landscape.jpg", import.meta.url));
  const media = [{ id: "m-land", type: "image", mime: "image/jpeg", name: "landscape.jpg", bytes: picture.length, width: 640, height: 360 }];
  const question = { id: "q1", kind: "picture", prompt: "What is this test card called?", media: { id: "m-land" }, answer: { type: "open", text: "Colour bars" } };
  const withPicture = { ...QUIZ, media, quiz: { ...QUIZ.quiz, rounds: [{ ...QUIZ.quiz.rounds[0], questions: [question] }] } };
  await putInLibrary(page, [withPicture], [{ quizId: QUIZ.quiz.id, id: "m-land", mime: "image/jpeg", base64: picture.toString("base64") }]);
  await page.reload();
  await root.locator(".quiz-card button").first().click();
  await expect(tool(page).locator("[data-play-quiz]")).toBeVisible();
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await expect(soonNote(page)).toBeVisible();
  // The picture is read slowly, as a big video is on a phone: the export takes about 4 s.
  await page.evaluate(() => {
    Object.defineProperty(Blob.prototype, "arrayBuffer", {
      configurable: true,
      value(this: Blob): Promise<ArrayBuffer> {
        return new Promise((resolve) => { setTimeout(resolve, 4_000); }).then(() => new Response(this).arrayBuffer());
      },
    });
  });
  const download = page.waitForEvent("download");
  await pressExport(page);
  await setHidden(page, true); // the person switches apps while it runs
  await page.waitForTimeout(2_000);
  expect(await hasReloaded(page)).toBe(false);
  expect((await download).suggestedFilename()).toBe("Update night.html");
  const downloadedAt = Date.now();
  await closeQuizTool(page); // in the workspace Export has a window, and an open window holds the version by itself
  await page.waitForTimeout(50_000);
  expect(await hasReloaded(page)).toBe(false); // the file's address still lives
  await expect.poll(() => hasReloaded(page), { timeout: 30_000 }).toBe(true);
  expect(Date.now() - downloadedAt).toBeGreaterThan(55_000);
  expect(new URL(page.url()).hash).toMatch(/^#\/quiz/);
  await openQuizTool(page, "export");
  await expect(root.locator("[data-exported]")).toContainText("Update night.html");
});
