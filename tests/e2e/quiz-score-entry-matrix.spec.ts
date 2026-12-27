import { expect, test, type Locator, type Page } from "@playwright/test";
import { firstTeams } from "../../miniapps/quiz/packages/player/src/game/create.ts";
import { putInLibrary } from "./support/quiz-db.ts";
import { switchHeroesOn } from "./support/quiz-ux.ts";
import { tool } from "./support/quiz-desk.ts";

// Score entry on every layout (hotfix 0.43.1, DECISIONS 2026-12-01): Moni played the free game (a round without answers)
// with 8 teams and their heroes' default names on a laptop and saw no team names at all — the table stood in the answers'
// narrow column, every name 0 px wide, the column heads off to one side. Score entry had been checked only after a
// standard round (quiz-names.spec.ts), and that check skipped a name of no width. Here every kind of round that asks the
// host for points — standard, Golden pyramid, Safe (digits, with what they give), "Make the quizmaster laugh", the free
// game and the tiebreak's answer — with 2, 4, 7, 8 and 13 teams at five window sizes on the stage, and in the host panel:
// every team's head and name show whole (never 0 px), on the same line as its controls, inside the window or a list that
// scrolls, and each column of teams has its heads ("This round" over the controls, "Total" ending with the totals). The
// teams are a new game's fixed cast (`firstTeams(…, () => 0)`): "Quizmage", "B1", "Resident" … as Moni had them.
const root = (page: Page) => page.locator('[data-miniapp="quiz"]');
const stage = (page: Page) => page.locator('.qp-stage[data-stage="live"]');
const shown = (page: Page) => stage(page).locator(".qp-view");
const menu = (page: Page) => page.locator('[data-dialog="menu"]');

const QUIZ_ID = "score-matrix";
const DEFAULTS = { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" };
const NONE = { ...DEFAULTS, seconds: 180, answerType: "none" };
const text = (id: string, prompt: string, answer: object, extra: object = {}): object => ({ id, kind: "text", prompt, answer, ...extra });
/** The laugh round's name: in a Bulgarian quiz "Разсмей куизмастъра" (its default there). */
const LAUGH_NAME = "Make the quizmaster laugh";
const ROUNDS = [
  { id: "rs", kind: "standard", name: "History", defaults: DEFAULTS, questions: [text("qs1", "Who?", { type: "open", text: "Me" }), text("qs2", "When?", { type: "open", text: "Now" }, { points: { value: 2 } })] },
  { id: "rp", kind: "pyramid", name: "Golden pyramid", defaults: { ...DEFAULTS, answerType: "list" }, questions: [1, 2, 3, 4].map((n) => text(`qp${String(n)}`, `Name ${String(n)}`, { type: "list", items: Array.from({ length: n }, (_unused, index) => `Item ${String(index + 1)}`) }, n === 1 ? {} : { points: { value: n } })) },
  { id: "rf", kind: "safe", name: "The safe", data: { bonus: 10 }, defaults: { ...DEFAULTS, answerType: "digit" }, questions: [1, 2, 3, 4, 5].map((n) => text(`qf${String(n)}`, `Digit ${String(n)}?`, { type: "digit", digit: n })) },
  { id: "rl", kind: "laugh", name: LAUGH_NAME, data: { first: 3, second: 1 }, defaults: NONE, questions: [text("ql", "A joke.", { type: "none" }, { points: { value: 3 } })] },
  { id: "rt", kind: "task", name: "Free game", data: { points: 3 }, defaults: NONE, questions: [text("qt", "How well is it done?", { type: "none" }, { points: { value: 3 } })] },
  { id: "tb", kind: "tiebreak", name: "Tiebreak", defaults: DEFAULTS, questions: [text("tq", "In what year did the Berlin Wall fall?", { type: "number", value: 1989 })] },
];
/** The quiz file, in English or (M-01c) in Bulgarian with the laugh round's Bulgarian name. */
const quizFile = (language: "en" | "bg" = "en"): object => ({
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: QUIZ_ID, name: "Score matrix", createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-01T10:00:00.000Z", language, settings: { teams: 4 },
    rounds: language === "en" ? ROUNDS : ROUNDS.map((round) => (round.kind === "laugh" ? { ...round, name: "Разсмей куизмастъра" } : round)),
  },
});

