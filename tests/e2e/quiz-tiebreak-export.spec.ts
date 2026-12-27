import { pathToFileURL } from "node:url";
import { expect, test, type Browser, type BrowserContext, type Locator, type Page, type TestInfo } from "@playwright/test";
import { watchCsp } from "./support/csp.ts";
import { putInLibrary } from "./support/quiz-db.ts";
import { axe, castName, fixedCast, switchHeroesOn } from "./support/quiz-ux.ts";
import { pressExport, tool } from "./support/quiz-desk.ts";

// The whole tiebreak (TIEBREAK-PLAN TB-09). The exported one-file quiz, played from disk with the network off and the
// heroes on: two teams level on first place, the opening's march in the room's window, numbers typed on the host's
// panel, the closest wins at the reveal and takes the podium — and nothing is requested, logged as an error or
// blocked by the file's CSP. Then the accessibility of every shootout screen in both themes: the opening, the answer
// screen on the stage, on the host's panel and in the room's window, and the tie screen after the questions ran out.
const root = (page: Page) => page.locator('[data-miniapp="quiz"]');
const stage = (page: Page) => page.locator('.qp-stage[data-stage="live"]');
const shown = (page: Page) => stage(page).locator(".qp-view");
const panel = (page: Page) => page.locator("[data-panel]");
const menu = (page: Page) => page.locator('[data-dialog="menu"]');
const next = async (page: Page, times = 1): Promise<void> => { for (let n = 0; n < times; n += 1) await page.keyboard.press("Space"); };

const QUIZ_ID = "tiebreak-export";
const ROUND_DEFAULTS = { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" };
/** One round, then a tiebreak of two numbers (one with a unit) and an open answer. */
const QUIZ = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: QUIZ_ID, name: "Tiebreak to go", createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-01T10:00:00.000Z", language: "en", settings: { teams: 3 },
    rounds: [
      { id: "r1", kind: "standard", name: "History", defaults: ROUND_DEFAULTS, questions: [{ id: "r1q", kind: "text", prompt: "Which river flows through Paris?", answer: { type: "open", text: "The Seine" } }] },
      {
        id: "tb", kind: "tiebreak", name: "Tiebreak", defaults: ROUND_DEFAULTS,
        questions: [
          { id: "tq1", kind: "text", prompt: "In what year did the Berlin Wall fall?", answer: { type: "number", value: 1989 } },
          { id: "tq2", kind: "text", prompt: "How high is Mount Everest?", answer: { type: "number", value: 8848.86, unit: "m" } },
          { id: "tq3", kind: "text", prompt: "Name the longest river in Africa.", answer: { type: "open", text: "The Nile" } },
        ],
      },
    ],
  },
};

/** Exports the quiz from the app and saves the downloaded page; returns its path. */
async function exportFile(page: Page, testInfo: TestInfo): Promise<string> {
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [QUIZ]);
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  const download = page.waitForEvent("download");
  await pressExport(page);
  const path = testInfo.outputPath("Tiebreak to go.html");
  await (await download).saveAs(path);
  return path;
}

/** What the file's pages did that an offline, self-contained file must never do. */
interface Watch {
  readonly requests: string[];
  readonly errors: string[];
  readonly violations: string[];
}

/** A context with the network off and the cast fixed that records every request past the file, every error and every CSP violation of its pages. */
async function offlineContext(browser: Browser): Promise<{ context: BrowserContext; watch: Watch }> {
  const context = await browser.newContext({ offline: true, viewport: { width: 1280, height: 720 } });
  await fixedCast(context);
  const watch: Watch = { requests: [], errors: [], violations: await watchCsp(context) };
  await context.route(/^(?!file:|data:|blob:)/, (route) => {
    watch.requests.push(route.request().url());
    return route.abort();
  });
  context.on("request", (request) => { if (!/^(file|data|blob):/.test(request.url())) watch.requests.push(request.url()); });
  context.on("weberror", (error) => watch.errors.push(error.error().message));
  context.on("console", (message) => { if (message.type() === "error") watch.errors.push(message.text()); });
  return { context, watch };
}

/**
 * Sets a team's points in the round in the scores dialog (S).
 * @param page - the host's page
 * @param teamId - the team, e.g. `t2`
 * @param value - the points
 */
