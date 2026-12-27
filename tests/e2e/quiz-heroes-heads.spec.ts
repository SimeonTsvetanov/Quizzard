import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { switchHeroesOn } from "./support/quiz-ux.ts";
import { tool } from "./support/quiz-desk.ts";

// Heroes on stage (docs/quiz-creator/HEROES-PLAN.md H-10): the small heroes. A head of each team's hero (still, in a
// disc of its colour) stands before its name in score entry (the stage and the host panel), the board's rows, the
// scores table (S) and the break's standings. On a live stage a head hops once when its team's points go up; never
// under reduced motion, never in the host panel. A head never covers text. Games are seeded as saved games.
const root = (page: Page) => page.locator('[data-miniapp="quiz"]');
const stage = (page: Page) => page.locator('.qp-stage[data-stage="live"]');
const shown = (page: Page) => stage(page).locator(".qp-view");
const panel = (page: Page) => page.locator("[data-panel]");
const menu = (page: Page) => page.locator('[data-dialog="menu"]');
/** The heads of a part of the page. */
const heads = (scope: Locator) => scope.locator(".qp-head");

const QUIZ_ID = "heroes-heads";
const QUIZ = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: QUIZ_ID, name: "Heads night", createdAt: "2026-11-30T10:00:00.000Z", updatedAt: "2026-11-30T10:00:00.000Z", language: "en", settings: { teams: 4 },
    rounds: ["History", "Music"].map((name, index) => ({
      id: `r${String(index + 1)}`, kind: "standard", name, defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" },
      questions: [{ id: `q${String(index + 1)}`, kind: "text", prompt: `A question of ${name}?`, answer: { type: "open", text: "Yes" } }],
    })),
  },
};

/** A name of 40 characters: the longest a team can have. */
const longName = (index: number): string => `Team ${String(index + 1)} of the very long names, 2026!!!`.padEnd(40, "!").slice(0, 40);
const NAMES = ["Owls", "Foxes", "Bears", longName(3)];

/** A saved game on the title screen: these teams, with points in round 1 (in team order). */
function savedGame(names: readonly string[], points: readonly number[]): object {
  const teams = names.map((name, index) => ({ id: `t${String(index + 1)}`, name }));
  const scores = { r1: Object.fromEntries(points.map((value, index) => [`t${String(index + 1)}`, value])) };
  return { v: 1, index: 0, step: 0, teams, nextTeam: teams.length + 1, scores, bonus: {}, winner: null, auto: false, timer: { status: "idle", totalMs: 0, leftMs: 0, cueMs: 0 } };
}

