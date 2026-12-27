import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { switchHeroesOn } from "./support/quiz-ux.ts";
import { tool } from "./support/quiz-desk.ts";

// Heroes in the shootout (TIEBREAK-PLAN §6, TB-08). The opening: the level teams' heroes squeezed on a gold block "1",
// then one by one they walk to their marks on a chalk line (`data-scene` run → done); a first draw shows them on the
// line; previews stand still; the host moving on mid-march stops it. An answer: a small still hero in each team's row;
// at the reveal the teams that scored cheer and the others sulk for a moment, a team knocked out trudges once; the
// winner cheers on with the crown over its hero, and holds the trophy on the podium. The room's window plays it too.
// With the heroes off no heroes' element is drawn. The fit: nothing overlaps or leaves the canvas at four stage
// sizes with 2, 3, 6 and 13 level teams of 40-character names, also in the middle of the march.
const root = (page: Page) => page.locator('[data-miniapp="quiz"]');
const stage = (page: Page) => page.locator('.qp-stage[data-stage="live"]');
const shown = (page: Page) => stage(page).locator(".qp-view");
const menu = (page: Page) => page.locator('[data-dialog="menu"]');
const next = async (page: Page, times = 1): Promise<void> => { for (let n = 0; n < times; n += 1) await page.keyboard.press("Space"); };

const QUIZ_ID = "shootout-heroes";
const ROUND_DEFAULTS = { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" };
const QUIZ = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: QUIZ_ID, name: "Shootout night", createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-01T10:00:00.000Z", language: "en", settings: { teams: 3 },
    rounds: [
      { id: "r1", kind: "standard", name: "History", defaults: ROUND_DEFAULTS, questions: [{ id: "r1q", kind: "text", prompt: "A question of History?", answer: { type: "open", text: "Yes" } }] },
      {
        id: "tb", kind: "tiebreak", name: "Tiebreak", defaults: ROUND_DEFAULTS,
        questions: [
          { id: "tq1", kind: "text", prompt: "In what year did the Berlin Wall fall?", answer: { type: "number", value: 1989 } },
          { id: "tq2", kind: "text", prompt: "How many bones has an adult?", answer: { type: "number", value: 206 } },
        ],
      },
    ],
  },
};

/** A saved game on the title screen: teams t1… named by `names` with these points in the one round. */
function savedGame(names: readonly string[], points: readonly number[]): object {
  const teams = names.map((name, index) => ({ id: `t${String(index + 1)}`, name }));
  const scores = { r1: Object.fromEntries(points.map((value, index) => [`t${String(index + 1)}`, value])) };
  return { v: 1, index: 0, step: 0, teams, nextTeam: teams.length + 1, scores, bonus: {}, winner: null, auto: false, timer: { status: "idle", totalMs: 0, leftMs: 0, cueMs: 0 } };
}

/**
 * Puts the quiz and its saved game in place, plays it — the heroes switched on over the teams (H-15: a game has them
 * off until then), unless `heroes` is false — and goes to the leaderboard after the last round.
 */
async function toBoard(page: Page, game: object, heroes = true): Promise<void> {
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [QUIZ]);
  await page.evaluate(({ key, value }) => { localStorage.setItem(key, value); }, { key: `quizzard-quiz:v1:game.${QUIZ_ID}`, value: JSON.stringify(game) });
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await tool(page).locator("[data-play-quiz]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "title");
  if (heroes) {
    await page.keyboard.press("Space");
    await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
    await switchHeroesOn(page);
    await expect(shown(page)).toHaveAttribute("data-hero-mode", "end");
  }
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-jump-screen="board"]').last().click();
  await expect(shown(page)).toHaveAttribute("data-view", "board");
}

/** Types a team's number into its field on the stage and leaves the field: Space is "next" again. */
async function guess(scope: Locator, teamId: string, text: string): Promise<void> {
  const field = scope.locator(`[data-shoot-field="${teamId}"]`);
  await field.fill(text);
  await field.press("Enter");
  await field.blur();
}

