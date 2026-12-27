import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { switchHeroesOn } from "./support/quiz-ux.ts";
import { tool } from "./support/quiz-desk.ts";

// Long team names (TB-11, DECISIONS 2026-12-01): every default hero name reads in full on every screen of the
// player that names the teams — the teams list (its fields), score entry, the break's standings, the board and its
// heroes' name tags, the scores table (S), the tiebreak's opening and answer rows, the tie screen and the final — at 1280 × 720,
// 1920 × 1080, 390 × 844 and 844 × 390 with 2 to 13 teams, and in the host panel of presenter mode. A name is cut
// when its text reaches past its box (`scrollWidth > clientWidth`); a name that does not fit is drawn smaller
// (views/name-fit.ts). Each game here has only ducks named "Big Quizzard", "Big Quizzard (2)" … "Big Quizzard (13)":
// the duck's default names before it became Farty (DECISIONS 2026-12-01), longer than every default name now
// ("Resident (13)"), and what a save from 0.42 still carries (kept as typed names). Every team has the same points: the
// board after the last round leads into the tiebreak with all of them. Games are seeded as saved games.
const root = (page: Page) => page.locator('[data-miniapp="quiz"]');
const stage = (page: Page) => page.locator('.qp-stage[data-stage="live"]');
const shown = (page: Page) => stage(page).locator(".qp-view");
const menu = (page: Page) => page.locator('[data-dialog="menu"]');
const panel = (page: Page) => page.locator("[data-panel]");

const QUIZ_ID = "names-night";
const DEFAULTS = { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" };
const QUIZ = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: QUIZ_ID, name: "Names night", createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-01T10:00:00.000Z", language: "en", settings: { teams: 4 },
    rounds: [
      { id: "r1", kind: "standard", name: "History", defaults: DEFAULTS, questions: [{ id: "q1", kind: "text", prompt: "A question of History?", answer: { type: "open", text: "Yes" } }] },
      { id: "tb", kind: "tiebreak", name: "Tiebreak", defaults: DEFAULTS, questions: [{ id: "tq1", kind: "text", prompt: "In what year did the Berlin Wall fall?", answer: { type: "number", value: 1989 } }] },
    ],
  },
};

/** The default name of team `index` (0 = the first) in a game of ducks. */
const duckName = (index: number): string => (index === 0 ? "Big Quizzard" : `Big Quizzard (${String(index + 1)})`);

/** A saved game on the title screen: `count` ducks with their default names, 5 points each in round 1. */
function savedGame(count: number): object {
  const teams = Array.from({ length: count }, (_unused, index) => ({ id: `t${String(index + 1)}`, name: duckName(index), hero: "duck", colour: index }));
  const scores = { r1: Object.fromEntries(teams.map((team) => [team.id, 5])) };
  return { v: 1, index: 0, step: 0, teams, nextTeam: count + 1, scores, bonus: {}, winner: null, auto: false, timer: { status: "idle", totalMs: 0, leftMs: 0, cueMs: 0 } };
}

/** Puts the quiz and a saved game of `count` ducks in place and plays it: the heroes switched on over the teams, here. */
async function playSaved(page: Page, count: number): Promise<void> {
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [QUIZ]);
  await page.evaluate(({ key, value }) => { localStorage.setItem(key, value); }, { key: `quizzard-quiz:v1:game.${QUIZ_ID}`, value: JSON.stringify(savedGame(count)) });
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await tool(page).locator("[data-play-quiz]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "title");
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  await switchHeroesOn(page); // a game has them off until the host switches them on over the teams (H-15)
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end");
}

/** Jumps by the menu to the first screen `name` (the view's id starts with it: the teams' is "teams-view"). */
async function jump(page: Page, name: string): Promise<void> {
  await page.keyboard.press("KeyM");
  await menu(page).locator(`[data-jump-screen="${name}"]`).first().click();
  await expect(shown(page)).toHaveAttribute("data-view", new RegExp(`^${name}`));
}

/** Waits for the player's entrances and the heroes' scenes to end: names are measured where they stay. */
async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((animation) => !(animation instanceof CSSAnimation && animation.animationName.startsWith("qp-")) || animation.playState === "finished"));
  await page.waitForFunction(() => [...document.querySelectorAll("[data-scene]")].every((scene) => scene.getAttribute("data-scene") !== "run"), undefined, { timeout: 15_000 });
}

/**
 * The names cut at their end inside a part of the page: every shown element whose text (a field's value) is one
 * name and that clips its text, wider than its box. A scroll box (the scores table) is not a cut.
 */