/** A 40-character name (the longest a host can type) for team `index`: "Extraordinarily Long Team Name Number 01" … */
const longName = (index: number): string => `Extraordinarily Long Team Name Number ${String(index + 1).padStart(2, "0")}`;

/** The duck's old default name for team `index` ("Big Quizzard (10)"): the longest default name a saved game carries (TB-11). */
const duckName = (index: number): string => (index === 0 ? "Big Quizzard" : `Big Quizzard (${String(index + 1)})`);

/**
 * A saved game on the title screen: `count` teams of the fixed cast, level on 15 points, so all of them go to the
 * tiebreak. Every second team opened the safe (5 digits + 10: its Safe entry shows what the digits give); the others have
 * 3 digits and the rest in History and the Golden pyramid — rows with and without that line stand in one column.
 */
function savedGame(count: number, name?: (index: number) => string): object {
  const teams = firstTeams(count, String, () => 0).map((team, index) => (name ? { ...team, name: name(index) } : team));
  const each = (points: (index: number) => number): object => Object.fromEntries(teams.map((team, index) => [team.id, points(index)]));
  const scores = { rf: each((index) => (index % 2 === 0 ? 15 : 3)), rs: each((index) => (index % 2 === 0 ? 0 : 2)), rp: each((index) => (index % 2 === 0 ? 0 : 10)) };
  return { v: 1, index: 0, step: 0, teams, nextTeam: count + 1, scores, bonus: {}, winner: null, auto: false, timer: { status: "idle", totalMs: 0, leftMs: 0, cueMs: 0 } };
}

/** How a saved game is played: its teams' names, the quiz's language, the heroes (on unless `heroes: false`). */
interface PlayOptions {
  readonly name?: (index: number) => string;
  readonly language?: "en" | "bg";
  readonly heroes?: boolean;
}

/** Puts the quiz and a saved game of `count` teams in place and plays it, the heroes switched on over the teams (H-15). */
async function playSaved(page: Page, count: number, { name, language = "en", heroes = true }: PlayOptions = {}): Promise<void> {
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [quizFile(language)]);
  await page.evaluate(({ key, value }) => { localStorage.setItem(key, value); }, { key: `quizzard-quiz:v1:game.${QUIZ_ID}`, value: JSON.stringify(savedGame(count, name)) });
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await tool(page).locator("[data-play-quiz]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "title");
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  if (heroes) await switchHeroesOn(page); // Moni's game had them on; a game has them off until the host switches them on (H-15)
}

/**
 * Waits for the player's entrances to end and for two frames: rows are measured where they stay, after the column heads
 * have measured them (views/score-heads.ts, on the frame the table is laid out).
 */
async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((animation) => !(animation instanceof CSSAnimation && animation.animationName.startsWith("qp-")) || animation.playState === "finished"));
  await page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(() => { requestAnimationFrame(resolve); }); }));
}

/** The rounds' score entry screens in the game's order; the tiebreak's answer comes after the last board. */
const ENTRY_SCREENS = /^(score|tally)$/;
const KIND_OF_ENTRY = ["standard", "pyramid", "safe", "laugh", "task", "tiebreak"] as const;

/** Jumps by the menu to the `nth` screen whose id matches `screen` (`-1` = the last one); a long game folds the other rounds' tiles. */
async function jumpTo(page: Page, screen: RegExp, nth: number): Promise<void> {
  await page.keyboard.press("KeyM");
  const items = menu(page).locator("[data-jump-screen]");
  const screens = await items.evaluateAll((all) => all.map((item) => item.getAttribute("data-jump-screen") ?? ""));
  const indexes = screens.flatMap((id, index) => (screen.test(id) ? [index] : []));
  await items.nth(indexes.at(nth) ?? -1).dispatchEvent("click");
}

