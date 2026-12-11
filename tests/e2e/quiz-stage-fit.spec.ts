import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { axe, switchHeroesOn } from "./support/quiz-ux.ts";

// The stage at every size: the audit of 0.58.4 (docs/research/UX-AUDIT-2026-12-11.md, reports C, D and E) and Moni's
// rules of 2026-12-11 (LEARNINGS): a button never shows a cut label (its mark alone, its words its name); a list taller
// than its screen scrolls inside it, under its heading and above the bar, with a cue that there is more; a team's name
// uses the room there is; small texts keep the stage's least size (`--qp-least`). DECISIONS 2026-12-11.
// Measured where everything stays: the heroes' scenes play in short (they wait for nothing here).
test.use({ reducedMotion: "reduce" });

const root = (page: Page): Locator => page.locator('[data-miniapp="quiz"]');
const stage = (page: Page): Locator => page.locator('.qp-stage[data-stage="live"]');
const shown = (page: Page): Locator => stage(page).locator(".qp-view");
const bar = (page: Page): Locator => page.locator(".qp-player > .qp-bar");

type Lang = "en" | "bg" | "de";
const QUIZ_ID = "stage-fit";
const DEFAULTS = { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" };
/** Rules of 600 characters, the most a round's rules may have (C-04). */
const RULES = "Each team writes its answers on one sheet of paper. No phones, no shouting, no looking at the next table. ".repeat(6).slice(0, 600);
/** A 300-character answer (C-05: the recap clamped answers to three lines). */
const LONG_ANSWER = "The captain of the Danube steamship company wore his cap on the long trip down the river, past the vineyards and the old castles, from the harbour of Vienna to the delta, where the river meets the Black Sea; the crew waved flags at every town and the people on the banks waved back all day long until the evening".slice(0, 300);
const text = (id: string, prompt: string, answer: object, extra: object = {}): object => ({ id, kind: "text", prompt, answer, ...extra });
const LONG_NOTE = "1 for the band, 2 for the song, 3 for both and one more for the year of release";

/** A quiz of a standard round (rules, long answers, a long points note on its second question), a safe and a tiebreak. */
function quizFile(language: Lang, teams = 4): object {
  const questions = [1, 2, 3, 4].map((n) => text(`q${String(n)}`, `Question ${String(n)}?`, { type: "open", text: n === 1 ? LONG_ANSWER : `Answer ${String(n)}` }, n === 2 ? { points: { value: 2, note: LONG_NOTE } } : {}));
  return {
    format: "quizzard-quiz", version: 1, media: [],
    quiz: {
      id: QUIZ_ID, name: "Stage fit", createdAt: "2026-12-11T10:00:00.000Z", updatedAt: "2026-12-11T10:00:00.000Z", language, settings: { teams },
      rounds: [
        { id: "r1", kind: "standard", name: "History", rules: RULES, defaults: DEFAULTS, questions },
        { id: "rf", kind: "safe", name: "The safe", data: { bonus: 10 }, defaults: { ...DEFAULTS, answerType: "digit" }, questions: [1, 2, 3, 4, 5].map((n) => text(`qf${String(n)}`, `Digit ${String(n)}?`, { type: "digit", digit: n })) },
        { id: "tb", kind: "tiebreak", name: "Tiebreak", defaults: DEFAULTS, questions: [text("tq", "In what year did the Berlin Wall fall?", { type: "number", value: 1989 })] },
      ],
    },
  };
}

/** A 40-character name (the longest a host can type) for team `index`. */
const longName = (index: number): string => `Extraordinarily Long Team Name Number ${String(index + 1).padStart(2, "0")}`;
const shortName = (index: number): string => `Team ${String(index + 1)}`;
const HEROES = ["wizard", "duck", "alien", "unicorn", "stichy", "banana-goof"];

/** A saved game on the title screen: `count` teams, each a point behind the one before (or all level). */
function savedGame(count: number, name: (index: number) => string, level: boolean): object {
  const teams = Array.from({ length: count }, (_unused, index) => ({ id: `t${String(index + 1)}`, name: name(index), hero: HEROES[index % HEROES.length], colour: index }));
  const scores = { r1: Object.fromEntries(teams.map((team, index) => [team.id, level ? 5 : 12 - index])) };
  return { v: 1, index: 0, step: 0, teams, nextTeam: count + 1, scores, bonus: {}, winner: null, auto: false, timer: { status: "idle", totalMs: 0, leftMs: 0, cueMs: 0 } };
}

interface Game {
  readonly count: number;
  readonly name?: (index: number) => string;
  readonly lang?: Lang;
  readonly heroes?: boolean;
  readonly level?: boolean;
}

/** Puts the quiz and a saved game in the library, plays it and stops on the teams screen. */
async function playSaved(page: Page, { count, name = shortName, lang = "en", heroes = false, level = false }: Game): Promise<void> {
  await page.goto("./#/quiz");
  await expect(root(page).locator(".quiz-library, .quiz-card, h1").first()).toBeVisible();
  await putInLibrary(page, [quizFile(lang)]);
  await page.evaluate(({ key, value }) => { localStorage.setItem(key, value); }, { key: `quizzard-quiz:v1:game.${QUIZ_ID}`, value: JSON.stringify(savedGame(count, name, level)) });
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await root(page).locator("[data-play-quiz]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "title");
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  if (heroes) await switchHeroesOn(page);
}

/** Waits for the entrances and the heroes' scenes to end, then two frames (the fits run after a layout). */
async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((animation) => !(animation instanceof CSSAnimation && animation.animationName.startsWith("qp-")) || animation.playState === "finished"));
  await page.waitForFunction(() => [...document.querySelectorAll("[data-scene]")].every((scene) => scene.getAttribute("data-scene") !== "run"), undefined, { timeout: 15_000 });
  await page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(() => { requestAnimationFrame(resolve); }); }));
}

