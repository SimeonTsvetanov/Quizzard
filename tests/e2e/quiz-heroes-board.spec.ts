import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { switchHeroesOn } from "./support/quiz-ux.ts";
import { tool } from "./support/quiz-desk.ts";

// Heroes on stage (docs/quiz-creator/HEROES-PLAN.md H-08): the board after a round. A hero stage beside the list
// plays the round's change once when the live stage arrives (`data-scene` run → done, `data-ops` of
// `data-ops-planned`), shows the end state on a first draw, stands still in previews; the stage's status line reads
// the standings out once per arrival. Games are seeded as saved games (the quiz's game key) and the board is
// reached by the menu's jump, which is an arrival.
const root = (page: Page) => page.locator('[data-miniapp="quiz"]');
const stage = (page: Page) => page.locator('.qp-stage[data-stage="live"]');
const shown = (page: Page) => stage(page).locator(".qp-view");
const heroStage = (scope: Locator) => scope.locator(".qh-stage");
const panel = (page: Page) => page.locator("[data-panel]");
const menu = (page: Page) => page.locator('[data-dialog="menu"]');

const QUIZ_ID = "heroes-board";
const round = (id: string, name: string) => ({
  id, kind: "standard", name, defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" },
  questions: [{ id: `${id}q`, kind: "text", prompt: `A question of ${name}?`, answer: { type: "open", text: "Yes" } }],
});
const QUIZ = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: { id: QUIZ_ID, name: "Board night", createdAt: "2026-11-30T10:00:00.000Z", updatedAt: "2026-11-30T10:00:00.000Z", language: "en", settings: { teams: 4 }, rounds: [round("r1", "History"), round("r2", "Music")] },
};

/** A saved game on the title screen: teams t1… named by `names`, points per round by team (in team order). */
function savedGame(names: readonly string[], scores: Readonly<Record<string, readonly number[]>>): object {
  const teams = names.map((name, index) => ({ id: `t${String(index + 1)}`, name }));
  const points = Object.fromEntries(Object.entries(scores).map(([roundId, list]) => [roundId, Object.fromEntries(list.map((value, index) => [`t${String(index + 1)}`, value]))]));
  return { v: 1, index: 0, step: 0, teams, nextTeam: teams.length + 1, scores: points, bonus: {}, winner: null, auto: false, timer: { status: "idle", totalMs: 0, leftMs: 0, cueMs: 0 } };
}

/** Puts the quiz and its saved game in place and plays it: the title on the stage. */
async function playSaved(page: Page, game: object): Promise<void> {
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [QUIZ]);
  await page.evaluate(({ key, value }) => { localStorage.setItem(key, value); }, { key: `quizzard-quiz:v1:game.${QUIZ_ID}`, value: JSON.stringify(game) });
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await tool(page).locator("[data-play-quiz]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "title");
  // A game has the heroes off until the host switches them on over the teams (H-15).
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  await switchHeroesOn(page);
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end"); // the heroes are here
}

/** Jumps to the board after round `nth` (0 = the first) by the menu: the live stage arrives there. */
async function toBoard(page: Page, nth: number): Promise<void> {
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-jump-screen="board"]').nth(nth).click();
  await expect(shown(page)).toHaveAttribute("data-view", "board");
}

/** The team on each place of a hero stage, best first. */
const places = (scope: Locator): Promise<string[]> => heroStage(scope).locator(".qh-actor").evaluateAll((actors) => actors
  .filter((actor) => (actor as HTMLElement).style.visibility !== "hidden")
  .sort((a, b) => Number((a as HTMLElement).dataset["place"]) - Number((b as HTMLElement).dataset["place"]))
  .map((actor) => (actor as HTMLElement).dataset["team"] ?? ""));

/** The animations running inside a part of the page (CSS and Web Animations). */
const running = (scope: Locator): Promise<number> => scope.evaluate((element) => document.getAnimations().filter((animation) => {
  const target = (animation.effect as KeyframeEffect | null)?.target;
  return animation.playState === "running" && target instanceof Element && element.contains(target);
}).length);

const NAMES = ["Owls", "Foxes", "Bears", "Moles"];

