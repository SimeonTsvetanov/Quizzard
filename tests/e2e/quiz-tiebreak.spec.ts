import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { tool } from "./support/quiz-desk.ts";

// The shootout on stage with the heroes off (TIEBREAK-PLAN §5, TB-07): when two or more teams are level on first
// place after the last round, "Tiebreak!" opens, then the tiebreak questions one at a time — the host types each
// team's number (or marks right and wrong) and the closest wins; the room sees the numbers as they come in but the
// result only at the reveal. Knock-outs from three teams, the tie screen when the questions are used up or skipped
// (with Undo), the host panel and the room's window, the jump menu and the scores table without the tiebreak, the
// language switched mid-shootout, and the fit at four stage sizes. Games are seeded as saved games.
const root = (page: Page) => page.locator('[data-miniapp="quiz"]');
const stage = (page: Page) => page.locator('.qp-stage[data-stage="live"]');
const shown = (page: Page) => stage(page).locator(".qp-view");
const menu = (page: Page) => page.locator('[data-dialog="menu"]');
const next = async (page: Page, times = 1): Promise<void> => { for (let n = 0; n < times; n += 1) await page.keyboard.press("Space"); };

const QUIZ_ID = "tiebreak-night";
const ROUND_DEFAULTS = { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" };

/** A quiz of one round and a tiebreak: 1989, an unfinished one (left out of the game), 206, and an open answer. */
function quizFile(withTiebreak = true, seconds = 30): object {
  const tiebreak = {
    id: "tb", kind: "tiebreak", name: "Tiebreak", defaults: { ...ROUND_DEFAULTS, seconds },
    questions: [
      { id: "tq1", kind: "text", prompt: "In what year did the Berlin Wall fall?", answer: { type: "number", value: 1989 } },
      { id: "tq0", kind: "text", prompt: "", answer: { type: "number" } },
      { id: "tq2", kind: "text", prompt: "How many bones has an adult?", answer: { type: "number", value: 206 }, explanation: "Babies have about 300." },
      { id: "tq3", kind: "text", prompt: "Name the longest river in Africa.", answer: { type: "open", text: "The Nile" } },
    ],
  };
  const history = { id: "r1", kind: "standard", name: "History", defaults: ROUND_DEFAULTS, questions: [{ id: "r1q", kind: "text", prompt: "A question of History?", answer: { type: "open", text: "Yes" } }] };
  return {
    format: "quizzard-quiz", version: 1, media: [],
    quiz: { id: QUIZ_ID, name: "Tiebreak night", createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-01T10:00:00.000Z", language: "en", settings: { teams: 3 }, rounds: withTiebreak ? [history, tiebreak] : [history] },
  };
}

/** A saved game on the title screen, heroes off: teams t1… named by `names` with these points in the one round. */
function savedGame(names: readonly string[], points: readonly number[], auto = false): object {
  const teams = names.map((name, index) => ({ id: `t${String(index + 1)}`, name }));
  const scores = { r1: Object.fromEntries(points.map((value, index) => [`t${String(index + 1)}`, value])) };
  return { v: 1, index: 0, step: 0, teams, nextTeam: teams.length + 1, scores, bonus: {}, winner: null, auto, heroes: false, timer: { status: "idle", totalMs: 0, leftMs: 0, cueMs: 0 } };
}

/** Whether a quiz file of {@link quizFile} has the tiebreak (with its unfinished question). */
const withTiebreakOf = (file: object): boolean => JSON.stringify(file).includes('"kind":"tiebreak"');

/** Puts the quiz and its saved game in place, plays it and goes to the leaderboard after the last round. */
async function toBoard(page: Page, game: object, file: object = quizFile()): Promise<void> {
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [file]);
  await page.evaluate(({ key, value }) => { localStorage.setItem(key, value); }, { key: `quizzard-quiz:v1:game.${QUIZ_ID}`, value: JSON.stringify(game) });
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await tool(page).locator("[data-play-quiz]").click();
  // The unfinished tiebreak question is listed first; it is left out of the game.
  if (withTiebreakOf(file)) await page.locator("[data-unfinished-go]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "title");
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-jump-screen="board"]').last().click();
  await expect(shown(page)).toHaveAttribute("data-view", "board");
}

/** Types a team's number into its field on the stage (or the panel) and leaves the field: Space is "next" again. */
async function guess(scope: Locator, teamId: string, text: string): Promise<void> {
  const field = scope.locator(`[data-shoot-field="${teamId}"]`);
  await field.fill(text);
  await field.press("Enter");
  await field.blur();
}

const answerView = (page: Page) => stage(page).locator('[data-view="shootout-answer"]');
const dots = (scope: Locator, teamId: string): Promise<(string | null)[]> => scope.locator(`[data-track-team="${teamId}"] .qp-shoot-dot`).evaluateAll((all) => all.map((dot) => dot.getAttribute("data-dot")));

test("two teams level: the opening, a question nobody answers, then numbers — the result only at the reveal — and the closest wins", async ({ page }) => {
  await toBoard(page, savedGame(["Owls", "Foxes", "Bears"], [5, 5, 2]));
  await next(page);
  const intro = stage(page).locator('[data-view="shootout"]');
  await expect(intro.locator(".qp-heading")).toHaveText("Tiebreak!");
  await expect(intro).toContainText("2 teams are level on 5 points");
  await expect(intro).toContainText("the closest answer wins it");
  await expect(intro).not.toContainText("is out");
  // Without heroes the heading itself comes in.
  expect(await intro.locator(".qp-shoot-title").evaluate((title) => title.getAnimations().map((one) => (one as CSSAnimation).animationName))).toEqual(["qp-shoot-in"]);
  await expect(intro.locator("[data-track-team]")).toHaveCount(2);
  await expect(intro.locator("[data-qh]")).toHaveCount(0);

  // The jump menu has no shootout tiles; the scores table no tiebreak column.
  await page.keyboard.press("KeyM");
  await expect(menu(page).locator('[data-jump-screen^="shootout"]')).toHaveCount(0);
  await expect(menu(page).locator("[data-jump-round]")).toHaveText(["1 · History"]);
  await page.keyboard.press("Escape");
  await page.keyboard.press("KeyS");
  await expect(page.locator(".qp-table thead th")).toHaveCount(3);
  await page.keyboard.press("Escape");

  // Question 1: no points, its place among the questions played; nobody answers, so nobody wins it.
  await next(page);
  await expect(stage(page).locator("[data-slide-title]")).toHaveText("Tiebreak · Question 1");
  await expect(stage(page).locator("[data-slide-points]")).toHaveCount(0);
  await next(page);
  await answerView(page).locator('[data-shoot-none="t1"]').click();
  await answerView(page).locator('[data-shoot-none="t2"]').click();
  await expect(answerView(page).locator('[data-shoot-none="t2"]')).toHaveAttribute("aria-pressed", "true");
  await next(page);
  await expect(answerView(page).locator("[data-shoot-result]")).toHaveText("Still level — next question.");
  await expect(answerView(page).locator("[data-scored], [data-out]")).toHaveCount(0);

  // The unfinished question is left out: the next one is "Question 2".
  await next(page);
  await expect(stage(page).locator("[data-slide-title]")).toHaveText("Tiebreak · Question 2");
  await next(page);
  const answer = answerView(page);
  await answer.locator('[data-shoot-field="t2"]').fill("1,000");
  await expect(answer.locator('[data-shoot-read="t2"]')).toHaveText("read as 1000");
  await guess(answer, "t2", "1,000");
  await guess(answer, "t1", "200");
  await expect(answer.locator("[data-scored], [data-out], [data-shoot-result], [data-shoot-answer]")).toHaveCount(0);
  expect(await dots(answer, "t1")).toEqual(["missed", "todo", "todo"]);
  await next(page);
  await expect(answer.locator("[data-shoot-answer]")).toContainText("206");
  await expect(answer.locator("[data-shoot-answer]")).toContainText("Babies have about 300.");
  await expect(answer.locator('[data-shoot-team="t1"]')).toHaveAttribute("data-scored", "");
  await expect(answer.locator('[data-shoot-team="t2"] .qp-shoot-verdict')).toHaveText("794 off");
  await expect(answer.locator("[data-shoot-result]")).toHaveText("Owls win the tiebreak!");
  expect(await dots(answer, "t1")).toEqual(["missed", "scored", "todo"]);

  // Decided: on to the podium, the tie screen never shows.
  await next(page);
  await expect(shown(page)).toHaveAttribute("data-view", "final");
  await expect(shown(page).locator('[data-podium-team][data-rank="1"]')).toContainText("Owls");
  await expect(shown(page).locator('[data-podium-team][data-rank="2"]')).toContainText("Foxes");

  // Back to the deciding question, a number changed: level again, the shootout goes on to a right/wrong question.
  await page.keyboard.press("ArrowLeft");
  await expect(answer.locator("[data-shoot-result]")).toHaveText("Owls win the tiebreak!");
  await guess(answer, "t1", "1000");
  await expect(answer.locator("[data-shoot-result]")).toHaveText("Still level — next question.");
  await next(page);
  await expect(stage(page).locator("[data-slide-title]")).toHaveText("Tiebreak · Question 3");
  await next(page);
  await expect(answer).toHaveAttribute("data-shoot-mode", "mark");
  await answer.locator('[data-shoot-right="t2"]').click();
  await answer.locator('[data-shoot-wrong="t1"]').click();
  await expect(answer.locator("[data-scored]")).toHaveCount(0);
  await next(page);
  await expect(answer.locator("[data-shoot-result]")).toHaveText("Foxes win the tiebreak!");
  await next(page);
  await expect(shown(page).locator('[data-podium-team][data-rank="1"]')).toContainText("Foxes");
});

test("reduced motion: “Tiebreak!” is there at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await toBoard(page, savedGame(["Owls", "Foxes"], [5, 5]));
  await next(page);
  const title = stage(page).locator('[data-view="shootout"] .qp-shoot-title');
  await expect(title).toBeVisible();
  expect(await title.evaluate((element) => element.getAnimations().length)).toBe(0);
});

