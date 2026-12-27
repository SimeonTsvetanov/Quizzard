import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { tool } from "./support/quiz-desk.ts";

// A list's team names on the stage (views/name-fit.ts; the audit of 0.58.4, C-01, checked again on 3e7410d): every name
// whole; the whole list set one way (one size, all wrapped or none); a word broken only where it cannot fit a line, and
// then with a hyphen — never "Quizm/age" or "re-/ally"; the points in one column; no "more below" fade on a list that
// does not scroll. With the audit's own names (emoji, Cyrillic, one 40-letter word) on the board, the score entry, the
// tiebreak's answer and the tie screen.

const root = (page: Page): Locator => page.locator('[data-miniapp="quiz"]');
const stage = (page: Page): Locator => page.locator('.qp-stage[data-stage="live"]');
const shown = (page: Page): Locator => stage(page).locator(".qp-view");

/** The audit's team names (docs/research/ux-audit-2026-12-11, scripts' TEAM_NAMES). */
const AUDIT_NAMES = [
  "🦊 Foxes of the Extraordinarily Long Name 🦊", "Donaudampfschifffahrtsgesellschaftskapi", "🎉".repeat(20),
  "Les Quiz-Maîtres Très Extraordinaires 🇫🇷", "Команда с много дълго име за проверка", "W".repeat(40), "i".repeat(40),
  "The Quizzical Wizards of the North Coast", "Ñandú, Çağrı & Zoë: the best team ever!!", "Team 9", "Team 10 🏆",
  "Last team with a really quite long name",
];
const QUIZ_ID = "stage-names";
const DEFAULTS = { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" };
const QUIZ = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: QUIZ_ID, name: "Stage names", createdAt: "2026-12-11T10:00:00.000Z", updatedAt: "2026-12-11T10:00:00.000Z", language: "en", settings: { teams: 4 },
    rounds: [
      { id: "r1", kind: "standard", name: "After a round with a really long name that goes up to sixty chars", defaults: DEFAULTS, questions: [{ id: "q1", kind: "text", prompt: "Which river?", answer: { type: "open", text: "The Danube" } }] },
      { id: "tb", kind: "tiebreak", name: "Tiebreak", defaults: DEFAULTS, questions: [{ id: "tq", kind: "text", prompt: "In what year did the Berlin Wall fall?", answer: { type: "number", value: 1989 } }] },
    ],
  },
};

/** Puts the quiz and a saved game of `names` in the library (level, or a point apart in fours), and plays it. */
async function play(page: Page, names: readonly string[], { heroes = false, level = false } = {}): Promise<void> {
  const teams = names.map((name, index) => ({ id: `t${String(index + 1)}`, name, ...(heroes ? { hero: ["wizard", "duck", "alien", "unicorn"][index % 4], colour: index } : {}) }));
  const scores = { r1: Object.fromEntries(teams.map((team, index) => [team.id, level ? 2 : 3 - (index % 4)])) };
  const game = { v: 1, index: 0, step: 0, teams, nextTeam: teams.length + 1, scores, bonus: {}, winner: null, auto: false, heroes, timer: { status: "idle", totalMs: 0, leftMs: 0, cueMs: 0 } };
  await page.goto("./#/quiz");
  await expect(root(page).locator(".quiz-library, .quiz-card, h1").first()).toBeVisible();
  await putInLibrary(page, [QUIZ]);
  await page.evaluate(({ key, value }) => { localStorage.setItem(key, value); }, { key: `quizzard-quiz:v1:game.${QUIZ_ID}`, value: JSON.stringify(game) });
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await tool(page).locator("[data-play-quiz]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "title");
}

/** Waits for the entrances and the heroes' scenes to end, then two frames (the fits run after a layout). */
async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((animation) => !(animation instanceof CSSAnimation && animation.animationName.startsWith("qp-")) || animation.playState === "finished"));
  await page.waitForFunction(() => [...document.querySelectorAll("[data-scene]")].every((scene) => scene.getAttribute("data-scene") !== "run"), undefined, { timeout: 15_000 });
  await page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(() => { requestAnimationFrame(resolve); }); }));
}