test("a change of places plays once to its end: every planned operation, nothing skipped, the actors on the new places, the standings read out once", async ({ page }) => {
  // After round 1: Owls 3, Foxes 2, Bears 1, Moles 0. Round 2: Moles 5 → Moles, Owls, Foxes, Bears.
  await playSaved(page, savedGame(NAMES, { r1: [3, 2, 1, 0], r2: [0, 0, 0, 5] }));
  await toBoard(page, 1);
  const board = shown(page);
  await expect(board).toHaveAttribute("data-hero-mode", "play");
  await expect(heroStage(board)).toHaveAttribute("data-scene", "run");
  const status = stage(page).locator("[data-qh-status]");
  await expect(status).toHaveText("After Music: 1. Moles, 2. Owls, 3. Foxes");
  await expect(status).toHaveAttribute("role", "status");
  await expect(heroStage(board)).toHaveAttribute("data-scene", "done", { timeout: 15_000 });
  await expect(heroStage(board)).not.toHaveAttribute("data-skipped", "");
  const planned = await heroStage(board).getAttribute("data-ops-planned");
  expect(Number(planned)).toBeGreaterThan(0);
  await expect(heroStage(board)).toHaveAttribute("data-ops", planned ?? "", { timeout: 10_000 });
  expect(await places(board)).toEqual(["t4", "t1", "t2", "t3"]);
  await expect(heroStage(board).locator(".qh-gain")).toHaveText(["+5"]);
  // One status line on the stage; leaving the board clears it, and coming back reads the standings again.
  await status.evaluate((line) => { line.setAttribute("data-was", ""); });
  await page.keyboard.press("Space");
  await expect(shown(page)).not.toHaveAttribute("data-view", "board");
  await expect(status).toHaveText("");
  await page.keyboard.press("ArrowLeft");
  await expect(shown(page)).toHaveAttribute("data-view", "board");
  await expect(stage(page).locator("[data-qh-status]")).toHaveCount(1);
  await expect(status).toHaveAttribute("data-was", "");
  await expect(status).toHaveText("After Music: 1. Moles, 2. Owls, 3. Foxes");
});

test("Next during a scene moves on at once and leaves no animation of the heroes running", async ({ page }) => {
  await playSaved(page, savedGame(NAMES, { r1: [3, 2, 1, 0], r2: [0, 0, 0, 5] }));
  await toBoard(page, 1);
  await expect(heroStage(shown(page))).toHaveAttribute("data-scene", "run");
  await expect.poll(() => running(stage(page))).toBeGreaterThan(0);
  await page.keyboard.press("Space");
  await expect(shown(page)).not.toHaveAttribute("data-view", "board");
  await expect(stage(page).locator(".qh-stage, .qh-actor")).toHaveCount(0);
  expect(await page.evaluate(() => document.getAnimations().filter((animation) => {
    const target = (animation.effect as KeyframeEffect | null)?.target;
    return animation.playState === "running" && target instanceof Element && target.closest(".qh-stage, .qh-fx") !== null;
  }).length)).toBe(0);
});

test("an unchanged order plays the standings scene: the heroes applaud, the points pop over those who gained them", async ({ page }) => {
  await playSaved(page, savedGame(NAMES, { r1: [3, 2, 1, 0], r2: [1, 1, 0, 0] }));
  await toBoard(page, 1);
  const board = shown(page);
  // A short scene: every hero on the stage claps once it starts (one operation each), nobody moves.
  await expect(heroStage(board)).toHaveAttribute("data-scene", "done", { timeout: 15_000 });
  await expect(heroStage(board)).toHaveAttribute("data-ops-planned", "4");
  await expect(heroStage(board)).toHaveAttribute("data-ops", "4");
  expect(await places(board)).toEqual(["t1", "t2", "t3", "t4"]);
  await expect(heroStage(board).locator(".qh-gain")).toHaveText(["+1", "+1"]);
  await expect(board.locator(".qh-caption")).toHaveText("Standings: 1. Owls · 2. Foxes · 3. Bears");
});