test("three teams: a team that misses while the others score is out; questions used up → the tie screen between those still in", async ({ page }) => {
  await toBoard(page, savedGame(["Owls", "Foxes", "Bears"], [5, 5, 5]));
  await next(page);
  await expect(shown(page)).toContainText("a team that misses while others score is out");
  await next(page, 2);
  const answer = answerView(page);
  await guess(answer, "t1", "1990");
  await guess(answer, "t2", "1988");
  await guess(answer, "t3", "2000");
  await next(page);
  await expect(answer.locator("[data-shoot-result]")).toHaveText("Out: Bears");
  await expect(answer.locator('[data-shoot-team="t3"]')).toHaveAttribute("data-out", "");
  await next(page, 2);
  await expect(answer.locator('[data-shoot-team="t3"]')).toHaveAttribute("data-gone", "");
  await expect(answer.locator('[data-shoot-team="t3"]')).toContainText("Out");
  await expect(answer.locator('[data-shoot-team="t3"] input, [data-shoot-team="t3"] button')).toHaveCount(0);
  await guess(answer, "t1", "200");
  await guess(answer, "t2", "212");
  await next(page, 3);
  await answer.locator('[data-shoot-right="t1"]').click();
  await answer.locator('[data-shoot-right="t2"]').click();
  await next(page);
  await expect(answer.locator("[data-shoot-result]")).toHaveText("Still level — the tiebreak questions are used up.");
  await next(page);
  const tie = stage(page).locator('[data-view="tie"]');
  await expect(tie.locator("[data-tie-team]")).toHaveCount(2);
  await expect(tie.locator("[data-tie-team]").first()).toContainText("Owls");
  await expect(tie.locator("[data-tie-ran-out]")).toHaveText("The tiebreak questions are used up. Name the winner or add points.");
});