/**
 * Opens the score entry of round kind `nth` ({@link KIND_OF_ENTRY}) on `audience` (the stage the room sees): a round's
 * points by the menu (an upright or a small stage shows the answers first: Next shows the points); the tiebreak's answer
 * after the last board — every team is level on 0, so all of them shoot.
 */
async function openEntry(page: Page, nth: number, audience: Page = page): Promise<void> {
  if (KIND_OF_ENTRY[nth] === "tiebreak") {
    await jumpTo(page, /^board$/, -1);
    await expect(shown(audience)).toHaveAttribute("data-view", "board");
    // The shootout's opening, its question, then its answer with a row per team.
    for (const view of ["shootout", "slide-view", "shootout-answer"]) {
      await page.keyboard.press("Space");
      await expect(shown(audience)).toHaveAttribute("data-view", view);
    }
  } else {
    await jumpTo(page, ENTRY_SCREENS, nth);
    await expect(shown(audience)).toHaveAttribute("data-view", ENTRY_SCREENS);
    if (audience === page && !(await shown(page).locator('[data-focus="score:t1:more"]').isVisible())) await page.keyboard.press("Space");
  }
  await settle(page);
}

/**
 * What is wrong with the score entry inside `scope` (the stage's view or the host panel), as lines: every team row
 * (`[data-score-row]`, the tiebreak's `.qp-shoot-row`) needs its name whole and wider than 0, inside its row and beside
 * (not over) its controls, not clipped by a box around it and inside the window — or inside a list that scrolls to it;
 * every column head's "This round" stands over the round's controls and its "Total" ends where the totals end.
 */