test("the first round with points is an entrance; a board before any points shows the teams in a row, waving", async ({ page }) => {
  await playSaved(page, savedGame(NAMES, { r1: [1, 3, 0, 2] }));
  await toBoard(page, 0);
  const board = shown(page);
  await expect(heroStage(board)).toHaveAttribute("data-scene", "run");
  await expect(heroStage(board)).toHaveAttribute("data-scene", "done", { timeout: 15_000 });
  expect(await places(board)).toEqual(["t2", "t4", "t1", "t3"]);
  // Round 2 has no points yet, but round 1 had: that board shows the same order at rest (nobody gained).
  await toBoard(page, 1);
  await expect(heroStage(shown(page))).not.toHaveAttribute("data-scene", "run");
  expect(await places(shown(page))).toEqual(["t2", "t4", "t1", "t3"]);

  await playSaved(page, savedGame(NAMES, {}));
  await toBoard(page, 0);
  const row = shown(page).locator(".qh-row");
  await expect(row.locator(".qh-row-item")).toHaveCount(4);
  await expect(row).toHaveAttribute("data-scene", "run");
  await expect(row.locator('.ch[data-anim="wave"]').first()).toBeVisible();
  await expect(row).toHaveAttribute("data-scene", "done");
  await expect(shown(page).locator(".qh-caption")).toHaveText("Everyone is here. Waiting for the first points.");
  await expect(shown(page).locator("[data-board-empty]")).toHaveText("No points yet");
});

test("shared places (H-14): a team that draws level with the leader climbs onto block 1 beside it; block 2 goes; every hero shows its points", async ({ page }) => {
  // After round 1: Owls 3, Foxes 2, Bears 1, Moles 0. Round 2: Foxes +1 → Owls and Foxes share 1st place.
  await playSaved(page, savedGame(NAMES, { r1: [3, 2, 1, 0], r2: [0, 1, 0, 0] }));
  await toBoard(page, 1);
  const board = shown(page);
  const block = (rank: number) => heroStage(board).locator(`.qh-block[data-place="${String(rank)}"]`);
  await expect(heroStage(board)).toHaveAttribute("data-scene", "run");
  await expect(block(2)).toBeVisible();
  await expect(heroStage(board)).toHaveAttribute("data-scene", "done", { timeout: 15_000 });
  await expect(block(2)).toBeHidden();
  expect(await places(board)).toEqual(["t1", "t2", "t3", "t4"]);
  const ranks = await heroStage(board).locator(".qh-actor").evaluateAll((actors) => actors.map((actor) => `${(actor as HTMLElement).dataset["team"] ?? ""}:${(actor as HTMLElement).dataset["rank"] ?? ""}`));
  expect(ranks.sort()).toEqual(["t1:1", "t2:1", "t3:3", "t4:4"]);
  // Both stand on block 1: their feet over its top, within its width.
  const top = await block(1).boundingBox();
  for (const team of ["t1", "t2"]) {
    const ring = await heroStage(board).locator(`.qh-actor[data-team="${team}"] .qh-ring`).boundingBox();
    if (top === null || ring === null) throw new Error("block 1 or a hero is not there");
    expect(ring.x + ring.width / 2).toBeGreaterThan(top.x);
    expect(ring.x + ring.width / 2).toBeLessThan(top.x + top.width);
  }
  await expect(heroStage(board).locator(".qh-points")).toHaveText(["3 points", "3 points", "1 point", "0 points"]);
  await expect(board.locator(".qh-caption")).toHaveText("Standings: 1. Owls · 1. Foxes · 3. Bears");
  expect(await stageTextProblems(page)).toEqual([]);
});

test("reduced motion: the scene is its end state at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await playSaved(page, savedGame(NAMES, { r1: [3, 2, 1, 0], r2: [0, 0, 0, 5] }));
  await toBoard(page, 1);
  const board = shown(page);
  await expect(heroStage(board)).toHaveAttribute("data-scene", "done", { timeout: 1000 });
  await expect(heroStage(board)).not.toHaveAttribute("data-skipped", "");
  expect(await places(board)).toEqual(["t4", "t1", "t2", "t3"]);
  await expect(board.locator(".qh-caption")).toHaveText("Standings: 1. Moles · 2. Owls · 3. Foxes");
});

test("presenter mode: the room's window plays the scene to the standings, the host's preview stands still in the end state", async ({ page, context }) => {
  await playSaved(page, savedGame(NAMES, { r1: [3, 2, 1, 0], r2: [0, 0, 0, 5] }));
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-jump-screen="score"]').nth(1).click();
  const opened = context.waitForEvent("page");
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-menu="audience"]').click();
  const audience = await opened;
  await expect(shown(audience)).toHaveAttribute("data-view", "score");
  await panel(page).locator('[data-control="next"]').click();
  const room = shown(audience);
  await expect(room).toHaveAttribute("data-view", "board");
  await expect(heroStage(room)).toHaveAttribute("data-scene", "done", { timeout: 15_000 });
  expect(await places(room)).toEqual(["t4", "t1", "t2", "t3"]);
  const preview = panel(page).locator('[data-card="now"]');
  await expect(heroStage(preview)).toHaveClass(/qh-still/);
  expect(await places(preview)).toEqual(["t4", "t1", "t2", "t3"]);
  await expect.poll(() => running(preview)).toBe(0);
  await audience.close();
});

