import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { switchHeroesOn } from "./support/quiz-ux.ts";
import { tool } from "./support/quiz-desk.ts";

// Heroes on stage (docs/quiz-creator/HEROES-PLAN.md H-09): the tiebreak and the final. On the tie each level team's
// hero stands at the top of its card and faces the others; an arrival shakes fists, then they sulk; a tiebreak point
// makes that hero cheer for a moment; a picked winner cheers on (with the crown on its head) while the others sulk.
// On the final the podium's heroes play the award ceremony once (`data-scene` run → done): the winner jumps with the
// trophy in hand, confetti falls behind the texts a few times, the others applaud, the last of more than three sulks; a shared
// win puts the trophy on the winners' blocks. Games are seeded as saved games; the menu's jump is an arrival.
const root = (page: Page) => page.locator('[data-miniapp="quiz"]');
const stage = (page: Page) => page.locator('.qp-stage[data-stage="live"]');
const shown = (page: Page) => stage(page).locator(".qp-view");
const menu = (page: Page) => page.locator('[data-dialog="menu"]');

const QUIZ_ID = "heroes-final";
const QUIZ = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: QUIZ_ID, name: "Final night", createdAt: "2026-11-30T10:00:00.000Z", updatedAt: "2026-11-30T10:00:00.000Z", language: "en", settings: { teams: 4 },
    rounds: [{
      id: "r1", kind: "standard", name: "History", defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" },
      questions: [{ id: "r1q", kind: "text", prompt: "A question of History?", answer: { type: "open", text: "Yes" } }],
    }],
  },
};

/** A saved game on the title screen: teams t1… named by `names` with these points in the one round. */
function savedGame(names: readonly string[], points: readonly number[]): object {
  const teams = names.map((name, index) => ({ id: `t${String(index + 1)}`, name }));
  const scores = { r1: Object.fromEntries(points.map((value, index) => [`t${String(index + 1)}`, value])) };
  return { v: 1, index: 0, step: 0, teams, nextTeam: teams.length + 1, scores, bonus: {}, winner: null, auto: false, timer: { status: "idle", totalMs: 0, leftMs: 0, cueMs: 0 } };
}

/** Puts the quiz and its saved game in place and plays it: the title on the stage, the heroes here. */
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
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end");
}

/** Jumps to a screen by the menu: the live stage arrives there. */
async function jump(page: Page, screen: "tie" | "final"): Promise<void> {
  await page.keyboard.press("KeyM");
  await menu(page).locator(`[data-jump-screen="${screen}"]`).click();
  await expect(shown(page)).toHaveAttribute("data-view", screen);
}

/** What each hero's art plays, in the order of its cards or lines. */
const anims = (scope: Locator): Promise<string[]> => scope.locator(".qh-figure > .ch").evaluateAll((arts) => arts.map((art) => (art as SVGElement).dataset["anim"] ?? ""));

/** The running animations inside a part of the page (CSS and Web Animations). */
const running = (scope: Locator): Promise<number> => scope.evaluate((element) => document.getAnimations().filter((animation) => {
  const target = (animation.effect as KeyframeEffect | null)?.target;
  return animation.playState === "running" && target instanceof Element && element.contains(target);
}).length);