test("Skip to the tie screen, then Undo brings the shootout back", async ({ page }) => {
  await toBoard(page, savedGame(["Owls", "Foxes"], [5, 5]));
  await next(page, 3);
  await guess(answerView(page), "t1", "1990");
  await answerView(page).locator("[data-shoot-skip]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "tie");
  await expect(shown(page).locator(".qp-hint")).toHaveText("Name the winner or add points.");
  const strip = page.locator("[data-undo-strip]");
  await expect(strip).toContainText("Tiebreak questions skipped");
  await strip.locator("[data-undo]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "shootout-answer");
  await expect(answerView(page).locator('[data-shoot-field="t1"]')).toHaveValue("1990");
});

test("a reload mid-shootout comes back on the same answer with its numbers, its reveal and its tracker; a skip survives it, and the tie screen plays the questions again", async ({ page }) => {
  await toBoard(page, savedGame(["Owls", "Foxes"], [5, 5]));
  await next(page, 3);
  const answer = answerView(page);
  await answer.locator('[data-shoot-none="t1"]').click();
  await answer.locator('[data-shoot-none="t2"]').click();
  await next(page);
  await expect(answer.locator("[data-shoot-result]")).toHaveText("Still level — next question.");
  await next(page, 2);
  await guess(answer, "t1", "200");
  await guess(answer, "t2", "1,000");
  await page.reload();
  await expect(answer).toBeVisible();
  await expect(answer.locator(".qp-kicker")).toHaveText("Tiebreak · Question 2");
  await expect(answer.locator('[data-shoot-field="t1"]')).toHaveValue("200");
  await expect(answer.locator('[data-shoot-field="t2"]')).toHaveValue("1000");
  await expect(answer.locator("[data-shoot-result], [data-shoot-answer]")).toHaveCount(0);
  expect(await dots(answer, "t1")).toEqual(["missed", "todo", "todo"]);
  await next(page);
  await expect(answer.locator("[data-shoot-result]")).toHaveText("Owls win the tiebreak!");
  await page.reload();
  await expect(answer.locator("[data-shoot-result]")).toHaveText("Owls win the tiebreak!");
  expect(await dots(answer, "t1")).toEqual(["missed", "scored", "todo"]);

  // Skipped, reloaded: still on the tie screen; "Play the tiebreak questions" opens them again with the marks kept.
  await guess(answer, "t1", "1000");
  await answer.locator("[data-shoot-skip]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "tie");
  await page.reload();
  await expect(shown(page)).toHaveAttribute("data-view", "tie");
  await shown(page).locator("[data-shoot-replay]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "shootout");
  await next(page, 2);
  await expect(answer.locator('[data-shoot-none="t1"]')).toHaveAttribute("aria-pressed", "true");
});

test("no tiebreak questions: today's tie screen; level only on second place: straight to the podium", async ({ page }) => {
  await toBoard(page, savedGame(["Owls", "Foxes", "Bears"], [5, 5, 2]), quizFile(false));
  await next(page);
  await expect(shown(page)).toHaveAttribute("data-view", "tie");
  await expect(shown(page).locator(".qp-hint")).toHaveText("Name the winner or add points.");
  await toBoard(page, savedGame(["Owls", "Foxes", "Bears"], [7, 5, 5]));
  await next(page);
  await expect(shown(page)).toHaveAttribute("data-view", "final");
});

test("questions that run by themselves: time up → the answer before its reveal; “Tiebreak!” waits for the host", async ({ page }) => {
  test.slow();
  await toBoard(page, savedGame(["Owls", "Foxes"], [5, 5], true), quizFile(true, 3));
  await next(page);
  await page.waitForTimeout(1500);
  await expect(shown(page)).toHaveAttribute("data-view", "shootout");
  await next(page);
  await expect(stage(page).locator("[data-dial]")).toHaveAttribute("data-status", "running");
  await expect(answerView(page)).toBeVisible({ timeout: 10_000 });
  await expect(answerView(page).locator("[data-shoot-answer]")).toHaveCount(0);
});

test("the language switched mid-shootout keeps the numbers", async ({ page }) => {
  await toBoard(page, savedGame(["Owls", "Foxes"], [5, 5]));
  await next(page, 3);
  await guess(answerView(page), "t1", "1990");
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-lang="bg"]').click();
  await expect(answerView(page).locator(".qp-kicker")).toHaveText("Дузпи · Въпрос 1");
  await expect(answerView(page).locator('[data-shoot-field="t1"]')).toHaveValue("1990");
  await expect(answerView(page).locator('[data-shoot-none="t2"]')).toContainText("Без отговор");
});

test("the host panel: numbers typed there reach the room's window as they come in, the field keeps its caret, the result only at the reveal", async ({ page, context, isMobile }) => {
  test.skip(isMobile, "the audience window is a wide screen's tool");
  await page.setViewportSize({ width: 1280, height: 860 });
  await toBoard(page, savedGame(["Owls", "Foxes"], [5, 5]));
  await next(page, 3);
  const opened = context.waitForEvent("page");
  await page.locator('.qp-bar [data-control="audience"]').click();
  const audience = await opened;
  const room = audience.locator('.qp-stage[data-stage="live"] [data-view="shootout-answer"]');
  await expect(room).toBeVisible();
  const panel = page.locator("[data-panel] .qp-host-controls");
  const field = panel.locator('[data-shoot-field="t1"]');
  await field.fill("19");
  await field.press("Enter");
  await expect(room.locator('[data-shoot-guess="t1"]')).toHaveText("19");
  await field.pressSequentially("90");
  await field.press("Enter");
  await expect(field).toBeFocused();
  await expect(room.locator('[data-shoot-guess="t1"]')).toHaveText("1990");
  await expect(room.locator("input, button")).toHaveCount(0);
  await field.blur();
  await panel.locator('[data-shoot-none="t2"]').click();
  await expect(room.locator('[data-shoot-guess="t2"]')).toHaveText("No answer");
  await expect(room.locator("[data-scored], [data-shoot-result]")).toHaveCount(0);
  // The next screen the panel shows: the same answer revealed; after the reveal, the podium.
  await next(page);
  await expect(room.locator("[data-shoot-result]")).toHaveText("Owls win the tiebreak!");
  await expect(page.locator('[data-card="next"] [data-view="final"]')).toHaveCount(1);
  await audience.close();
});

/** A name of 40 characters: the longest a team can have. */
const longName = (index: number): string => `Team ${String(index + 1)} of the very long names, 2026!!!`.padEnd(40, "!").slice(0, 40);

/**
 * What lies outside the canvas, and whether the view's body is cut (too tall for its box even at its smallest). A part in
 * a list that scrolls (`data-scrolls`: whole names at the least readable size, M-01c, DECISIONS 2026-12-11) counts as
 * far as the list shows it, and the list must say that more waits below (`data-more`).
 */
const outside = (page: Page): Promise<string[]> => shown(page).evaluate((view) => {
  const frame = view.closest(".qp-canvas")?.getBoundingClientRect();
  const parts = [...view.querySelectorAll(".qp-view-head, .qp-shoot-row, .qp-shoot-track, .qp-shoot-host, .qp-shoot-field, .qp-shoot-prompt")];
  const body = view.querySelector(".qp-shoot-body");
  const isCut = body !== null && body.scrollHeight > body.clientHeight + 1;
  const hides = [...view.querySelectorAll<HTMLElement>("[data-scrolls]")].filter((list) => list.scrollTop + list.clientHeight < list.scrollHeight - 2 && !list.hasAttribute("data-more"));
  return [...(isCut ? ["the body is cut"] : []), ...hides.map((list) => `${list.className} hides rows without saying so`), ...parts.flatMap((part) => {
    const whole = part.getBoundingClientRect();
    const list = part.parentElement?.closest("[data-scrolls]")?.getBoundingClientRect();
    const rect = list ? new DOMRect(whole.left, Math.max(whole.top, list.top), whole.width, Math.max(0, Math.min(whole.bottom, list.bottom) - Math.max(whole.top, list.top))) : whole;
    if (rect.height <= 2) return [];
    return frame && (rect.left < frame.left - 1 || rect.right > frame.right + 1 || rect.top < frame.top - 1 || rect.bottom > frame.bottom + 1) ? [`${part.className} is outside the canvas`] : [];
  })];
});

/**
 * The lists of the view on show that scroll (`data-scrolls`, set by views/more-cue.ts, the code under test): each test
 * names the ones it expects, so a list wrongly marked as scrolling cannot hide a part outside its box (review 2026-12-12).
 */
const scrolling = (page: Page): Promise<string[]> => shown(page).evaluate((view) => [...view.querySelectorAll("[data-scrolls]")].map((list) => list.classList[0] ?? ""));

for (const [width, height] of [[1280, 720], [1920, 1080], [390, 844], [844, 390]] as const) {
  test.describe(`${String(width)} × ${String(height)}`, () => {
    test.skip(({ isMobile, browserName }) => isMobile || browserName !== "chromium", "the fit sets its own window sizes: the Chromium project runs it");
    test.use({ viewport: { width, height }, reducedMotion: "reduce" });

    for (const [count, colorScheme] of [[2, "dark"], [6, "light"], [13, "dark"]] as const) {
      test(`${String(count)} level teams with 40-character names (${colorScheme}): the opening and the host's answer screen fit, every field on the stage`, async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        const names = Array.from({ length: count }, (_unused, index) => longName(index));
        await toBoard(page, savedGame(names, names.map(() => 5)));
        await next(page);
        expect(await outside(page)).toEqual([]);
        expect(await scrolling(page)).toEqual([]);
        await next(page, 2);
        await expect(answerView(page).locator("[data-shoot-field]")).toHaveCount(count);
        if (process.env["LOOK"]) await page.screenshot({ path: `${process.env["LOOK"]}/shootout-${String(count)}-${String(width)}x${String(height)}.png` });
        expect(await outside(page)).toEqual([]);
        // Only a phone's rows of six or thirteen long names scroll; a TV's or a laptop's never do.
        expect(await scrolling(page)).toEqual(width < 900 && count >= 6 ? ["qp-shoot-rows"] : []);
        // Rows that do not fit (thirteen on an upright phone; whole long names on a phone on its side) scroll rather than
        // shrink below the stage's least readable size or cut a name (M-01c, DECISIONS 2026-12-01 and 2026-12-11): every
        // field is on the stage, reached by scrolling the list as the host does.
        for (const field of await answerView(page).locator("[data-shoot-field]").all()) {
          await field.scrollIntoViewIfNeeded();
          await expect(field).toBeInViewport();
        }
      });
    }
  });
}