async function setPoints(page: Page, teamId: string, value: number): Promise<void> {
  await page.keyboard.press("KeyS");
  await page.locator(`[data-cell="${teamId}:r1"]`).fill(String(value));
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-dialog="scores"]')).toHaveCount(0);
}

/** Types a team's number into its field (on the stage or the panel) and leaves the field: Space is "next" again. */
async function guess(scope: Locator, teamId: string, text: string): Promise<void> {
  const field = scope.locator(`[data-shoot-field="${teamId}"]`);
  await field.fill(text);
  await field.press("Enter");
  await field.blur();
}

/** What each hero's art in the rows of an answer screen plays, in order. */
const anims = (scope: Locator): Promise<string[]> => scope.locator(".qp-shoot-hero .qh-figure > .ch").evaluateAll((arts) => arts.map((art) => (art as SVGElement).dataset["anim"] ?? ""));

test("the exported file, offline, heroes on: a shootout played to a winner from the host's panel in the room's window, with no request and no CSP violation", async ({ page, browser }, testInfo) => {
  test.slow(); // the opening's march and the board's scene play to their end
  const path = await exportFile(page, testInfo);
  const { context, watch } = await offlineContext(browser);
  const host = await context.newPage();
  await host.goto(pathToFileURL(path).href);
  await expect(shown(host)).toHaveAttribute("data-view", "title");
  await host.keyboard.press("Space");
  await expect(shown(host)).toHaveAttribute("data-view", "teams-view");
  await switchHeroesOn(host); // the file's game has them on from the start: the teams screen was arrived at with them
  await expect(shown(host)).toHaveAttribute("data-hero-mode", "play");
  // Teams 1 and 2 level on first place after the one round.
  await setPoints(host, "t1", 2);
  await setPoints(host, "t2", 2);
  await host.keyboard.press("KeyM");
  await menu(host).locator('[data-jump-screen="board"]').click();
  await expect(shown(host)).toHaveAttribute("data-view", "board");

  const opened = context.waitForEvent("page");
  await host.locator('.qp-bar [data-control="audience"]').click();
  const audience = await opened;
  await expect(audience).toHaveURL(/#audience$/);
  const room = shown(audience);
  await expect(room).toHaveAttribute("data-view", "board");
  await expect(room).toHaveAttribute("data-hero-mode", "end");
  const forward = panel(host).locator('[data-control="next"]');

  // The opening plays in the room: both heroes walk to their marks; the host's preview stands still.
  await forward.click();
  await expect(room).toHaveAttribute("data-view", "shootout");
  await expect(room).toHaveAttribute("data-hero-mode", "play");
  await expect(room).toHaveAttribute("data-scene", "done", { timeout: 8000 });
  await expect(room.locator(".qh-shoot-mark > .qh-figure")).toHaveCount(2);
  await expect(panel(host).locator('[data-card="now"] .qh-shoot')).toHaveClass(/qh-still/);

  // Question 1, then its answer: the numbers typed on the panel reach the room as they come in, the result waits.
  await forward.click();
  await expect(audience.locator("[data-slide-title]")).toHaveText("Tiebreak · Question 1");
  await expect(audience.locator("[data-slide-points]")).toHaveCount(0);
  await forward.click();
  const answer = audience.locator('.qp-stage[data-stage="live"] [data-view="shootout-answer"]');
  await expect(answer).toBeVisible();
  const controls = panel(host).locator(".qp-host-controls");
  await guess(controls, "t1", "1990");
  await guess(controls, "t2", "1975");
  await expect(answer.locator('[data-shoot-guess="t1"]')).toHaveText("1990");
  await expect(answer.locator('[data-shoot-guess="t2"]')).toHaveText("1975");
  await expect(answer.locator("[data-scored], [data-shoot-result], [data-shoot-answer]")).toHaveCount(0);
  expect(await anims(answer)).toEqual(["", ""]);

  // The reveal: the closest wins; the room's heroes react, the crown goes to the winner's row.
  await forward.click();
  // In the player's number format, grouped (a year too: open in STATUS, TB-09).
  await expect(answer.locator("[data-shoot-answer]")).toContainText("1989");
  await expect(answer.locator("[data-shoot-result]")).toHaveText(`${castName(1)} win the tiebreak!`);
  await expect(answer.locator('[data-shoot-team="t1"]')).toHaveAttribute("data-scored", "");
  expect(await anims(answer)).toEqual(["cheer", "sulk"]);
  await expect(answer.locator('[data-shoot-team="t1"] .qp-tie-crown')).toBeVisible();

  // Decided: the podium, the winner holding the trophy.
  await forward.click();
  await expect(room).toHaveAttribute("data-view", "final");
  await expect(room.locator('.qp-podium-team[data-rank="1"]')).toHaveAttribute("data-podium-team", "t1");
  await expect(room.locator('.qp-podium-step[data-rank="1"] .ch .qh-cup')).toHaveCount(1);
  await audience.close();
  await expect(panel(host)).toHaveCount(0);

  expect(watch.requests).toEqual([]);
  expect(watch.errors).toEqual([]);
  expect(watch.violations).toEqual([]);
  await context.close();
});

/** A saved game on the title screen (the heroes switched on by toBoard): teams t1… named by `names` with these points in the one round. */
function savedGame(names: readonly string[], points: readonly number[]): object {
  const teams = names.map((name, index) => ({ id: `t${String(index + 1)}`, name }));
  const scores = { r1: Object.fromEntries(points.map((value, index) => [`t${String(index + 1)}`, value])) };
  return { v: 1, index: 0, step: 0, teams, nextTeam: teams.length + 1, scores, bonus: {}, winner: null, auto: false, timer: { status: "idle", totalMs: 0, leftMs: 0, cueMs: 0 } };
}

/** Puts the quiz and its saved game in place, plays it and goes to the leaderboard after the last round. */
async function toBoard(page: Page, game: object): Promise<void> {
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [QUIZ]);
  await page.evaluate(({ key, value }) => { localStorage.setItem(key, value); }, { key: `quizzard-quiz:v1:game.${QUIZ_ID}`, value: JSON.stringify(game) });
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await tool(page).locator("[data-play-quiz]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "title");
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  await switchHeroesOn(page); // a game has them off until the host switches them on over the teams (H-15)
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end");
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-jump-screen="board"]').click();
  await expect(shown(page)).toHaveAttribute("data-view", "board");
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`no serious accessibility problem in the shootout: the opening, the answer screen on the stage, the panel and in the room, the tie after it (${colorScheme})`, async ({ page }) => {
    test.slow(); // the opening plays to its end and six axe runs
    await page.emulateMedia({ colorScheme });
    await toBoard(page, savedGame(["Owls", "Foxes", "Bears"], [5, 5, 2]));
    await next(page);
    await expect(shown(page)).toHaveAttribute("data-view", "shootout");
    await expect(shown(page)).toHaveAttribute("data-scene", "done", { timeout: 8000 });
    await axe(page, "opening");

    // Question 1: both a year away — both closest, still level. Checked with a number typed, before the reveal.
    await next(page, 2);
    const answer = stage(page).locator('[data-view="shootout-answer"]');
    await guess(answer, "t1", "1990");
    await axe(page, "answer screen, the host's entry");

    // The room's window, opened from the menu (a phone has no bar button): the panel and the room.
    const opened = page.context().waitForEvent("page");
    await page.keyboard.press("KeyM");
    await menu(page).locator('[data-menu="audience"]').click();
    const audience = await opened;
    const room = audience.locator('.qp-stage[data-stage="live"] [data-view="shootout-answer"]');
    await expect(room).toBeVisible();
    await axe(page, "host panel, answer screen");
    await axe(audience, "room, answer screen");
    const controls = panel(page).locator(".qp-host-controls");
    await guess(controls, "t2", "1988");
    await panel(page).locator('[data-control="next"]').click();
    await expect(room.locator("[data-shoot-result]")).toHaveText("Still level — next question.");
    await axe(audience, "room, answer revealed");
    await audience.close();
    await expect(panel(page)).toHaveCount(0);

    // Question 2 nobody answers, question 3 both get right: used up, the tie screen between the two.
    await next(page, 2);
    await answer.locator('[data-shoot-none="t1"]').click();
    await answer.locator('[data-shoot-none="t2"]').click();
    await next(page, 3);
    await answer.locator('[data-shoot-right="t1"]').click();
    await answer.locator('[data-shoot-right="t2"]').click();
    await next(page, 2);
    const tie = stage(page).locator('[data-view="tie"]');
    await expect(tie.locator("[data-tie-ran-out]")).toBeVisible();
    await expect(tie.locator("[data-tie-team]")).toHaveCount(2);
    await axe(page, "tie after the tiebreak questions");
  });
}