test.describe("the tiebreak", () => {
  test("each level team's hero stands on its card and faces the other; the arrival shakes fists, then they sulk", async ({ page }) => {
    await playSaved(page, savedGame(["Owls", "Foxes", "Bears"], [5, 5, 2]));
    await jump(page, "tie");
    const tie = shown(page);
    await expect(tie).toHaveAttribute("data-scene", "run");
    await expect(tie.locator(".qp-tie-card .qh-tie-hero .qh-figure")).toHaveCount(2);
    const scales = await tie.locator(".qh-tie-hero > .qh-figure").evaluateAll((figures) => figures.map((figure) => getComputedStyle(figure).scale));
    expect(scales).toEqual(["none", "-1 1"]);
    await expect(tie.locator('.ch[data-anim="shake-fist"]').first()).toBeAttached();
    await expect(tie).toHaveAttribute("data-scene", "done", { timeout: 5000 });
    await expect.poll(() => anims(tie)).toEqual(["sulk", "sulk"]);
    // No winner yet: no crown on any head.
    await expect(tie.locator(".qh-tie-hero > .qp-tie-crown").first()).toBeHidden();
  });

  test("the cards' entrance does not shrink the heroes: the same fit as an arrival without it (reduced motion)", async ({ page }) => {
    await playSaved(page, savedGame(["Owls", "Foxes", "Bears"], [5, 5, 2]));
    await jump(page, "tie");
    await expect(shown(page)).toHaveAttribute("data-scene", "done", { timeout: 5000 });
    const fit = (): Promise<string> => shown(page).evaluate((view) => (view as HTMLElement).style.getPropertyValue("--qh-fit"));
    const withEntrance = await fit();
    expect(withEntrance).not.toBe("");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await jump(page, "final");
    await jump(page, "tie");
    await expect.poll(fit).toBe(withEntrance);
  });

  test("a tiebreak point makes that hero cheer for a moment; the picked winner cheers on with the crown, the other sulks", async ({ page }) => {
    await playSaved(page, savedGame(["Owls", "Foxes"], [5, 5]));
    await jump(page, "tie");
    await expect(shown(page)).toHaveAttribute("data-scene", "done", { timeout: 5000 });
    await shown(page).locator('[data-focus="tie-more:t2"]').click();
    await expect.poll(() => anims(shown(page))).toEqual(["sulk", "cheer"]);
    await expect.poll(() => anims(shown(page)), { timeout: 4000 }).toEqual(["sulk", "sulk"]);
    await shown(page).locator('[data-pick-winner="t1"]').click();
    await expect.poll(() => anims(shown(page))).toEqual(["cheer", "sulk"]);
    await expect(shown(page).locator('[data-tie-team="t1"] .qh-tie-hero > .qp-tie-crown')).toBeVisible();
    await expect(shown(page).locator('[data-tie-team="t2"] .qh-tie-hero > .qp-tie-crown')).toBeHidden();
  });
});