/** Jumps by the menu to the `nth` screen whose id matches `screen` (`-1` = the last one). */
async function jumpTo(page: Page, screen: RegExp, nth = 0): Promise<void> {
  await page.keyboard.press("KeyM");
  const items = page.locator('[data-dialog="menu"] [data-jump-screen]');
  const ids = await items.evaluateAll((all) => all.map((item) => item.getAttribute("data-jump-screen") ?? ""));
  await items.nth(ids.flatMap((id, index) => (screen.test(id) ? [index] : [])).at(nth) ?? -1).dispatchEvent("click");
  await expect(page.locator('[data-dialog="menu"]')).toBeHidden();
  await settle(page);
}

/** Opens the first round's score entry: a small or upright stage shows the answers first, Next the points. */
async function toEntry(page: Page): Promise<void> {
  await jumpTo(page, /^score/);
  if (await shown(page).locator(".qp-score-rows").isVisible()) return;
  await page.keyboard.press("Space");
  await settle(page);
}

interface Box { readonly top: number; readonly bottom: number; readonly left: number; readonly right: number }
const box = (locator: Locator): Promise<Box> => locator.evaluate((element) => { const rect = element.getBoundingClientRect(); return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right }; });
const meets = (a: Box, b: Box): boolean => a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5 && a.left < b.right - 0.5 && b.left < a.right - 0.5;

/**
 * Checks a list that may scroll: it overlaps neither its view's heading nor the control bar; scrolled to its end, its
 * last row stands whole inside it; and when it scrolls it says so (`data-scrolls`, `data-more` at its top).
 */
