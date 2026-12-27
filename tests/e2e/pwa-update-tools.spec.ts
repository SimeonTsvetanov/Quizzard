import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { tool } from "./support/quiz-desk.ts";
import {
  DOWNLOADING, MOVE_RELOAD_MS, TOOL_QUIET_MS, UPDATING, deployNext, hasReloaded, isNothingWaiting, markPage, oldPageLog, openControlled, recordOldPage,
  soonNote, updateNote, waitForWaiting,
} from "./support/update.ts";

// A waiting version also goes in inside a tool (DECISIONS 2026-12-15, extends 2026-12-13 and 2026-12-14; the rule:
// app/src/update-moment.ts): a move inside a tool (Quizzes: the list → a quiz → a round → a question) and the start of a
// game carry it — the target opens in the new version by a reload that lands on it —, a tool's screen left alone for
// TOOL_QUIET_MS takes it at the same address, and a note says so as soon as the download starts. The safety rules stay:
// never while busy, in a played quiz, with a field in focus or a window open. Each tool is checked for "nothing lost".

test.skip(({ browserName }) => browserName !== "chromium", "Service workers are Chromium-only in Playwright");

const quizRoot = (page: Page) => page.locator('[data-miniapp="quiz"]');
const library = (page: Page) => quizRoot(page).getByRole("heading", { name: "Your quizzes" });
const playButton = (page: Page) => tool(page).locator("[data-play-quiz]");
const stageView = (page: Page) => page.locator('.qp-stage[data-stage="live"] .qp-view');
const notesWith = (page: Page, text: string) => page.locator(".toast").filter({ hasText: text });

const DEFAULTS = { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "open" };
const QUIZ = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: "tool-night", name: "Tool night", createdAt: "2026-12-15T10:00:00.000Z", updatedAt: "2026-12-15T10:00:00.000Z", language: "en", settings: { teams: 2 },
    rounds: [{ id: "r1", kind: "standard", name: "Rivers", manualAdvance: true, defaults: DEFAULTS, questions: [
      { id: "q1", kind: "text", prompt: "Which river flows through Paris?", answer: { type: "open", text: "The Seine" } },
      { id: "q2", kind: "text", prompt: "Which river flows through Vienna?", answer: { type: "open", text: "The Danube" } },
    ] }],
  },
};

/** Opens Quizzes under the service worker with the quiz in the list; the list is on show and untouched. */
async function openLibrary(page: Page): Promise<void> {
  await openControlled(page, "./#/quiz");
  await expect(library(page)).toBeVisible();
  await putInLibrary(page, [QUIZ]);
  await page.reload();
  await expect(quizRoot(page).locator(".quiz-card button").first()).toBeVisible();
}

/** Opens the quiz's page from the list (no version waits yet). */
async function openQuizPage(page: Page): Promise<void> {
  await openLibrary(page);
  await quizRoot(page).locator(".quiz-card button").first().click();
  await expect(playButton(page)).toBeVisible();
}

/** Lets the next automatic update through: the loop guard allows one per 5 minutes in a tab. */
const forgetLastUpdate = (page: Page): Promise<void> => page.evaluate(() => { sessionStorage.removeItem("quizzard:v1:auto-update-at"); });

/**
 * Taps `target` as a finger does (the click comes 120 ms after the press) while a version waits, and waits for the reload
 * it starts: well within {@link MOVE_RELOAD_MS} (the move's, never a quiet time's), "Updating…" in the old page, and the
 * target never drawn there (`screen=<notShown>`).
 */
async function tapMoveThatTakesIt(page: Page, target: Locator, notShown: string): Promise<void> {
  await recordOldPage(page);
  const tappedAt = Date.now();
  await target.click({ delay: 120 });
  await expect.poll(() => hasReloaded(page), { timeout: 20_000, intervals: [50] }).toBe(true);
  expect(Date.now() - tappedAt).toBeLessThan(MOVE_RELOAD_MS);
  const old = await oldPageLog(page);
  expect(old).toContain(`toast=${UPDATING}`);
  expect(old).not.toContain(`screen=${notShown}`);
}

/** Deploys a new version while the page is in use (a key a moment ago) and waits until it waits, with its note. */
async function deployWhileInUse(page: Page): Promise<void> {
  await page.keyboard.press("Shift");
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await expect(soonNote(page)).toBeVisible();
}

/** Waits for the reload of a screen left alone and checks it came after its quiet time, counted from `touchedAt`. */
async function expectQuietReload(page: Page, touchedAt: number): Promise<void> {
  await expect.poll(() => hasReloaded(page), { timeout: 40_000 }).toBe(true);
  expect(Date.now() - touchedAt).toBeGreaterThan(TOOL_QUIET_MS - 1_000);
  await expect.poll(() => isNothingWaiting(page)).toBe(true);
}