/** What each hero's art in a part of the page plays, in order. */
const anims = (scope: Locator): Promise<string[]> => scope.locator(".qh-figure > .ch").evaluateAll((arts) => arts.map((art) => (art as SVGElement).dataset["anim"] ?? ""));

/** The running animations inside a part of the page (CSS and Web Animations). */
const running = (scope: Locator): Promise<number> => scope.evaluate((element) => document.getAnimations().filter((animation) => {
  const target = (animation.effect as KeyframeEffect | null)?.target;
  return animation.playState === "running" && target instanceof Element && element.contains(target);
}).length);

/** Each hero's transform on the opening's line ("none" = on its mark). */
const transforms = (scope: Locator): Promise<string[]> => scope.locator(".qh-shoot-mark > .qh-figure").evaluateAll((all) => all.map((figure) => getComputedStyle(figure).transform));

test("the opening: the level teams' heroes squeeze on the block, then walk to their marks on the line, once", async ({ page }) => {
  await toBoard(page, savedGame(["Owls", "Foxes", "Bears"], [5, 5, 2]));
  await next(page);
  const intro = stage(page).locator('[data-view="shootout"]');
  await expect(intro).toHaveAttribute("data-hero-mode", "play");
  await expect(intro).toHaveAttribute("data-scene", "run");
  await expect(intro.locator(".qh-shoot-mark > .qh-figure")).toHaveCount(2);
  await expect(intro.locator('.qh-shoot > .qh-block[data-place="1"]')).toHaveText("1");
  // On the block first: the heroes stand off their marks.
  expect((await transforms(intro)).every((transform) => transform !== "none")).toBe(true);
  await expect(intro.locator(".qh-shoot-caption")).toHaveText("Tiebreak! Owls and Foxes step up to the line.");
  await expect(stage(page).locator("[data-qh-status]")).toHaveText("Tiebreak! Owls and Foxes step up to the line.");
  // With heroes the heading does not come in by itself: the heroes are the entrance.
  expect(await intro.locator(".qp-shoot-title").evaluate((title) => title.getAnimations().length)).toBe(0);
  await expect(intro).toHaveAttribute("data-scene", "done", { timeout: 6000 });
  expect(await transforms(intro)).toEqual(["none", "none"]);
  expect(await anims(intro)).toEqual(["idle", "idle"]);
  // Drawn again (a reload): the end state, on the line.
  await page.reload();
  await expect(shown(page)).toHaveAttribute("data-view", "shootout");
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end");
  await expect(shown(page).locator(".qh-shoot-mark > .qh-figure")).toHaveCount(2);
  expect(await transforms(shown(page))).toEqual(["none", "none"]);
  await expect(shown(page)).not.toHaveAttribute("data-scene", /.*/);
});

test("the host moves on during the march: it stops, and the next screen has no heroes", async ({ page }) => {
  await toBoard(page, savedGame(["Owls", "Foxes", "Bears"], [5, 5, 5]));
  await next(page);
  await expect(shown(page)).toHaveAttribute("data-scene", "run");
  await next(page);
  await expect(stage(page).locator("[data-slide-title]")).toHaveText("Tiebreak · Question 1");
  await expect(stage(page).locator("[data-qh]")).toHaveCount(0);
  await expect(stage(page).locator("[data-qh-status]")).toHaveText("");
  expect(await page.evaluate(() => document.getAnimations().filter((animation) => {
    const target = (animation.effect as KeyframeEffect | null)?.target;
    return target instanceof Element && !target.isConnected && animation.playState === "running";
  }).length)).toBe(0);
});