async function expectScrollsInPlace(page: Page, list: Locator, head: Locator): Promise<void> {
  await expect(list).toBeVisible();
  const own = await box(list);
  expect(meets(own, await box(head)), "the list lies over the heading").toBe(false);
  expect(own.bottom, "the list reaches under the bar").toBeLessThanOrEqual((await box(bar(page))).top + 0.5);
  const scrolls = await list.evaluate((element) => element.scrollHeight > element.clientHeight + 2);
  if (scrolls) {
    await expect(list).toHaveAttribute("data-scrolls", "");
    await expect(list).toHaveAttribute("data-more", "");
  }
  await list.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect(list).not.toHaveAttribute("data-more", "");
  const last = await box(list.locator(":scope > li").last());
  expect(last.bottom).toBeLessThanOrEqual(own.bottom + 1);
  expect(last.top).toBeGreaterThanOrEqual(own.top - 1);
}

test.describe("a bar button never shows a cut label (D-01, E-01)", () => {
  for (const lang of ["en", "bg", "de"] as const) {
    test(`at 320 px in ${lang}: its words whole or its mark alone, its name kept`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await playSaved(page, { count: 4, lang });
      for (const screen of [/^question/, /^answers/, /^score/]) {
        await jumpTo(page, screen);
        for (const button of await bar(page).locator("button[data-words]").all()) {
          if (!(await button.isVisible())) continue;
          expect(await button.getAttribute("aria-label")).not.toBe("");
          const words = button.locator(".qp-bar-words");
          if ((await button.getAttribute("data-mark-only")) !== null) await expect(words).toBeHidden();
          else expect(await words.evaluate((element) => element.scrollWidth <= element.clientWidth + 0.5)).toBe(true);
        }
      }
      // "Next" is 34 px wide in a 29 px box there: the arrow alone.
      await expect(bar(page).locator('[data-control="next"]')).toHaveAttribute("data-mark-only", "");
    });
  }

  test("a wide window shows the words", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await playSaved(page, { count: 4 });
    await expect(bar(page).locator('[data-control="next"]')).not.toHaveAttribute("data-mark-only", "");
    await expect(bar(page).locator('[data-control="next"] .qp-bar-words')).toBeVisible();
  });
});

test.describe("a list taller than its screen scrolls under its heading, above the bar (D-02, D-03, D-06)", () => {
  for (const heroes of [false, true]) {
    test(`twelve teams at 320×568, heroes ${heroes ? "on" : "off"}: the board, the final's places and the score entry`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await playSaved(page, { count: 12, heroes });
      await jumpTo(page, /^board/);
      await expectScrollsInPlace(page, shown(page).locator(".qp-board-rows"), shown(page).locator(".qp-view-head"));
      await jumpTo(page, /^final/);
      const rest = shown(page).locator(".qp-rest");
      await expectScrollsInPlace(page, rest, shown(page).locator(".qp-view-head"));
      expect(meets(await box(rest), await box(shown(page).locator(".qp-final-foot")))).toBe(false);
      await toEntry(page);
      await expectScrollsInPlace(page, shown(page).locator(".qp-score-rows"), shown(page).locator(".qp-view-head"));
    });
  }

  test("twelve teams on a phone on its side (740×360): two columns of score entry that scroll (D-07, C-15)", async ({ page }) => {
    await page.setViewportSize({ width: 740, height: 360 });
    await playSaved(page, { count: 12, name: longName });
    await toEntry(page);
    const rows = shown(page).locator(".qp-score-rows");
    await expect(rows).toBeVisible();
    expect(await rows.evaluate((list) => getComputedStyle(list).gridTemplateColumns.split(" ").length)).toBeLessThanOrEqual(2);
    await expectScrollsInPlace(page, rows, shown(page).locator(".qp-view-head"));
  });

  test("the field with the focus stays in view when the window gets shorter (a phone's keyboard, C-15)", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await playSaved(page, { count: 12 });
    await toEntry(page);
    const rows = shown(page).locator(".qp-score-rows");
    const field = rows.locator("input").nth(5);
    await field.focus();
    await page.setViewportSize({ width: 360, height: 380 });
    await settle(page);
    const list = await box(rows);
    const own = await box(field);
    expect(own.top).toBeGreaterThanOrEqual(list.top - 1);
    expect(own.bottom).toBeLessThanOrEqual(list.bottom + 1);
  });
});