/** A name of 40 characters: the longest a team can have. */
const longName = (index: number): string => `Team ${String(index + 1)} of the very long names, 2026!!!`.padEnd(40, "!").slice(0, 40);

/** What is wrong with the board's layout now: parts over each other, past the canvas, rows below the list, heroes out of their box. */
const layoutProblems = (page: Page): Promise<string[]> => shown(page).evaluate((view) => {
  const problems: string[] = [];
  const box = (element: Element | null): DOMRect | null => element?.getBoundingClientRect() ?? null;
  const frame = box(view.closest(".qp-canvas"));
  const parts = [...view.querySelectorAll(":scope > .qp-view-head, :scope > [data-board-empty], .qh-pane, .qh-caption, .qp-board-rows")];
  const boxes = parts.map((part) => ({ name: part.className, rect: part.getBoundingClientRect() }));
  for (const { name, rect } of boxes) {
    if (frame && (rect.left < frame.left - 1 || rect.right > frame.right + 1 || rect.top < frame.top - 1 || rect.bottom > frame.bottom + 1)) problems.push(`${name} is outside the canvas`);
  }
  boxes.forEach((one, index) => {
    for (const other of boxes.slice(index + 1)) {
      const isOver = Math.min(one.rect.right, other.rect.right) - Math.max(one.rect.left, other.rect.left) > 2 && Math.min(one.rect.bottom, other.rect.bottom) - Math.max(one.rect.top, other.rect.top) > 2;
      if (isOver) problems.push(`${one.name} is over ${other.name}`);
    }
  });
  const list = view.querySelector(".qp-board-rows");
  const listBox = box(list);
  for (const row of view.querySelectorAll(".qp-board-row")) {
    const rect = row.getBoundingClientRect();
    if (listBox && (rect.bottom > listBox.bottom + 2 || rect.top < listBox.top - 2)) problems.push(`row "${row.textContent}" is outside the list`);
  }
  const stageBox = box(view.querySelector(".qh-stage"));
  for (const actor of view.querySelectorAll<HTMLElement>(".qh-actor")) {
    const rect = actor.getBoundingClientRect();
    if (stageBox && actor.style.visibility !== "hidden" && rect.width > 0 && rect.top < stageBox.top - 2) problems.push(`the hero of ${actor.dataset["team"] ?? "?"} reaches above the stage`);
  }
  return problems;
});

/**
 * What of the hero stage's texts overlaps: a hero's name tag, points or "+N" over a place's number or over another
 * text of any hero (hidden ones left out: a tag on a phone, a bubble waiting for its turn).
 */
const stageTextProblems = (page: Page): Promise<string[]> => shown(page).evaluate((view) => {
  const problems: string[] = [];
  const texts: { name: string; rect: DOMRect }[] = [];
  const isShown = (element: Element): boolean => {
    const style = getComputedStyle(element);
    return style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0.5 && element.getBoundingClientRect().width > 0;
  };
  for (const actor of view.querySelectorAll<HTMLElement>(".qh-stage .qh-actor")) {
    if (actor.style.visibility === "hidden") continue;
    for (const part of actor.querySelectorAll(":scope > .qh-tag, :scope > .qh-points, :scope > .qh-gain")) {
      if (isShown(part)) texts.push({ name: `${part.className} of ${actor.dataset["team"] ?? "?"}`, rect: part.getBoundingClientRect() });
    }
  }
  for (const number of view.querySelectorAll(".qh-stage :is(.qh-block, .qh-spot):not([hidden]) > b")) {
    // The digit's own height (its line box has room above it for the font's ascent).
    const rect = number.getBoundingClientRect();
    const glyph = new DOMRect(rect.x, rect.bottom - 0.75 * rect.height, rect.width, 0.75 * rect.height);
    texts.push({ name: `number ${number.textContent}`, rect: glyph });
  }
  texts.forEach((one, index) => {
    for (const other of texts.slice(index + 1)) {
      const isOver = Math.min(one.rect.right, other.rect.right) - Math.max(one.rect.left, other.rect.left) > 1 && Math.min(one.rect.bottom, other.rect.bottom) - Math.max(one.rect.top, other.rect.top) > 1;
      if (isOver) problems.push(`${one.name} is over ${other.name}`);
    }
  });
  return problems;
});