test("an answer in numbers: at the reveal the scorers cheer and the one knocked out trudges; the winner cheers on with the crown and takes the trophy", async ({ page }) => {
  await toBoard(page, savedGame(["Owls", "Foxes", "Bears"], [5, 5, 5]));
  await next(page, 3);
  const answer = stage(page).locator('[data-view="shootout-answer"]');
  await expect(answer.locator(".qp-shoot-hero > .qh-figure")).toHaveCount(3);
  await guess(answer, "t1", "1990");
  await guess(answer, "t2", "1988");
  await guess(answer, "t3", "2000");
  // Before the reveal the heroes give nothing away.
  expect(await anims(answer)).toEqual(["", "", ""]);
  await next(page);
  await expect(answer.locator("[data-shoot-result]")).toHaveText("Out: Bears");
  expect(await anims(answer)).toEqual(["cheer", "cheer", "trudge"]);
  await expect.poll(() => anims(answer), { timeout: 4000 }).toEqual(["", "", ""]);
  await expect(answer.locator(".qp-tie-crown")).toHaveCount(0);

  await next(page, 2);
  await guess(answer, "t1", "200");
  await guess(answer, "t2", "210");
  // Bears, out on the first question, stand still in their dimmed row.
  expect(await anims(answer)).toEqual(["", "", ""]);
  await next(page);
  await expect(answer.locator("[data-shoot-result]")).toHaveText("Foxes win the tiebreak!");
  expect(await anims(answer)).toEqual(["sulk", "cheer", ""]);
  await expect(answer.locator('[data-shoot-team="t2"] .qp-shoot-hero > .qp-tie-crown')).toBeVisible();
  await expect(answer.locator(".qp-tie-crown")).toHaveCount(1);
  if (process.env["LOOK"]) await page.screenshot({ path: `${process.env["LOOK"]}/heroes-shootout-answer.png` });
  await expect.poll(() => anims(answer), { timeout: 4000 }).toEqual(["", "cheer", ""]);

  await next(page);
  const final = shown(page);
  await expect(final).toHaveAttribute("data-view", "final");
  await expect(final.locator('.qp-podium-team[data-rank="1"]')).toHaveAttribute("data-podium-team", "t2");
  await expect(final.locator('.qp-podium-step[data-rank="1"] .ch .qh-cup')).toHaveCount(1);
});

test("right and wrong marks: a miss sulks, the winner's crown; the heroes off draw no heroes' element", async ({ page }) => {
  await toBoard(page, savedGame(["Owls", "Foxes"], [5, 5]), false);
  await next(page, 3);
  const answer = stage(page).locator('[data-view="shootout-answer"]');
  await guess(answer, "t1", "1989");
  await answer.locator('[data-shoot-none="t2"]').click();
  await next(page);
  await expect(answer.locator("[data-shoot-result]")).toHaveText("Owls win the tiebreak!");
  await expect(stage(page).locator("[data-qh]")).toHaveCount(0);
  await expect(answer.locator(".qp-shoot-hero").first()).toBeHidden();
  await expect(answer.locator(".qp-tie-crown")).toHaveCount(0);
});

test("presenter mode: the room's window plays the opening, the host's preview stands still", async ({ page, context, isMobile }) => {
  test.skip(isMobile, "the audience window is a wide screen's tool");
  await page.setViewportSize({ width: 1280, height: 860 });
  await toBoard(page, savedGame(["Owls", "Foxes"], [5, 5]));
  const opened = context.waitForEvent("page");
  await page.locator('.qp-bar [data-control="audience"]').click();
  const audience = await opened;
  await expect(shown(audience)).toHaveAttribute("data-view", "board");
  // The room's window has its heroes before the host moves on (else it arrives without them).
  await expect(shown(audience)).toHaveAttribute("data-hero-mode", "end");
  await next(page);
  const room = shown(audience);
  await expect(room).toHaveAttribute("data-view", "shootout");
  await expect(room).toHaveAttribute("data-hero-mode", "play");
  await expect(room).toHaveAttribute("data-scene", "done", { timeout: 8000 });
  expect(await transforms(room)).toEqual(["none", "none"]);
  const preview = page.locator('[data-card="now"]');
  await expect(preview.locator(".qh-shoot")).toHaveClass(/qh-still/);
  await expect(preview.locator(".qh-shoot-mark > .qh-figure")).toHaveCount(2);
  await expect.poll(() => running(preview)).toBe(0);
  await audience.close();
});