const problems = (scope: Locator, hasHeroes = true): Promise<string[]> => scope.evaluate((view, heroes) => {
  const out: string[] = [];
  const box = (element: Element): DOMRect => element.getBoundingClientRect();
  const inside = (inner: DOMRect, outer: DOMRect, axis: "x" | "y"): boolean => (axis === "x" ? inner.left >= outer.left - 1 && inner.right <= outer.right + 1 : inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1);
  const at = (rect: DOMRect): string => `${String(Math.round(rect.left))},${String(Math.round(rect.top))} ${String(Math.round(rect.width))}×${String(Math.round(rect.height))}`;
  const overlaps = (a: DOMRect, b: DOMRect): boolean => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  /**
   * Whether a box can be seen: no clipping box hides it, and the window holds it — or a list that scrolls does (then
   * only that list's own content is checked down the page: scrolling it brings the box into view).
   */
  const reachable = (element: HTMLElement): string => {
    const rect = box(element);
    let scrolls = false;
    for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      const scrollY = /auto|scroll/.test(style.overflowY) && parent.scrollHeight > parent.clientHeight;
      if (style.overflowX !== "visible" && !inside(rect, box(parent), "x")) return `clipped across by .${parent.className}`;
      if (!scrolls && style.overflowY !== "visible" && !scrollY && !inside(rect, box(parent), "y")) return `clipped down by .${parent.className}`;
      if (scrollY) scrolls = true;
    }
    if (!inside(rect, new DOMRect(0, 0, innerWidth, innerHeight), "x")) return "out of the window across";
    return scrolls || inside(rect, new DOMRect(0, 0, innerWidth, innerHeight), "y") ? "" : "out of the window down, no list scrolls";
  };
  const rows = [...view.querySelectorAll<HTMLElement>("[data-score-row], .qp-shoot-row")];
  for (const row of rows) {
    const name = row.querySelector<HTMLElement>(".qp-score-name, .qp-shoot-name");
    const controls = row.querySelector<HTMLElement>(".qp-stepper, .qp-score-value, .qp-shoot-entry");
    const label = name?.textContent.trim() ?? "?";
    if (!name || !controls) { out.push(`${label}: no name or no controls`); continue; }
    const head = row.querySelector(".qp-head");
    if (heroes && row.matches("[data-score-row]") && (!head || box(head).width < 1)) out.push(`${label}: no hero head`);
    if (name.clientWidth < 1 || box(name).height < 1) out.push(`${label}: name ${String(name.clientWidth)} px wide`);
    else if (name.scrollWidth > name.clientWidth + 1) out.push(`${label}: name cut (${String(name.scrollWidth)} > ${String(name.clientWidth)})`);
    if (!inside(box(name), box(row), "x") || !inside(box(name), box(row), "y")) out.push(`${label}: name (${at(box(name))}) outside its row (${at(box(row))})`);
    if (!inside(box(controls), box(row), "x") || !inside(box(controls), box(row), "y")) out.push(`${label}: controls (${at(box(controls))}) outside the row (${at(box(row))})`);
    if (overlaps(box(name), box(controls))) out.push(`${label}: name (${at(box(name))}) under the controls (${at(box(controls))})`);
    const where = reachable(name) || reachable(controls);
    if (where !== "") out.push(`${label}: ${where}`);
  }
  // Each column of teams has its heads above it; the heads' words stand over their columns.
  const heads = [...view.querySelectorAll<HTMLElement>(".qp-score-head")].filter((head) => head.checkVisibility());
  for (const row of rows.filter((one) => one.matches("[data-score-row]"))) {
    const rowBox = box(row);
    const head = heads.find((one) => box(one).left < rowBox.right && rowBox.left < box(one).right && box(one).bottom <= rowBox.top + 1);
    const label = row.querySelector(".qp-score-name")?.textContent.trim() ?? "?";
    if (!head) { out.push(`${label}: no column head above its column`); continue; }
    const [roundWord, totalWord] = [...head.children].filter((word) => word.textContent.trim() !== "").map((word) => box(word));
    const entry = row.querySelector(".qp-stepper, .qp-score-value");
    const total = row.querySelector(".qp-score-total");
    if (!roundWord || !totalWord || !entry || !total) { out.push(`${label}: head or cells missing`); continue; }
    const middle = (roundWord.left + roundWord.right) / 2;
    if (middle < box(entry).left - 2 || middle > box(entry).right + 2) out.push(`${label}: "This round" (${String(Math.round(middle))}) not over its controls (${String(Math.round(box(entry).left))}–${String(Math.round(box(entry).right))})`);
    if (Math.abs(totalWord.right - box(total).right) > 8) out.push(`${label}: "Total" ends at ${String(Math.round(totalWord.right))}, the total at ${String(Math.round(box(total).right))}`);
  }
  return out;
}, hasHeroes);

/**
 * What else is wrong around the rows (hotfix 0.43.1 sweep): a Safe's "5 + 10 bonus" must stay inside its row and off
 * every control and name; the steppers of one column stand in one line; the Safe's code stays inside its answers' box
 * and off the rows; the column heads stand just over their first row (not floating above a list centred lower).
 */