test.describe("the award ceremony", () => {
  test("the winner jumps with the trophy in hand, confetti falls behind the texts, the others applaud and the last of five sulks", async ({ page }) => {
    await playSaved(page, savedGame(["Owls", "Foxes", "Bears", "Moles", "Cats"], [9, 7, 5, 3, 1]));
    await jump(page, "final");
    const final = shown(page);
    await expect(final).toHaveAttribute("data-scene", "run");
    await expect(final.locator(".qp-podium .qh-figure")).toHaveCount(3);
    await expect(final.locator(".qp-rest-name > .qh-figure")).toHaveCount(2);
    // The trophy is in the winner's art from the start, hidden until the jump.
    await expect(final.locator('.qp-podium-step[data-rank="1"] .ch .qh-cup')).toHaveCount(1);
    await expect(final.locator(".qh-confetti > i").first()).toBeAttached({ timeout: 5000 });
    expect(await final.locator(".qh-confetti > i").count()).toBeGreaterThan(0);
    await expect.poll(() => running(final.locator(".qh-confetti"))).toBeGreaterThan(0);
    // A few falls each, then the bits are gone: nothing keeps falling for as long as the final shows.
    expect(await final.locator(".qh-confetti > i").evaluateAll((bits) => bits.every((bit) => bit.getAnimations().every((fall) => Number.isFinite(fall.effect?.getComputedTiming().iterations ?? Infinity))))).toBe(true);
    await expect(final).toHaveAttribute("data-scene", "done", { timeout: 6000 });
    expect(await anims(final)).toEqual(["win", "clap", "clap-grumpy", "clap", "sulk"]);
    await expect(final.locator(".qh-caption")).toHaveText("Award ceremony! Owls win the cup, Foxes applaud, Bears clap sourly and Cats sulk.");
    // The winner alone is the biggest hero of the podium.
    const heights = await final.locator(".qp-podium-team").evaluateAll((teams) => Object.fromEntries(teams.map((team) => [(team as HTMLElement).dataset["rank"] ?? "", team.querySelector(".qh-figure")?.getBoundingClientRect().height ?? 0])));
    expect(heights["1"]).toBeGreaterThan((heights["2"] ?? 0) * 1.2);
    // Behind every text: the confetti's layer is under the view's own content.
    expect(await final.locator(".qh-confetti").evaluate((layer) => getComputedStyle(layer).zIndex)).toBe("-1");
  });

  test("reduced motion: the ceremony's end at once, no confetti", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await playSaved(page, savedGame(["Owls", "Foxes", "Bears", "Moles"], [9, 7, 5, 3]));
    await jump(page, "final");
    const final = shown(page);
    await expect(final).toHaveAttribute("data-scene", "done", { timeout: 1000 });
    await expect(final.locator(".qh-confetti")).toHaveCount(0);
    await expect.poll(() => anims(final)).toEqual(["win", "clap", "clap-grumpy", "sulk"]);
  });

  test("a shared win: the winners stand together on block 1 and jump, the trophy stands on their block, the caption says they share it", async ({ page }) => {
    await playSaved(page, savedGame(["Owls", "Foxes", "Bears"], [6, 6, 2]));
    await jump(page, "final");
    const final = shown(page);
    await expect(final).toHaveAttribute("data-scene", "done", { timeout: 6000 });
    expect(await anims(final)).toEqual(["win", "win", "clap-grumpy"]);
    await expect(final.locator(".qp-podium > .qh-trophy")).toHaveCount(1);
    await expect(final.locator(".ch .qh-cup")).toHaveCount(0);
    await expect(final.locator(".qh-caption")).toHaveText("Award ceremony! Owls and Foxes share the win and Bears clap sourly.");
    // One step for the shared place (H-14): both winners on it, side by side, over one block.
    await expect(final.locator(".qp-podium-step")).toHaveCount(2);
    await expect(final.locator('.qp-podium-step[data-rank="1"] .qp-podium-team')).toHaveCount(2);
    await expect(final.locator('.qp-podium-step[data-rank="1"] .qp-podium-block')).toHaveCount(1);
    // Winners side by side are smaller than a winner alone, never smaller than the hero of 3rd place.
    const sizes = await final.locator(".qp-podium-team .qh-figure").evaluateAll((figures) => figures.map((figure) => figure.getBoundingClientRect().height));
    expect(Math.min(sizes[0] ?? 0, sizes[1] ?? 0)).toBeGreaterThanOrEqual(sizes[2] ?? Infinity);
    // On the block: its middle in the block's middle third, its top inside it, clear of the block's number.
    const [trophy, block, number] = await Promise.all([
      final.locator(".qh-trophy").boundingBox(),
      final.locator('.qp-podium-step[data-rank="1"] .qp-podium-block').boundingBox(),
      final.locator('.qp-podium-step[data-rank="1"] .qp-podium-block > [aria-hidden]').boundingBox(),
    ]);
    if (trophy === null || block === null || number === null) throw new Error("the trophy or the block is not there");
    const middle = trophy.x + trophy.width / 2;
    expect(middle).toBeGreaterThan(block.x + block.width / 3);
    expect(middle).toBeLessThan(block.x + (2 * block.width) / 3);
    expect(trophy.y).toBeGreaterThanOrEqual(block.y - 1);
    expect(trophy.y + trophy.height).toBeLessThanOrEqual(number.y + 1);
  });
});

/** A name of 40 characters: the longest a team can have. */
const longName = (index: number): string => `Team ${String(index + 1)} of the very long names, 2026!!!`.padEnd(40, "!").slice(0, 40);