/** Puts the quiz and its saved game in place and plays it: the title on the stage, the heroes here. */
async function playSaved(page: Page, game: object = savedGame(NAMES, [3, 1, 2, 0])): Promise<void> {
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

/** Jumps by the menu to screen `name` of round `nth` (0 = the first). */
async function jump(page: Page, name: string, nth = 0): Promise<void> {
  await page.keyboard.press("KeyM");
  await menu(page).locator(`[data-jump-screen="${name}"]`).nth(nth).click();
  await expect(shown(page)).toHaveAttribute("data-view", name);
}

/**
 * Counts the hops: every page of the test (the room's window too) notes the team of each head that starts an
 * animation, so a hop of 400 ms is seen however late the test looks.
 */
async function countHops(page: Page): Promise<void> {
  await page.context().addInitScript(() => {
    const hops: string[] = [];
    Reflect.set(window, "qpHops", hops);
    // On HTMLElement, in front of Element's own animate(), which it calls.
    Object.defineProperty(HTMLElement.prototype, "animate", {
      configurable: true,
      value(this: HTMLElement, ...args: Parameters<Element["animate"]>): Animation {
        if (this.classList.contains("qp-head")) hops.push(this.closest<HTMLElement>("[data-score-row]")?.dataset["scoreRow"] ?? "?");
        return Element.prototype.animate.call(this, ...args);
      },
    });
  });
}

/** The teams whose heads hopped in a page so far. */
const hops = (page: Page): Promise<string[]> => page.evaluate(() => [...(Reflect.get(window, "qpHops") as string[])]);

/** Waits for the player's own entrances (rows rising, the curtain fading in) to end: boxes are measured where they stay. */
const settle = async (page: Page): Promise<void> => {
  await page.waitForFunction(() => document.getAnimations().every((animation) => !(animation instanceof CSSAnimation && animation.animationName.startsWith("qp-")) || animation.playState === "finished"));
};

/** Opens round 1's score entry: a wide stage shows it at once; an upright or small one after one Next (the answers first). */
async function toPoints(page: Page): Promise<void> {
  await jump(page, "score");
  const more = shown(page).locator('[data-focus="score:t1:more"]');
  if (!(await more.isVisible())) await page.keyboard.press("Space");
  await expect(more).toBeVisible();
}

/** The animations running inside a part of the page (CSS and Web Animations). */
const running = (scope: Locator): Promise<number> => scope.evaluate((element) => document.getAnimations().filter((animation) => {
  const target = (animation.effect as KeyframeEffect | null)?.target;
  return animation.playState === "running" && target instanceof Element && element.contains(target);
}).length);

/**
 * What is wrong with the heads of a list: a part of a row (the stepper, the points, the place) pushed out of it, a head
 * missing (unless `mayHide`: a row with no room leaves it out), outside its row, over another part of the row or over its
 * name's text (the text starts after the head), or without its team colour. A head is judged by what shows of it: a name
 * cuts long text (and, narrower than a head, the head).
 */
const headProblems = (rows: Locator, others: string, mayHide = false): Promise<string[]> => rows.evaluateAll((all, [selector, canHide]) => all.flatMap((row) => {
  const problems: string[] = [];
  const rowBox = row.getBoundingClientRect();
  for (const part of row.querySelectorAll(selector)) {
    const rect = part.getBoundingClientRect();
    if (rect.width > 0 && (rect.left < rowBox.left - 1 || rect.right > rowBox.right + 1)) problems.push(`${part.className} of ${row.textContent} is pushed out of its row`);
  }
  const head = row.querySelector(".qp-head");
  if (head === null) return [...problems, `${row.textContent} has no head`];
  if (getComputedStyle(head).display === "none") return canHide ? problems : [...problems, `${row.textContent} shows no head`];
  const whole = head.getBoundingClientRect();
  const parent = head.parentElement;
  const clip = parent !== null && getComputedStyle(parent).overflowX !== "visible" ? parent.getBoundingClientRect() : whole;
  const box = new DOMRect(Math.max(whole.left, clip.left), whole.top, Math.max(0, Math.min(whole.right, clip.right) - Math.max(whole.left, clip.left)), whole.height);
  if (whole.width < 8 || box.left < rowBox.left - 1 || box.right > rowBox.right + 1 || box.top < rowBox.top - 1 || box.bottom > rowBox.bottom + 1) problems.push(`the head of ${row.textContent} is outside its row`);
  for (const part of row.querySelectorAll(selector)) {
    const other = part.getBoundingClientRect();
    const isOver = Math.min(box.right, other.right) - Math.max(box.left, other.left) > 1 && Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) > 1;
    if (isOver) problems.push(`the head of ${row.textContent} is over ${part.className}`);
  }
  // The name's text: beside the head in its own element, or (the break's standings) in the next part of the row.
  const text = [...(head.parentElement?.childNodes ?? []), ...(row.querySelector(".qp-break-name")?.childNodes ?? [])].find((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "") !== "");
  if (text === undefined) problems.push(`no name beside the head of ${row.textContent}`);
  else {
    // What shows of the name: its text inside the name's own box (a long name is cut there).
    const range = document.createRange();
    range.selectNodeContents(text);
    const shown = range.getBoundingClientRect();
    const own = text.parentElement?.getBoundingClientRect() ?? shown;
    const isShown = Math.min(shown.right, own.right) - Math.max(shown.left, own.left) > 1;
    if (isShown && Math.max(shown.left, own.left) < box.right - 1) problems.push(`the head of ${row.textContent} covers its name`);
  }
  const disc = head.firstElementChild;
  if (!(disc instanceof HTMLElement) || getComputedStyle(disc).backgroundColor === "rgba(0, 0, 0, 0)") problems.push(`the head of ${row.textContent} has no team colour`);
  return problems;
}), [others, mayHide] as const);