/**
 * Watches the board's list through a scene: two frames after each new caption (its text, and so its height, changes)
 * every row must still be inside the list. Returns a getter of what went wrong.
 */
const watchList = (page: Page): Promise<void> => page.evaluate(() => {
  const found: string[] = [];
  (window as unknown as { listProblems: string[] }).listProblems = found;
  const check = (): void => {
    const view = document.querySelector('.qp-stage[data-stage="live"] .qp-view[data-view="board"]');
    const list = view?.querySelector(".qp-board-rows")?.getBoundingClientRect();
    if (view === null || list === undefined) return;
    for (const row of view.querySelectorAll(".qp-board-row")) {
      const rect = row.getBoundingClientRect();
      if (rect.bottom > list.bottom + 2 || rect.top < list.top - 2) found.push(`after "${view.querySelector(".qh-caption")?.textContent ?? ""}": row "${row.textContent}" is outside the list`);
    }
  };
  new MutationObserver((records) => {
    if (records.some((record) => record.target instanceof Element && record.target.closest(".qh-caption") !== null)) requestAnimationFrame(() => { requestAnimationFrame(check); });
  }).observe(document.body, { subtree: true, childList: true, characterData: true });
});

/**
 * Holds every move of the heroes at its highest point (a flight's peak) once a hero flies, the board's own entrance
 * (its rows rising) at its end; returns how many moves it holds (0 = no flight yet).
 */