/**
 * What is wrong with a view's layout: its parts over each other, past the canvas, or past the box that holds them. A part
 * in a list that scrolls (`data-scrolls`: whole names at the least readable size need more rows than a phone has, M-01c,
 * DECISIONS 2026-12-11) counts as far as the list shows it; the list must then say that more waits below (`data-more`).
 */
const layoutProblems = (page: Page, partsSelector: string, innerSelector: string, boxSelector: string): Promise<string[]> => shown(page).evaluate((view, [parts, inner, holder]) => {
  const problems: string[] = [];
  const frame = view.closest(".qp-canvas")?.getBoundingClientRect();
  const shownPart = (part: Element): DOMRect | null => {
    const rect = part.getBoundingClientRect();
    const list = part.parentElement?.closest("[data-scrolls]")?.getBoundingClientRect();
    if (!list) return rect;
    const top = Math.max(rect.top, list.top);
    const bottom = Math.min(rect.bottom, list.bottom);
    return bottom - top > 2 ? new DOMRect(rect.left, top, rect.width, bottom - top) : null;
  };
  for (const list of view.querySelectorAll<HTMLElement>("[data-scrolls]")) {
    if (list.scrollTop + list.clientHeight < list.scrollHeight - 2 && !list.hasAttribute("data-more")) problems.push(`${list.className} hides rows without saying so`);
  }
  const boxes = [...view.querySelectorAll(parts)].flatMap((part) => {
    const rect = shownPart(part);
    return rect ? [{ name: part.className, rect }] : [];
  });
  for (const { name, rect } of boxes) {
    if (frame && (rect.left < frame.left - 1 || rect.right > frame.right + 1 || rect.top < frame.top - 1 || rect.bottom > frame.bottom + 1)) problems.push(`${name} is outside the canvas`);
  }
  boxes.forEach((one, index) => {
    for (const other of boxes.slice(index + 1)) {
      const isOver = Math.min(one.rect.right, other.rect.right) - Math.max(one.rect.left, other.rect.left) > 2 && Math.min(one.rect.bottom, other.rect.bottom) - Math.max(one.rect.top, other.rect.top) > 2;
      if (isOver) problems.push(`${one.name} is over ${other.name}`);
    }
  });
  const holderBox = view.querySelector(holder)?.getBoundingClientRect();
  for (const part of view.querySelectorAll(inner)) {
    const rect = shownPart(part);
    if (rect && holderBox && (rect.top < holderBox.top - 2 || rect.bottom > holderBox.bottom + 2)) problems.push(`${part.className} "${part.textContent}" is outside its box`);
  }
  return problems;
}, [partsSelector, innerSelector, boxSelector] as const);

/**
 * The lists of the view on show that scroll (`data-scrolls`, set by views/more-cue.ts, the code under test): each test
 * names the ones it expects, so a list wrongly marked as scrolling cannot hide a part outside its box (review 2026-12-12).
 */
const scrolling = (page: Page): Promise<string[]> => shown(page).evaluate((view) => [...view.querySelectorAll("[data-scrolls]")].map((list) => list.classList[0] ?? ""));

/** Every row of a list that scrolls is brought into the stage's view by scrolling the list, as the host does. */
const everyRowReached = async (page: Page, rows: string): Promise<void> => {
  for (const row of await shown(page).locator(rows).all()) {
    await row.scrollIntoViewIfNeeded();
    await expect(row).toBeInViewport();
  }
};