test("the race: into Quizzes at once, the version arrives after; the list left alone takes it within a tool's quiet time at the same address, the download note first", async ({ page }) => {
  test.setTimeout(90_000);
  await openControlled(page);
  await markPage(page);
  await page.locator('[data-card="quiz"]').click(); // a second after the start, before the download: the old site stayed here
  await expect(library(page)).toBeVisible();
  const touchedAt = Date.now();
  await recordOldPage(page);
  await deployNext(page, { "e2e-slow-install": "2500" }); // a download that takes a moment, as on a phone
  await expect(notesWith(page, DOWNLOADING)).toBeVisible();
  await expect(soonNote(page)).toBeVisible({ timeout: 10_000 });
  await expectQuietReload(page, touchedAt);
  expect(Date.now() - touchedAt).toBeLessThan(TOOL_QUIET_MS + 10_000);
  expect(new URL(page.url()).hash).toBe("#/quiz");
  await expect(library(page)).toBeVisible();
  const old = await oldPageLog(page);
  expect(old.indexOf(`toast=${DOWNLOADING}`)).toBeGreaterThan(-1);
  expect(old.indexOf(`toast=${DOWNLOADING}`)).toBeLessThan(old.indexOf("toast=A new version is ready."));
});

test("a version that arrives while a field has focus waits, also past a tool's quiet time; a tap lets the field go, and a quiet time later it goes in with the typed text kept", async ({ page }) => {
  test.setTimeout(120_000);
  await openQuizPage(page);
  await quizRoot(page).locator('[data-focus="round:r1"]').click();
  await quizRoot(page).locator('[data-focus="question:q1"]').click();
  const prompt = quizRoot(page).locator('[data-focus="prompt"]');
  await prompt.fill("Which river flows through Rome?");
  await expect(prompt).toBeFocused();
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await expect(soonNote(page)).toBeVisible();
  await page.waitForTimeout(TOOL_QUIET_MS + 1_500);
  expect(await hasReloaded(page)).toBe(false);
  await page.locator("#quiz-editor-title").click(); // a tap beside the field: on the editor's title
  await expect(prompt).not.toBeFocused();
  const tappedAt = Date.now();
  await page.waitForTimeout(2_000);
  expect(await hasReloaded(page)).toBe(false); // not at once: the tap was input, the quiet time starts again
  await expectQuietReload(page, tappedAt);
  expect(new URL(page.url()).hash).toBe("#/quiz");
  await expect(quizRoot(page).locator('[data-focus="prompt"]')).toHaveValue("Which river flows through Rome?");
});

test("moves inside Quizzes carry it: the list → a quiz → a round → a question each open in the new version, never in the old page, and Back leaves the quiz for the list", async ({ page }) => {
  test.setTimeout(90_000);
  await openLibrary(page);
  const entries = await page.evaluate(() => history.length);
  await deployWhileInUse(page);
  await tapMoveThatTakesIt(page, quizRoot(page).locator(".quiz-card button").first(), "quiz");
  await expect(playButton(page)).toBeVisible();
  expect(new URL(page.url()).hash).toBe("#/quiz");
  expect(await page.evaluate(() => history.length)).toBe(entries + 1); // the move's one entry, as in the page
  await expect(updateNote(page)).toHaveCount(0);

  await forgetLastUpdate(page);
  await deployWhileInUse(page);
  await tapMoveThatTakesIt(page, quizRoot(page).locator('[data-focus="round:r1"]'), "round");
  await expect(quizRoot(page).locator("#quiz-round-title")).toBeVisible();

  await forgetLastUpdate(page);
  await deployWhileInUse(page);
  await tapMoveThatTakesIt(page, quizRoot(page).locator('[data-focus="question:q2"]'), "editor");
  await expect(quizRoot(page).locator('[data-focus="prompt"]')).toHaveValue("Which river flows through Vienna?");
  await page.goBack(); // on a computer the quiz, its rounds and its questions are one place (WORKSPACE.md §3)
  await expect(quizRoot(page).locator(".quiz-card")).toBeVisible();
  await expect(quizRoot(page).locator('[data-focus="question:q2"]')).toHaveCount(0);
});

test("Play carries it: the game opens in the new version on its title, as in the page, and Back leaves it for the quiz's page", async ({ page }) => {
  test.setTimeout(60_000);
  await openQuizPage(page);
  await deployWhileInUse(page);
  await tapMoveThatTakesIt(page, playButton(page), "play");
  await expect(stageView(page)).toHaveAttribute("data-view", "title");
  expect(new URL(page.url()).hash).toBe("#/quiz");
  await expect(updateNote(page)).toHaveCount(0);
  await page.goBack(); // on the title Back leaves the game at once
  await expect(page.locator(".qp-stage")).toHaveCount(0);
  await expect(playButton(page)).toBeVisible();
});