/** Jumps by the stage's menu (a tap, as the audit did) to the first screen `screen`. */
async function jumpTo(page: Page, screen: string): Promise<void> {
  await page.locator('.qp-bar [data-control="menu"]').click();
  await page.locator(`[data-dialog="menu"] [data-jump-screen="${screen}"]`).first().click();
  await expect(page.locator('[data-dialog="menu"]')).toBeHidden();
  await expect(shown(page)).toHaveAttribute("data-view", new RegExp(`^${screen}`));
  await settle(page);
}

/** Opens the round's score entry: a small or upright stage shows the answers first, Next the points. */
async function toEntry(page: Page): Promise<void> {
  await jumpTo(page, "score");
  if (await shown(page).locator(".qp-score-rows").isVisible()) return;
  await page.keyboard.press("Space");
  await settle(page);
  await expect(shown(page).locator(".qp-score-rows")).toBeVisible();
}

/** Presses Next until the stage shows `view`. */
async function nextTo(page: Page, view: string): Promise<void> {
  for (let press = 0; press < 4 && (await shown(page).getAttribute("data-view")) !== view; press += 1) {
    await page.keyboard.press("Space");
    await settle(page);
  }
  await expect(shown(page)).toHaveAttribute("data-view", view);
  await settle(page);
}

/**
 * What is wrong with the team names of the shown view's list, as lines: a name cut ("…", wider than its box, a line
 * clipped), a word broken between two letters without a hyphen, names of the list at different sizes or set different
 * ways, points out of their column, a "more below" fade on a list that does not scroll.
 */
const problems = (view: Locator): Promise<string[]> => view.evaluate((element) => {
  const out: string[] = [];
  /** Whether a line of `node` starts between two letters of a word (no hyphen: a soft one stands before the break). */
  const brokenInWord = (node: Text): boolean => {
    const range = document.createRange();
    let top: number | null = null;
    for (let at = 0; at < node.data.length; at += 1) {
      range.setStart(node, at);
      range.setEnd(node, at + 1);
      const rect = range.getBoundingClientRect();
      if (rect.width === 0) continue;
      if (top !== null && rect.top > top + 2 && /\p{L}/u.test(node.data[at - 1] ?? "") && /\p{L}/u.test(node.data[at] ?? "")) return true;
      top = rect.top;
    }
    return false;
  };
  const names = [...element.querySelectorAll<HTMLElement>(".qp-score-name, .qp-board-name, .qp-shoot-name, .qp-tie-name")].filter((name) => name.checkVisibility());
  for (const name of names) {
    const label = name.textContent.replaceAll("­", "").trim().slice(0, 16);
    const style = getComputedStyle(name);
    if (name.hasAttribute("title")) out.push(`${label}: ends in "…"`);
    if (name.scrollWidth > name.clientWidth + 1) out.push(`${label}: wider than its box`);
    if (style.overflowY !== "visible" && name.scrollHeight > name.clientHeight + 2) out.push(`${label}: a line clipped`);
    if ([...name.childNodes].some((node) => node instanceof Text && brokenInWord(node))) out.push(`${label}: a word broken without a hyphen`);
  }
  if (new Set(names.map((name) => getComputedStyle(name).fontSize)).size > 1) out.push("the list's names at different sizes");
  if (new Set(names.map((name) => name.getAttribute("data-wrap") ?? "")).size > 1) out.push("the list's names set different ways");
  const columns = element.querySelector("[data-split]") ? 2 : 1;
  if (new Set([...element.querySelectorAll(".qp-board-total")].map((total) => Math.round(total.getBoundingClientRect().left))).size > columns) out.push("the points out of their column");
  for (const list of element.querySelectorAll<HTMLElement>("[data-list]")) {
    if (list.hasAttribute("data-more") !== list.scrollTop + list.clientHeight < list.scrollHeight - 2) out.push(`.${list.className}: the fade does not match the scroll`);
  }
  return out;
});

test.describe("with motion, the audit's way: a saved game resumed, the leaderboard by the stage's menu", () => {
  test("1920 × 1080, twelve of the audit's names: every name whole, one way for the list, the points aligned, no false fade", async ({ page, isMobile }) => {
    test.skip(isMobile, "the check sets a TV's window: the desktop project runs it");
    await page.setViewportSize({ width: 1920, height: 1080 });
    await play(page, AUDIT_NAMES);
    await jumpTo(page, "board");
    expect(await problems(shown(page))).toEqual([]);
    await expect(shown(page).locator(".qp-board-name").first()).toHaveAttribute("data-wrap", "");
  });
});