for (const [width, height] of [[1280, 720], [1920, 1080], [390, 844], [844, 390]] as const) {
  test.describe(`${String(width)} × ${String(height)}`, () => {
    test.skip(({ isMobile, browserName }) => isMobile || browserName !== "chromium", "the fit sets its own window sizes: the Chromium project runs it");
    test.use({ viewport: { width, height }, reducedMotion: "reduce" });

    // 6 and 13 level (H-14 review): the cards are drawn smaller until the heading, the cards and the hint all fit.
    for (const level of [4, 6, 13]) {
      test(`a tie of ${String(level)} with 40-character names: nothing overlaps or leaves the canvas`, async ({ page }) => {
        const names = Array.from({ length: Math.max(6, level) }, (_unused, index) => longName(index));
        await playSaved(page, savedGame(names, names.map((_name, index) => (index < level ? 8 : 1))));
        await jump(page, "tie");
        await expect(shown(page)).toHaveAttribute("data-heroes", "");
        await expect(shown(page).locator(".qp-tie-card")).toHaveCount(level);
        if (process.env["LOOK"]) await page.screenshot({ path: `${process.env["LOOK"]}/tie-${String(width)}x${String(height)}-${String(level)}.png` });
        expect(await layoutProblems(page, ":scope > .qp-view-head, :scope > .qp-hint, .qp-tie-card", ".qp-tie-card", ".qp-tie-cards")).toEqual([]);
        // The cards scroll only on a phone: thirteen upright, six or more on its side; a TV's or a laptop's never do.
        const tieScrolls = (width === 390 && level === 13) || (width === 844 && level >= 6);
        expect(await scrolling(page)).toEqual(tieScrolls ? ["qp-tie-cards"] : []);
        await everyRowReached(page, ".qp-tie-card");
      });
    }

    // Shared places (H-14): 2, 3 or 6 teams level on one place stand together on its step.
    for (const [label, points] of [["2 level on 1st", [9, 9, 5, 3, 1]], ["3 level on 2nd", [9, 5, 5, 5, 1]], ["6 level on 1st", [7, 7, 7, 7, 7, 7, 2]], ["13 level", Array.from({ length: 13 }, () => 4)]] as const) {
      test(`a final with ${label}, 40-character names: one step per place, nothing overlaps or leaves the canvas`, async ({ page }) => {
        const names = points.map((_points, index) => longName(index));
        await playSaved(page, savedGame(names, points));
        await jump(page, "final");
        await expect(shown(page)).toHaveAttribute("data-scene", "done");
        const ranks = await shown(page).locator(".qp-podium-step").evaluateAll((steps) => steps.map((step) => step.getAttribute("data-rank")));
        expect(new Set(ranks).size).toBe(ranks.length);
        if (process.env["LOOK"]) await page.screenshot({ path: `${process.env["LOOK"]}/final-shared-${String(width)}x${String(height)}-${label.replaceAll(" ", "-")}.png` });
        expect(await layoutProblems(page, ":scope > .qp-view-head, .qp-podium-team, .qp-podium-block, .qp-rest-line, :scope > .qh-caption, :scope > .qp-final-foot", ".qp-podium-step", ".qp-podium")).toEqual([]);
        expect(await scrolling(page)).toEqual([]);
      });
    }

    for (const count of [5, 13]) {
      test(`a final of ${String(count)} teams with 40-character names: nothing overlaps or leaves the canvas`, async ({ page }) => {
        const names = Array.from({ length: count }, (_unused, index) => longName(index));
        await playSaved(page, savedGame(names, names.map((_name, index) => 2 * (count - index))));
        await jump(page, "final");
        await expect(shown(page)).toHaveAttribute("data-scene", "done");
        if (process.env["LOOK"]) await page.screenshot({ path: `${process.env["LOOK"]}/final-${String(width)}x${String(height)}-${String(count)}.png` });
        expect(await layoutProblems(page, ":scope > .qp-view-head, .qp-podium-team, .qp-podium-block, .qp-rest-line, :scope > .qh-caption, :scope > .qp-final-foot", ".qp-podium-step", ".qp-podium")).toEqual([]);
        // The rest of the places scroll only on a phone on its side with thirteen teams.
        expect(await scrolling(page)).toEqual(width === 844 && count === 13 ? ["qp-rest"] : []);
        await everyRowReached(page, ".qp-rest-line");
      });
    }
  });
}