const layoutProblems = (scope: Locator): Promise<string[]> => scope.evaluate((view) => {
  const out: string[] = [];
  const box = (element: Element): DOMRect => element.getBoundingClientRect();
  const inside = (inner: DOMRect, outer: DOMRect): boolean => inner.left >= outer.left - 1 && inner.right <= outer.right + 1 && inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1;
  const overlaps = (a: DOMRect, b: DOMRect): boolean => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  const rows = [...view.querySelectorAll<HTMLElement>("[data-score-row]")];
  const parts = rows.flatMap((row) => [...row.querySelectorAll(".qp-score-name, .qp-stepper, .qp-score-total")]);
  for (const gives of view.querySelectorAll<HTMLElement>(".qp-score-gives")) {
    const row = gives.closest("[data-score-row]");
    if (!row || gives.textContent === "" || !gives.checkVisibility()) continue;
    if (!inside(box(gives), box(row))) out.push(`${gives.textContent}: outside its row`);
    if (parts.some((part) => overlaps(box(gives), box(part)))) out.push(`${gives.textContent}: over a name, stepper or total`);
  }
  const columns = Map.groupBy(rows, (row) => Math.round(box(row).left));
  for (const [left, column] of columns) {
    const steppers = new Set(column.flatMap((row) => [...row.querySelectorAll(".qp-stepper")].map((stepper) => Math.round(box(stepper).left))));
    if (steppers.size > 1) out.push(`column at ${String(left)}: steppers at ${[...steppers].join(", ")}`);
    const first = box(column[0] ?? view);
    const head = [...view.querySelectorAll(".qp-score-head")].find((one) => box(one).left < first.right && first.left < box(one).right);
    if (head && first.top - box(head).bottom > 30) out.push(`column at ${String(left)}: heads ${String(Math.round(first.top - box(head).bottom))} px over the first row`);
  }
  const code = view.querySelector(".qp-code-digits");
  const recap = code?.closest(".qp-recap");
  if (code && recap && code.checkVisibility() && !inside(box(code), box(recap))) out.push("the Safe's code outside its answers");
  if (code?.checkVisibility() && rows.some((row) => overlaps(box(code), box(row)))) out.push("the Safe's code over a team's row");
  return out;
});

/** Expects `count` rows inside `scope`, nothing wrong with them. */
async function expectEntry(scope: Locator, count: number, where: string, hasHeroes = true): Promise<void> {
  await expect(scope.locator("[data-score-row], .qp-shoot-row"), where).toHaveCount(count);
  expect.soft(await problems(scope, hasHeroes), where).toEqual([]);
  expect.soft(await layoutProblems(scope), where).toEqual([]);
}

const SIZES = [[1000, 474], [1280, 720], [1920, 1080], [390, 844], [844, 390]] as const;
const COUNTS = [2, 4, 7, 8, 13] as const;

for (const [width, height] of SIZES) {
  test.describe(`${String(width)} × ${String(height)}`, () => {
    test.skip(({ isMobile, browserName }) => isMobile || browserName !== "chromium", "the check sets its own window sizes: the Chromium project runs it");
    test.use({ viewport: { width, height }, reducedMotion: "reduce" });

    for (const count of COUNTS) {
      test(`${String(count)} teams: every round kind's score entry names every team beside its controls, under its column heads`, async ({ page }) => {
        test.slow();
        await playSaved(page, count);
        for (const [nth, kind] of KIND_OF_ENTRY.entries()) {
          await openEntry(page, nth);
          await expectEntry(shown(page), count, `${kind} on the stage`);
        }
      });
    }
  });
}

for (const [width, height] of [[1000, 474], [1280, 720], [1920, 1080]] as const) {
  test.describe(`presenter mode ${String(width)} × ${String(height)}`, () => {
    test.skip(({ isMobile, browserName }) => isMobile || browserName !== "chromium", "the check sets its own window sizes: the Chromium project runs it");
    test.use({ viewport: { width, height }, reducedMotion: "reduce" });

    for (const count of [2, 8, 13] as const) {
      test(`${String(count)} teams: the host panel's score entry of every round kind names every team beside its controls`, async ({ page, context }) => {
        test.slow();
        await playSaved(page, count);
        const opened = context.waitForEvent("page");
        await page.keyboard.press("KeyM");
        await menu(page).locator('[data-menu="audience"]').click();
        const audience = await opened;
        const controls = page.locator("[data-panel] .qp-host-controls");
        for (const [nth, kind] of KIND_OF_ENTRY.entries()) {
          await openEntry(page, nth, audience);
          await expectEntry(controls, count, `${kind} in the host panel`);
          // The rows come first in the panel: the first team is in the window without scrolling (a laptop's 1000 × 474).
          if (kind !== "tiebreak") await expect.soft(controls.locator("[data-score-row]").first(), `${kind} in the host panel`).toBeInViewport();
        }
        await audience.close();
      });
    }
  });
}