test("long names use the room there is on a TV: two lines, one size for a list, whole (C-01)", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await playSaved(page, { count: 12, name: longName });
  for (const [screen, names] of [[/^score/, ".qp-score-name"], [/^board/, ".qp-board-name"], [/^final/, ".qp-rest-name"]] as const) {
    await jumpTo(page, screen);
    const found = await shown(page).locator(names).evaluateAll((all) => all.map((name) => ({ cut: name.scrollWidth > name.clientWidth + 1 || name.scrollHeight > name.clientHeight + parseFloat(getComputedStyle(name).fontSize) / 4, size: getComputedStyle(name).fontSize, title: name.getAttribute("title") })));
    expect(found.filter((name) => name.cut || name.title !== null), `${names} cut`).toEqual([]);
    expect(new Set(found.map((name) => name.size)).size, `${names}: one size`).toBe(1);
  }
});

test("600 characters of rules and a 300-character answer are read whole (C-04, C-05)", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await playSaved(page, { count: 4 });
  await jumpTo(page, /^rules/);
  const rules = shown(page).locator(".qp-rules-text");
  await expect(rules).toHaveText(RULES.trim());
  expect(await rules.evaluate((element) => getComputedStyle(element).getPropertyValue("-webkit-line-clamp"))).toBe("none");
  expect(await rules.evaluate((element) => element.scrollHeight <= element.clientHeight + 1 || element.hasAttribute("data-scrolls"))).toBe(true);
  await jumpTo(page, /^score/);
  const recap = shown(page).locator(".qp-recap-text").first();
  await expect(recap).toContainText(LONG_ANSWER);
  expect(await recap.evaluate((element) => element.scrollHeight <= element.clientHeight + 1)).toBe(true);
});