test("score entry: a still head before every name; +1 on the live stage makes that head hop once, and only that one", async ({ page }) => {
  await countHops(page);
  await playSaved(page);
  await toPoints(page);
  const rows = shown(page).locator(".qp-score-row");
  await expect(heads(rows)).toHaveCount(4);
  await expect(heads(rows).locator(".qh-figure.qh-still")).toHaveCount(4);
  expect(await headProblems(rows, ".qp-score-entry, .qp-score-value, .qp-score-total")).toEqual([]);
  await expect.poll(() => running(shown(page).locator(".qp-score-rows"))).toBe(0);
  await shown(page).locator('[data-focus="score:t2:more"]').click();
  await expect(rows.nth(1).locator("[data-score-total]")).toHaveText("2");
  expect(await hops(page)).toEqual(["t2"]);
  await expect.poll(() => running(shown(page).locator(".qp-score-rows"))).toBe(0); // once, 400 ms
  // Fewer points: no hop.
  await shown(page).locator('[data-focus="score:t2:less"]').click();
  await expect(rows.nth(1).locator("[data-score-total]")).toHaveText("1");
  expect(await hops(page)).toEqual(["t2"]);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("score entry: +1 makes no hop", async ({ page }) => {
    await countHops(page);
    await playSaved(page);
    await toPoints(page);
    const rows = shown(page).locator(".qp-score-row");
    await expect(heads(rows)).toHaveCount(4);
    await shown(page).locator('[data-focus="score:t1:more"]').click();
    await expect(rows.nth(0).locator("[data-score-total]")).toHaveText("4");
    expect(await hops(page)).toEqual([]);
    expect(await running(shown(page).locator(".qp-score-rows"))).toBe(0);
  });
});

test("the board's rows, the scores table (S) and the break's standings carry the heads; heroes off, none", async ({ page }) => {
  await playSaved(page);
  await jump(page, "board");
  const boardRows = shown(page).locator(".qp-board-row");
  await expect(heads(boardRows)).toHaveCount(4);
  expect(await headProblems(boardRows, ".qp-board-rank, .qp-board-bar, .qp-board-gain, .qp-board-total, .qp-board-move")).toEqual([]);
  await page.keyboard.press("KeyS");
  const table = page.locator('[data-dialog="scores"] [data-table-team]');
  await expect(heads(table)).toHaveCount(4);
  expect(await headProblems(table, "td")).toEqual([]);
  if (process.env["LOOK"]) await page.screenshot({ path: `${process.env["LOOK"]}/heads-scores-dialog.png` });
  await expect.poll(() => running(page.locator('[data-dialog="scores"]'))).toBe(0);
  await page.keyboard.press("Escape");
  await jump(page, "score");
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-break="5"]').click();
  const breakRows = stage(page).locator("[data-break-team]");
  await expect(heads(breakRows)).toHaveCount(4);
  expect(await headProblems(breakRows, ".qp-break-rank > [aria-hidden], .qp-break-name, .qp-break-points")).toEqual([]);
  // The order of the standings, each with its own team's head (a disc of its colour).
  const colours = await breakRows.evaluateAll((all) => all.map((row) => getComputedStyle(row.querySelector(".qp-head > *") ?? row).backgroundColor));
  expect(new Set(colours).size).toBe(4);
  await page.keyboard.press("KeyM");
  await menu(page).getByRole("checkbox", { name: "Heroes on stage" }).uncheck();
  await page.keyboard.press("Escape");
  await expect(page.locator(".qp-head")).toHaveCount(0);
});