test.describe("every list of names at every size", () => {
  test.use({ reducedMotion: "reduce" });
  test.skip(({ isMobile }) => isMobile, "the check sets its own window sizes: the desktop project runs it");

  for (const [width, height] of [[320, 568], [360, 740], [740, 360], [1280, 720], [1920, 1080]] as const) {
    test(`${String(width)} × ${String(height)}, twelve of the audit's names: the board, the score entry, the tiebreak's answer and the tie screen`, async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width, height });
      await play(page, AUDIT_NAMES, { level: true });
      await toEntry(page);
      expect(await problems(shown(page)), "score entry").toEqual([]);
      await jumpTo(page, "board");
      expect(await problems(shown(page)), "board").toEqual([]);
      await nextTo(page, "shootout-answer");
      expect(await problems(shown(page)), "tiebreak's answer").toEqual([]);
      await shown(page).locator("[data-shoot-skip]").click();
      await expect(shown(page)).toHaveAttribute("data-view", "tie");
      await settle(page);
      expect(await problems(shown(page)), "tie").toEqual([]);
    });
  }

  test("320 × 568, the heroes' names: never \"Quizm/age\" — a name on a line of its own above its controls first", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await play(page, ["Quizmage", "B1", "Resident", "Farty"], { heroes: true });
    await toEntry(page);
    expect(await problems(shown(page))).toEqual([]);
    expect(await shown(page).locator(".qp-score-name").evaluateAll((names) => names.map((name) => name.textContent.trim()))).toEqual(["Quizmage", "B1", "Resident", "Farty"]);
  });
});

test.describe("the skip's Undo strip on the tie screen (left open by P1 and P2; P3 of the 2026-12-11 audit)", () => {
  test.use({ reducedMotion: "reduce" });
  test.skip(({ isMobile }) => isMobile, "the check sets its own window sizes: the desktop project runs it");

  for (const [width, height] of [[844, 390], [320, 568]] as const) {
    test(`${String(width)} × ${String(height)}, twelve of the audit's names: the strip covers neither the heading nor a row, and the names keep their size`, async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width, height });
      await play(page, AUDIT_NAMES, { level: true });
      await jumpTo(page, "board");
      await nextTo(page, "shootout-answer");
      await shown(page).locator("[data-shoot-skip]").click();
      await expect(shown(page)).toHaveAttribute("data-view", "tie");
      const strip = page.locator("[data-undo-strip]");
      await expect(strip).toBeVisible();
      await settle(page);
      const covered = await page.evaluate(() => {
        const box = document.querySelector("[data-undo-strip]")?.getBoundingClientRect();
        if (!box) return ["no strip"];
        const view = document.querySelector('.qp-stage[data-stage="live"] .qp-view');
        const list = view?.querySelector(".qp-tie-cards")?.getBoundingClientRect();
        const parts = [...(view?.querySelectorAll<HTMLElement>(".qp-kicker, .qp-heading, .qp-tie-card") ?? [])];
        return parts.filter((part) => {
          const rect = part.getBoundingClientRect();
          // A row counts as far as its scrolling list shows it.
          const top = part.matches(".qp-tie-card") && list ? Math.max(rect.top, list.top) : rect.top;
          const bottom = part.matches(".qp-tie-card") && list ? Math.min(rect.bottom, list.bottom) : rect.bottom;
          return bottom > top && box.left < rect.right && rect.left < box.right && box.top < bottom && top < box.bottom;
        }).map((part) => `${part.className}: ${part.textContent.trim().slice(0, 16)}`);
      });
      expect(covered).toEqual([]);
      const sizes = (): Promise<string[]> => shown(page).locator(".qp-tie-name").evaluateAll((names) => names.map((name) => getComputedStyle(name).fontSize));
      const during = await sizes();
      expect(await problems(shown(page))).toEqual([]);
      await expect(strip).toBeHidden({ timeout: 8_000 });
      await settle(page);
      expect(await sizes()).toEqual(during);
      expect(await problems(shown(page))).toEqual([]);
    });
  }
});