// || M-01c (0.45.0, DECISIONS 2026-12-01): the three layouts the 0.43.1 sweep left — (5) 40-character names on an upright
// phone with 12 teams (cut to "Extraordin…" in score entry; the tiebreak's rows drawn at 6–8 px), (8) the laugh round's
// eighth row half under the points guide on an upright phone in Bulgarian, (9) twelve teams in the tiebreak's answer and
// on the tie screen at a low laptop window and a phone on its side (words and buttons too small to read or tap; at 16:9
// the twelfth tie card alone on a second line). With the heroes off (a game's default since 0.44.0) and on.

/**
 * What cannot be read or used on a crowded screen, as lines: a team's name (score entry, the tiebreak's rows, the tie
 * screen) drawn below the stage's least readable size (about 13 real px) or not whole ("…" or a clipped line); a host's button or field of a team's row smaller
 * than 24 × 24 px (WCAG 2.2 AA) or with words below 13 real px, as the Safe's bonus and the column heads' words; a list
 * that hides rows without its cue; the tie screen's teams in lines of uneven length (one left alone on a line of its own).
 */
const unreadable = (scope: Locator): Promise<string[]> => scope.evaluate((view) => {
  const out: string[] = [];
  const canvas = view.closest<HTMLElement>(".qp-canvas");
  const scale = canvas ? canvas.getBoundingClientRect().width / canvas.offsetWidth : 1;
  const px = (element: Element): number => Math.round(parseFloat(getComputedStyle(element).fontSize) * scale * 10) / 10;
  for (const name of view.querySelectorAll<HTMLElement>(".qp-score-name, .qp-shoot-name, .qp-tie-name")) {
    const label = name.textContent.trim();
    if (px(name) < 12.9) out.push(`${label}: name at ${String(px(name))} px`);
    const isClipped = getComputedStyle(name).overflow !== "visible" && name.scrollHeight > name.clientHeight + 2;
    if (name.scrollWidth > name.clientWidth + 1 || isClipped) out.push(`${label}: name not whole (${String(name.scrollWidth)} × ${String(name.scrollHeight)} in ${String(name.clientWidth)} × ${String(name.clientHeight)})`);
  }
  // The Safe's "5 + 10 bonus" and the column heads' words: at least the names' size (0.45.0 review).
  for (const words of view.querySelectorAll<HTMLElement>(".qp-score-gives, .qp-score-head > span")) {
    if (words.textContent.trim() !== "" && words.checkVisibility() && px(words) < 12.9) out.push(`${words.textContent.trim()}: words at ${String(px(words))} px`);
  }
  // A list that hides rows below its end says so (views/more-cue.ts): its last row fades out.
  for (const list of view.querySelectorAll<HTMLElement>(".qp-score-rows, .qp-shoot-rows, .qp-tie-cards")) {
    const hasMore = list.scrollTop + list.clientHeight < list.scrollHeight - 2;
    if (hasMore !== list.hasAttribute("data-more")) out.push(`.${list.className}: ${hasMore ? "more rows below, no cue" : "a cue, nothing below"}`);
  }
  for (const control of view.querySelectorAll<HTMLElement>(":is([data-score-row], .qp-shoot-row, .qp-tie-card) :is(button, input)")) {
    if (!control.checkVisibility()) continue;
    const { width, height } = control.getBoundingClientRect();
    const label = control.getAttribute("aria-label") ?? control.textContent.trim();
    if (width < 23.5 || height < 23.5) out.push(`${label}: ${String(Math.round(width))} × ${String(Math.round(height))} px`);
    if (control.matches(".qp-button") && px(control) < 12.9) out.push(`${label}: words at ${String(px(control))} px`);
  }
  const lines = Map.groupBy([...view.querySelectorAll(".qp-tie-card")], (card) => Math.round(card.getBoundingClientRect().top));
  const lengths = [...lines.values()].map((line) => line.length);
  if (Math.max(...lengths) - Math.min(...lengths) > 1) out.push(`tie lines of ${lengths.join(", ")} teams`);
  return out;
});