/** A name of 40 characters: the longest a team can have. */
const longName = (index: number): string => `Team ${String(index + 1)} of the very long names, 2026!!!`.padEnd(40, "!").slice(0, 40);

/** What overlaps or leaves its place: a hero off the stage's box, the stage over a text, anything outside the canvas, a cut body. */
const misplaced = (page: Page): Promise<string[]> => shown(page).evaluate((view) => {
  const frame = view.closest(".qp-canvas")?.getBoundingClientRect();
  const box = (element: Element): DOMRect => element.getBoundingClientRect();
  const inside = (inner: DOMRect, outer: DOMRect | undefined): boolean => outer === undefined || (inner.left >= outer.left - 1 && inner.right <= outer.right + 1 && inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1);
  const meet = (a: DOMRect, b: DOMRect): boolean => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const problems: string[] = [];
  const body = view.querySelector(".qp-shoot-body");
  if (body !== null && body.scrollHeight > body.clientHeight + 1) problems.push("the body is cut");
  const heroStage = view.querySelector(".qh-shoot");
  for (const figure of view.querySelectorAll(".qh-figure")) {
    const place = figure.closest(".qh-shoot, .qp-shoot-row");
    const [inner, outer] = [box(figure), place === null ? undefined : box(place)];
    if (place !== null && !inside(inner, outer)) problems.push(`a hero is outside its ${place.className}: ${JSON.stringify([inner, outer])}`);
  }
  // Thirteen rows on an upright phone scroll rather than shrink below the stage's least readable size (M-01c, DECISIONS
  // 2026-12-01): then the list must stand inside the canvas, and its rows are reached by scrolling it.
  const scrolled = (part: Element): boolean => {
    const list = part.closest(".qp-shoot-rows");
    return part.matches(".qp-shoot-row") && list !== null && list.scrollHeight > list.clientHeight + 1;
  };
  const parts = [...view.querySelectorAll(".qp-view-head, .qp-shoot-rules, .qp-shoot-tracker, .qh-shoot-caption, .qp-shoot-rows, .qp-shoot-row, .qh-shoot")];
  for (const part of parts.filter((one) => !scrolled(one))) {
    if (!inside(box(part), frame)) problems.push(`${part.className} is outside the canvas`);
    if (heroStage !== null && part !== heroStage && meet(box(part), box(heroStage))) problems.push(`the heroes' stage covers ${part.className}`);
  }
  return problems;
});

for (const [width, height] of [[1280, 720], [1920, 1080], [390, 844], [844, 390]] as const) {
  test.describe(`${String(width)} × ${String(height)}`, () => {
    test.skip(({ isMobile, browserName }) => isMobile || browserName !== "chromium", "the fit sets its own window sizes: the Chromium project runs it");
    test.use({ viewport: { width, height } });

    for (const count of [2, 3, 6, 13]) {
      test(`${String(count)} level teams with 40-character names: nothing overlaps or leaves the canvas, also in the middle of the march`, async ({ page }) => {
        const names = Array.from({ length: count }, (_unused, index) => longName(index));
        await toBoard(page, savedGame(names, names.map(() => 5)));
        await next(page);
        await expect(shown(page)).toHaveAttribute("data-scene", "run");
        await page.waitForTimeout(1900);
        expect(await misplaced(page)).toEqual([]);
        await expect(shown(page)).toHaveAttribute("data-scene", "done", { timeout: 6000 });
        if (process.env["LOOK"]) await page.screenshot({ path: `${process.env["LOOK"]}/heroes-shootout-${String(count)}-${String(width)}x${String(height)}.png` });
        expect(await misplaced(page)).toEqual([]);
        await next(page, 2);
        await expect(shown(page).locator(".qp-shoot-hero > .qh-figure")).toHaveCount(count);
        expect(await misplaced(page)).toEqual([]);
      });
    }
  });
}