test("the teams screen before a game holds it, also past a tool's quiet time; after the game, Play carries it and the saved game continues where it was", async ({ page }) => {
  test.setTimeout(90_000);
  await openQuizPage(page);
  await playButton(page).click();
  await expect(stageView(page)).toHaveAttribute("data-view", "title");
  await page.keyboard.press("Space");
  const teams = page.locator('.qp-stage[data-stage="live"] [data-view="teams-view"]');
  await teams.getByLabel("Name of team 1").fill("Foxes");
  await page.keyboard.press("Enter"); // leaves the field
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await page.waitForTimeout(TOOL_QUIET_MS + 1_500); // left alone on the teams screen: a game is never a quiet moment
  expect(await hasReloaded(page)).toBe(false);
  await expect(updateNote(page)).toHaveCount(0);
  await page.goBack(); // past the title Back asks first
  await page.getByRole("alertdialog", { name: "Leave the game?" }).getByRole("button", { name: "Leave" }).click();
  await expect(playButton(page)).toBeVisible();
  await expect(soonNote(page)).toBeVisible();
  // Right after a game Chromium may hold "skip waiting" while the worker in control still has work (pwa-update.spec.ts).
  await page.waitForTimeout(2_000);
  await tapMoveThatTakesIt(page, playButton(page), "play");
  await expect(teams.getByLabel("Name of team 1")).toHaveValue("Foxes"); // resumed where it was left
});

test("the download note shows once per version, in a tool too — never on the first install", async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript((text) => {
    let seen = 0;
    new MutationObserver((changes) => {
      for (const change of changes) {
        for (const node of change.addedNodes) if (node instanceof HTMLElement && node.classList.contains("toast") && node.textContent.includes(text)) seen += 1;
      }
      sessionStorage.setItem("e2e-download-notes", String(Number(sessionStorage.getItem("e2e-download-notes") ?? "0") + seen));
      seen = 0;
    }).observe(document, { childList: true, subtree: true });
  }, DOWNLOADING);
  const notes = (): Promise<number> => page.evaluate(() => Number(sessionStorage.getItem("e2e-download-notes") ?? "0"));
  await page.goto("./#/teams"); // the first visit: the worker installs for the first time
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.waitForTimeout(2_000);
  expect(await notes()).toBe(0);
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await page.keyboard.press("Shift"); // in use: an untouched start would take the version as soon as it is ready
  await markPage(page);
  await deployNext(page, { "e2e-slow-install": "3000" });
  await expect(notesWith(page, DOWNLOADING)).toBeVisible();
  await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); }); // a second check during the download
  await waitForWaiting(page);
  await page.waitForTimeout(1_000);
  expect(await notes()).toBe(1);
});

const teamNames = (page: Page) => page.locator('[data-miniapp="teams"] #names');

test("Teams left alone takes it at the same address: the names and the teams made are still there", async ({ page }) => {
  test.setTimeout(60_000);
  await openControlled(page, "./#/teams");
  await teamNames(page).fill("Ana\nBoris\nCveti\nDobri");
  await page.locator('[data-miniapp="teams"]').getByRole("button", { name: "Generate teams" }).click();
  const cards = page.locator('[data-miniapp="teams"] article.team-card');
  await expect(cards).toHaveCount(2);
  const made = await cards.allTextContents();
  const touchedAt = Date.now();
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await expectQuietReload(page, touchedAt);
  expect(new URL(page.url()).hash).toBe("#/teams");
  await expect(teamNames(page)).toHaveValue("Ana\nBoris\nCveti\nDobri");
  expect(await cards.allTextContents()).toEqual(made);
});

test("Teams opened from a link with ?teams=: a count other than the link's holds it (a reload would set it back); back on the link's count, a quiet time later it goes in", async ({ page }) => {
  test.setTimeout(90_000);
  await openControlled(page, "./#/teams?teams=3");
  const root = page.locator('[data-miniapp="teams"]');
  await expect(root.locator("[data-teams-value]")).toHaveText("3");
  await root.locator("[data-teams-inc]").click();
  await expect(root.locator("[data-teams-value]")).toHaveText("4");
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await page.waitForTimeout(TOOL_QUIET_MS + 1_500);
  expect(await hasReloaded(page)).toBe(false);
  await root.locator("[data-teams-dec]").click();
  const touchedAt = Date.now();
  await expectQuietReload(page, touchedAt);
  expect(new URL(page.url()).hash).toBe("#/teams?teams=3");
  await expect(root.locator("[data-teams-value]")).toHaveText("3");
});

test("Scores left alone takes it at the same address: the game in progress is still there", async ({ page }) => {
  test.setTimeout(60_000);
  await openControlled(page, "./#/scores");
  const scores = page.locator('[data-miniapp="scores"]');
  for (const name of ["Ana", "Boris"]) {
    await scores.getByRole("textbox", { name: "Player name", exact: true }).fill(name);
    await scores.getByRole("button", { name: "Add", exact: true }).click();
  }
  await scores.getByRole("button", { name: "Increase score for Ana" }).click();
  await scores.getByRole("button", { name: "Increase score for Ana" }).click();
  await scores.getByRole("button", { name: "Decrease score for Boris" }).click();
  const touchedAt = Date.now();
  await markPage(page);
  await deployNext(page);
  await waitForWaiting(page);
  await expectQuietReload(page, touchedAt);
  expect(new URL(page.url()).hash).toBe("#/scores");
  await expect(scores.getByRole("button", { name: /for Ana\b.*: 2$/ }).first()).toBeVisible();
  await expect(scores.getByRole("button", { name: /for Boris\b.*: −1$/ }).first()).toBeVisible();
});