const cutNames = (scope: Locator): Promise<string[]> => scope.evaluate((element) => [...element.querySelectorAll<HTMLElement>("*")].flatMap((part) => {
  const text = part instanceof HTMLInputElement ? part.value : part.textContent;
  if (!/^Big Quizzard( \(\d+\))?$/.test(text.trim()) || part.classList.contains("qp-visually-hidden") || part.clientWidth === 0 || !part.checkVisibility()) return [];
  const overflow = getComputedStyle(part).overflowX;
  if (!(part instanceof HTMLInputElement) && overflow !== "hidden" && overflow !== "clip") return [];
  return part.scrollWidth > part.clientWidth ? [`${part.className}: "${text}" ${String(part.scrollWidth)} > ${String(part.clientWidth)}`] : [];
}));

/** Expects `count` names of the game shown in a part of the page (by these selectors), none of them cut. */
async function expectWhole(scope: Locator, selector: string, count: number, where: string): Promise<void> {
  await expect(scope.locator(selector), where).toHaveCount(count);
  expect(await cutNames(scope), where).toEqual([]);
}

/** The views' name selectors whose count is the game's teams. */
const NAME = {
  teams: ".qp-team-field", score: ".qp-score-name", break: ".qp-break-name", board: ".qp-board-name",
  opening: ".qp-shoot-track-name", answer: ".qp-shoot-name", tie: ".qp-tie-name",
} as const;

/** Every screen that names the teams, from the teams list to the final, checked for cut names. */
async function walk(page: Page, count: number): Promise<void> {
  await jump(page, "teams");
  await settle(page);
  await expectWhole(shown(page), NAME.teams, count, "teams");
  await jump(page, "score");
  // An upright or a small stage shows the answers first; Next shows the points.
  if (!(await shown(page).locator('[data-focus="score:t1:more"]').isVisible())) await page.keyboard.press("Space");
  await settle(page);
  await expectWhole(shown(page), NAME.score, count, "score entry");
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-break="5"]').click();
  await settle(page);
  await expectWhole(stage(page).locator("[data-curtain-box]"), NAME.break, count, "break");
  await page.locator("[data-break-end]").click();
  await jump(page, "board");
  await settle(page);
  await expectWhole(shown(page), NAME.board, count, "board");
  await page.keyboard.press("KeyS");
  await expectWhole(page.locator('[data-dialog="scores"]'), "[data-table-team]", count, "scores table");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "shootout");
  await settle(page);
  await expectWhole(shown(page), NAME.opening, count, "tiebreak opening");
  await page.keyboard.press("Space");
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "shootout-answer");
  await settle(page);
  await expectWhole(shown(page), NAME.answer, count, "tiebreak answers");
  await shown(page).locator("[data-shoot-skip]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "tie");
  await settle(page);
  await expectWhole(shown(page), NAME.tie, count, "tie");
  // (On a phone thirteen rows reach below the stage: the button is pressed where it is.)
  await shown(page).locator('[data-pick-winner="t1"]').dispatchEvent("click");
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "final");
  await settle(page);
  expect(await cutNames(shown(page)), "final").toEqual([]);
}

for (const [width, height] of [[1280, 720], [1920, 1080], [390, 844], [844, 390]] as const) {
  test.describe(`${String(width)} × ${String(height)}`, () => {
    test.skip(({ isMobile, browserName }) => isMobile || browserName !== "chromium", "the check sets its own window sizes: the Chromium project runs it");
    // The scenes show their end at once: the names are the same, the walk is quicker.
    test.use({ viewport: { width, height }, reducedMotion: "reduce" });

    for (let count = 2; count <= 13; count += 1) {
      test(`${String(count)} teams: every default name whole on every screen`, async ({ page }) => {
        test.slow();
        await playSaved(page, count);
        await walk(page, count);
      });
    }
  });
}

for (const [width, height] of [[1280, 720], [1920, 1080]] as const) {
  test.describe(`presenter mode ${String(width)} × ${String(height)}`, () => {
    test.skip(({ isMobile, browserName }) => isMobile || browserName !== "chromium", "the check sets its own window sizes: the Chromium project runs it");
    test.use({ viewport: { width, height } });

    test("13 teams: the host panel's teams fields and score entry show every default name whole", async ({ page, context }) => {
      await playSaved(page, 13);
      await jump(page, "teams");
      const opened = context.waitForEvent("page");
      await page.keyboard.press("KeyM");
      await menu(page).locator('[data-menu="audience"]').click();
      const audience = await opened;
      const controls = panel(page).locator(".qp-host-controls");
      await expect(shown(audience)).toHaveAttribute("data-view", "teams-view");
      await settle(page);
      await expectWhole(controls, NAME.teams, 13, "panel: teams");
      await page.keyboard.press("KeyM");
      await menu(page).locator('[data-jump-screen="score"]').first().click();
      await expect(controls.locator(NAME.score)).toHaveCount(13);
      await settle(page);
      await expectWhole(controls, NAME.score, 13, "panel: score entry");
      await audience.close();
    });
  });
}