test.describe("small texts keep the stage's least size: 12 px on a phone, 22 of the stage's 900 px on a TV (C-08, D-08, E-10)", () => {
  for (const [width, height] of [[360, 740], [1920, 1080]] as const) {
    test(`${String(width)}×${String(height)}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      // Without the heroes: their board and final are drawn smaller as a whole until the scene fits (heroes/scenes/fit.ts).
      await playSaved(page, { count: 4 });
      for (const screen of [/^question/, /^score/, /^board/, /^final/]) {
        await jumpTo(page, screen);
        const small = await shown(page).evaluate((view) => {
          const canvas = view.closest<HTMLElement>(".qp-canvas");
          const floor = Math.max(12, 22 * (canvas ? canvas.getBoundingClientRect().height / canvas.offsetHeight : 1));
          const leaves = [...view.querySelectorAll<HTMLElement>("*")].filter((element) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true })
            && [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "")
            && element.closest(".qp-brand, svg, .qp-visually-hidden, [aria-hidden='true']") === null
            // A name the name fit drew smaller to read whole (a podium step shared by several teams): whole wins there (quiz-names).
            && element.style.getPropertyValue("--qp-name-fit") === "");
          // The real size: the canvas is scaled as a whole (a transform), the heroes' fits by `zoom`.
          return leaves.flatMap((element) => {
            const size = parseFloat(getComputedStyle(element).fontSize) * (element.getBoundingClientRect().height / Math.max(1, element.offsetHeight));
            return size < floor - 0.5 ? [`${element.className}: ${size.toFixed(1)} < ${floor.toFixed(1)}`] : [];
          });
        });
        expect(small).toEqual([]);
      }
    });
  }
});

test("the timer's dial stands in the same place on every question, a long points note or not (C-12)", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await playSaved(page, { count: 4 });
  const places: number[] = [];
  for (const nth of [0, 1]) {
    await jumpTo(page, /^question/, nth);
    places.push((await box(shown(page).locator(".qp-dial"))).left);
  }
  expect(Math.abs((places[0] ?? 0) - (places[1] ?? 1))).toBeLessThan(1);
});

test("the stage hyphenates in the quiz's language (C-11)", async ({ page }) => {
  await playSaved(page, { count: 4, lang: "de" });
  expect(await stage(page).locator(".qp-canvas").evaluate((canvas) => [canvas.closest("[lang]")?.getAttribute("lang"), getComputedStyle(canvas).hyphens])).toEqual(["de", "auto"]);
});

test.describe("targets and cues (D-12)", () => {
  test("the tie screen's buttons are a finger's size with eight level teams on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await playSaved(page, { count: 8, level: true });
    await jumpTo(page, /^tie/);
    for (const button of await shown(page).locator(".qp-tie-controls button").all()) {
      const size = await button.boundingBox();
      expect(Math.min(size?.width ?? 0, size?.height ?? 0)).toBeGreaterThanOrEqual(43.5);
    }
  });

  test("the hero picker is a finger wide; the title names no key; no idle timer", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await playSaved(page, { count: 4, heroes: true });
    const pick = await shown(page).locator(".qh-pick").first().boundingBox();
    expect(pick?.width ?? 0).toBeGreaterThanOrEqual(43.5);
    await jumpTo(page, /^title/);
    await expect(shown(page).locator(".qp-hint")).toHaveText("Select “Next” to begin"); // no Space key on a phone
    await expect(page.locator('.qp-bar [data-control="timer"]')).toBeHidden();
  });
});

test("a game opened again: the strip covers neither the slide's top line nor a control (E-07)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await playSaved(page, { count: 4 });
  await jumpTo(page, /^question/);
  await page.locator('.qp-bar [data-control="exit"]').click();
  await root(page).locator("[data-play-quiz]").click();
  const strip = page.locator("[data-undo-strip]");
  await expect(strip).toContainText("Continuing your last game");
  await settle(page);
  const own = await box(strip);
  for (const part of await shown(page).locator(".quiz-slide-top, button, input").all()) {
    if (await part.isVisible()) expect(meets(own, await box(part))).toBe(false);
  }
  for (const button of await bar(page).locator("button").all()) if (await button.isVisible()) expect(meets(own, await box(button))).toBe(false);
});

test("'Play alone' is never under the logo (D-04)", async ({ page }) => {
  for (const [width, height, count] of [[320, 568, 4], [740, 360, 12]] as const) {
    await page.setViewportSize({ width, height });
    await playSaved(page, { count });
    const alone = shown(page).locator("[data-play-alone]");
    await alone.scrollIntoViewIfNeeded();
    const middle = await alone.evaluate((button) => { const rect = button.getBoundingClientRect(); const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2); return top !== null && button.contains(top); });
    expect(middle).toBe(true);
  }
});

test("played alone, a long score list is a stop of its own and shows its last row (E-02)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("./#/quiz");
  await expect(root(page).locator(".quiz-library, .quiz-card, h1").first()).toBeVisible();
  const choices = [{ id: "a", text: "Mars" }, { id: "b", text: "Venus" }];
  const questions = Array.from({ length: 8 }, (_unused, index) => ({ id: `c${String(index)}`, kind: "text", prompt: `Which planet is red? (${String(index + 1)})`, answer: { type: "choice", options: choices, correct: ["a"] } }));
  await putInLibrary(page, [{ format: "quizzard-quiz", version: 1, media: [], quiz: { id: "alone", name: "Alone", createdAt: "2026-12-11T10:00:00.000Z", updatedAt: "2026-12-11T10:00:00.000Z", language: "en", settings: { teams: 1 }, rounds: [{ id: "r1", kind: "standard", name: "Planets", defaults: DEFAULTS, questions }] } }]);
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await root(page).locator("[data-play-quiz]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "title");
  await jumpTo(page, /^score/);
  const rows = shown(page).locator(".qp-solo-rows");
  await expect(rows).toHaveAttribute("data-scrolls", "");
  await expect(rows).toHaveAttribute("tabindex", "0");
  await axe(page, "solo score");
  await expectScrollsInPlace(page, rows, shown(page).locator(".qp-view-head"));
});