/** Expects every team's row of `scope` reachable and readable (see {@link problems}, {@link unreadable}). */
async function expectReadable(scope: Locator, count: number, where: string, hasHeroes: boolean): Promise<void> {
  await expect(scope.locator("[data-score-row], .qp-shoot-row, .qp-tie-card"), where).toHaveCount(count);
  expect.soft(await problems(scope, hasHeroes), where).toEqual([]);
  expect.soft(await unreadable(scope), where).toEqual([]);
}

/** From the tiebreak's answer (every team still level) to the tie screen: "Skip to the tie screen". */
async function openTie(page: Page): Promise<void> {
  await shown(page).locator("[data-shoot-skip]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "tie");
  await settle(page);
}

for (const heroes of [false, true]) {
  test.describe(`readable with many teams, heroes ${heroes ? "on" : "off"} (M-01c)`, () => {
    test.skip(({ isMobile, browserName }) => isMobile || browserName !== "chromium", "the check sets its own window sizes: the Chromium project runs it");
    test.use({ reducedMotion: "reduce" });

    test("390 × 844, 13 teams with 40-character names: every name whole at 13 px or more in every score entry and the tiebreak", async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width: 390, height: 844 });
      await playSaved(page, 13, { name: longName, heroes });
      for (const [nth, kind] of KIND_OF_ENTRY.entries()) {
        await openEntry(page, nth);
        await expectReadable(shown(page), 13, kind, heroes);
      }
    });

    test("390 × 844, Bulgarian, 8 teams: the laugh round's points show every row whole, none under the points guide", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await playSaved(page, 8, { language: "bg", heroes });
      await openEntry(page, KIND_OF_ENTRY.indexOf("laugh"));
      await expectEntry(shown(page), 8, "laugh", heroes);
      const list = shown(page).locator(".qp-score-rows");
      const rows = shown(page).locator("[data-score-row]");
      for (let index = 0; index < 8; index += 1) await expect.soft(rows.nth(index), `row ${String(index + 1)}`).toBeInViewport({ ratio: 0.99 });
      expect(await list.evaluate((element) => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
    });

    for (const [width, height] of [[1000, 474], [844, 390], [1280, 720], [390, 844]] as const) {
      test(`${String(width)} × ${String(height)}, 13 teams level: the tiebreak's answer and the tie screen readable, buttons 24 px or more`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await playSaved(page, 13, { heroes });
        await openEntry(page, KIND_OF_ENTRY.indexOf("tiebreak"));
        await expectReadable(shown(page), 13, "tiebreak", heroes);
        await openTie(page);
        await expectReadable(shown(page), 13, "tie", heroes);
      });
    }

    // 0.45.0 CI: on an upright phone the tie screen's rows cut "Big Quizzard (10)" (272–289 of 217 canvas px) — the
    // name takes a second line in its row, the row no taller (DECISIONS 2026-12-02).
    test("390 × 844, 12 teams level with the duck's old default names: every name whole on the tie screen, 12 rows in view", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await playSaved(page, 12, { name: duckName, heroes });
      await openEntry(page, KIND_OF_ENTRY.indexOf("tiebreak"));
      await openTie(page);
      await expectReadable(shown(page), 12, "tie", heroes);
      for (let index = 0; index < 12; index += 1) await expect.soft(shown(page).locator(".qp-tie-card").nth(index), `row ${String(index + 1)}`).toBeInViewport({ ratio: 0.99 });
    });
  });
}