const holdAtPeak = (page: Page): Promise<number> => page.evaluate(() => {
  const animations = document.getAnimations();
  // The board's own entrance (rows rising) is brought to its end: the boxes are measured where they stay.
  for (const animation of animations) if (animation instanceof CSSAnimation && animation.animationName.startsWith("qp-")) animation.finish();
  const moves = animations.filter((animation) => {
    const target = (animation.effect as KeyframeEffect | null)?.target;
    return target instanceof HTMLElement && target.classList.contains("qh-actor") && animation.playState === "running";
  });
  // A flight is a parabola of many frames; a walk has a few.
  if (!moves.some((move) => (move.effect as KeyframeEffect).getKeyframes().length > 10)) return 0;
  for (const move of moves) {
    const effect = move.effect as KeyframeEffect;
    const frames = effect.getKeyframes();
    const height = (frame: ComputedKeyframe): number => Number(/translate\([^,]+,\s*(-?[\d.]+)px/.exec(String(frame["transform"]))?.[1] ?? 0);
    const peak = frames.reduce<ComputedKeyframe | null>((best, frame) => (best === null || height(frame) < height(best) ? frame : best), null);
    move.pause();
    move.currentTime = (peak?.computedOffset ?? 0) * Number(effect.getComputedTiming().activeDuration ?? 0);
  }
  return moves.length;
});

const resume = (page: Page): Promise<void> => page.evaluate(() => { for (const animation of document.getAnimations()) if (animation.playState === "paused") animation.play(); });

for (const [width, height] of [[1280, 720], [1920, 1080], [390, 844], [844, 390]] as const) {
  test.describe(`${String(width)} × ${String(height)}`, () => {
    test.skip(({ isMobile, browserName }) => isMobile || browserName !== "chromium", "the board's fit sets its own window sizes: the Chromium project runs it");
    test.use({ viewport: { width, height } });
    // Shared places (H-14): 2, 3, 6 or 13 teams level on a place stand together on its block — past place 5 too
    // (the stage has a place for each, its heroes smaller).
    const SHARED = [
      { label: "2 level on 1st", r1: [5, 4, 3, 2, 1], r2: [0, 1, 0, 0, 0], level: { rank: "1", count: 2 }, places: 5 },
      { label: "3 level on 2nd", r1: [9, 5, 4, 3, 1], r2: [0, 0, 1, 2, 0], level: { rank: "2", count: 3 }, places: 5 },
      { label: "6 level on 1st", r1: [6, 5, 4, 3, 2, 1, 0, 0], r2: [0, 1, 2, 3, 4, 5, 0, 0], level: { rank: "1", count: 6 }, places: 6 },
      { label: "13 level on 1st", r1: Array.from({ length: 13 }, () => 1), r2: Array.from({ length: 13 }, () => 1), level: { rank: "1", count: 13 }, places: 13 },
    ] as const;
    for (const { label, r1, r2, level, places: onStage } of SHARED) {
      test(`${label}, 40-character names: together on one block, points on every hero, no text over another`, async ({ page }) => {
        const names = r1.map((_points, index) => longName(index));
        await playSaved(page, savedGame(names, { r1, r2 }));
        await toBoard(page, 1);
        await expect(heroStage(shown(page))).toHaveAttribute("data-scene", "done", { timeout: 15_000 });
        const ranks = await heroStage(shown(page)).locator(".qh-actor").evaluateAll((actors) => actors.map((actor) => (actor as HTMLElement).dataset["rank"]));
        expect(ranks.filter((rank) => rank === level.rank)).toHaveLength(level.count);
        await expect(heroStage(shown(page)).locator(".qh-points")).toHaveCount(onStage);
        if (process.env["LOOK"]) await page.screenshot({ path: `${process.env["LOOK"]}/board-shared-${String(width)}x${String(height)}-${label.replaceAll(" ", "-")}.png` });
        expect(await layoutProblems(page)).toEqual([]);
        expect(await stageTextProblems(page)).toEqual([]);
      });
    }

    for (const count of [4, 8, 13]) {
      test(`${String(count)} teams with 40-character names: nothing overlaps or leaves the canvas, at a flight's peak and in the end state`, async ({ page }) => {
        const names = Array.from({ length: count }, (_unused, index) => longName(index));
        // Round 1 ranks the teams in entry order; round 2 sends the last two to the top.
        const first = names.map((_name, index) => count - index);
        const second = names.map((_name, index) => (index >= count - 2 ? 2 * count : 0));
        await playSaved(page, savedGame(names, { r1: first, r2: second }));
        // Each caption of the scene may be taller or shorter than the last: the list must stay whole after every one.
        await watchList(page);
        await toBoard(page, 1);
        await expect(heroStage(shown(page))).toHaveAttribute("data-scene", "run");
        await expect.poll(() => holdAtPeak(page), { timeout: 10_000, intervals: [50] }).toBeGreaterThan(0);
        expect(await layoutProblems(page)).toEqual([]);
        if (process.env["LOOK"]) await page.screenshot({ path: `${process.env["LOOK"]}/board-${String(width)}x${String(height)}-${String(count)}-peak.png` });
        await resume(page);
        await expect(heroStage(shown(page))).toHaveAttribute("data-scene", "done", { timeout: 15_000 });
        expect(await layoutProblems(page)).toEqual([]);
        expect(await stageTextProblems(page)).toEqual([]);
        expect(await page.evaluate(() => (window as unknown as { listProblems: string[] }).listProblems)).toEqual([]);
        if (process.env["LOOK"]) await page.screenshot({ path: `${process.env["LOOK"]}/board-${String(width)}x${String(height)}-${String(count)}.png` });
      });
    }
  });
}

// The live site (0.42.0) cut the list at 390 × 844: its fonts came in mid-scene, the board was fitted again under a
// short caption, and a longer one later took the list's room (H-14). Every request a little late, as on a real network.
test.describe("390 × 844 on a slow network", () => {
  test.skip(({ isMobile, browserName }) => isMobile || browserName !== "chromium", "the board's fit sets its own window sizes: the Chromium project runs it");
  test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  for (const count of [8, 13]) {
    test(`${String(count)} teams with 40-character names: the list stays whole after every caption and in the end state`, async ({ page }) => {
      await page.route("**/*", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 200));
        await route.continue();
      });
      const names = Array.from({ length: count }, (_unused, index) => longName(index));
      const first = names.map((_name, index) => count - index);
      const second = names.map((_name, index) => (index >= count - 2 ? 2 * count : 0));
      await playSaved(page, savedGame(names, { r1: first, r2: second }));
      await watchList(page);
      await toBoard(page, 1);
      await expect(heroStage(shown(page))).toHaveAttribute("data-scene", "done", { timeout: 20_000 });
      expect(await layoutProblems(page)).toEqual([]);
      expect(await page.evaluate(() => (window as unknown as { listProblems: string[] }).listProblems)).toEqual([]);
    });
  }
});