test("presenter mode: the host panel's score entry has heads that never hop; the room's window hops on +1", async ({ page, context }) => {
  await countHops(page);
  await playSaved(page);
  await toPoints(page);
  const opened = context.waitForEvent("page");
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-menu="audience"]').click();
  const audience = await opened;
  const roomRows = shown(audience).locator(".qp-score-row");
  await expect(heads(roomRows)).toHaveCount(4);
  const controls = panel(page).locator(".qp-host-controls");
  const hostRows = controls.locator(".qp-score-row");
  await expect(heads(hostRows)).toHaveCount(4);
  expect(await headProblems(hostRows, ".qp-score-entry, .qp-score-total")).toEqual([]);
  await expect(heads(panel(page).locator("[data-card=\"scores\"] [data-table-team]"))).toHaveCount(4);
  if (process.env["LOOK"]) await page.screenshot({ path: `${process.env["LOOK"]}/heads-panel.png`, fullPage: true });
  await controls.locator('[data-focus="score:t3:more"]').click();
  await expect(roomRows.nth(2).locator("[data-score-total]")).toHaveText("3");
  expect(await hops(audience)).toEqual(["t3"]);
  expect(await hops(page)).toEqual([]); // the panel's rows and its preview never hop
  expect(await running(controls)).toBe(0);
  await audience.close();
});

for (const [width, height] of [[1280, 720], [1920, 1080], [390, 844], [844, 390]] as const) {
  test.describe(`${String(width)} × ${String(height)}`, () => {
    test.skip(({ isMobile, browserName }) => isMobile || browserName !== "chromium", "the fit sets its own window sizes: the Chromium project runs it");
    test.use({ viewport: { width, height } });

    test("13 teams with 40-character names: every head inside its row, over no other part and no text — score entry, board, break", async ({ page }) => {
      const names = Array.from({ length: 13 }, (_unused, index) => longName(index));
      await playSaved(page, savedGame(names, names.map((_name, index) => 13 - index)));
      const look = async (name: string): Promise<void> => {
        if (process.env["LOOK"]) await page.screenshot({ path: `${process.env["LOOK"]}/heads-${name}-${String(width)}x${String(height)}.png` });
      };
      await toPoints(page);
      await settle(page);
      const scoreRows = shown(page).locator(".qp-score-row");
      await expect(heads(scoreRows)).toHaveCount(13);
      expect(await headProblems(scoreRows, ".qp-score-entry, .qp-score-value, .qp-score-total")).toEqual([]);
      await look("score");
      await jump(page, "board");
      const boardRows = shown(page).locator(".qp-board-row");
      await expect(heads(boardRows)).toHaveCount(13);
      await expect(shown(page).locator(".qh-stage")).toHaveAttribute("data-scene", "done", { timeout: 15_000 });
      await settle(page);
      expect(await headProblems(boardRows, ".qp-board-rank, .qp-board-bar, .qp-board-gain, .qp-board-total, .qp-board-move")).toEqual([]);
      await look("board");
      await jump(page, "score");
      await page.keyboard.press("KeyM");
      await menu(page).locator('[data-break="5"]').click();
      const breakRows = stage(page).locator("[data-break-team]");
      await expect(heads(breakRows)).toHaveCount(13);
      await settle(page);
      // A row of the break narrower than 7em on a wide stage may leave its head out (styles/heads.css).
      expect(await headProblems(breakRows, ".qp-break-rank > [aria-hidden], .qp-break-name, .qp-break-points", width > height)).toEqual([]);
      await look("break");
    });
  });
}
