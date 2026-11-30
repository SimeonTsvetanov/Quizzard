import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { axe } from "./support/quiz-ux.ts";

// Heroes on stage (docs/quiz-creator/HEROES-PLAN.md): the main side's seams and the menu switch (H-06).
// Every view on a live stage or a preview is marked `data-hero-mode` while the heroes are on and loaded:
// `play` = the stage arrived from another screen (its scene plays once), `end` = a first draw or a redraw
// (no scene), `still` = a preview. The teams screen and the hero picker (H-07): each hero stands in place of
// its team's number badge, the host's is a button that opens the picker. The whole feature (H-11): no serious
// accessibility problem on the heroes' screens, in both themes.
const root = (page: Page) => page.locator('[data-miniapp="quiz"]');
const stage = (page: Page) => page.locator('.qp-stage[data-stage="live"]');
const shown = (page: Page) => stage(page).locator(".qp-view");
const panel = (page: Page) => page.locator("[data-panel]");
const menu = (page: Page) => page.locator('[data-dialog="menu"]');
/** Anything of the heroes in the page: a hero element, or a view marked for its heroes. */
const anyHero = (page: Page) => page.locator("[data-qh], [data-hero-mode]");

/** A quiz with a few screens to move through. */
const QUIZ = {
  format: "quizzard-quiz",
  version: 1,
  media: [],
  quiz: {
    id: "heroes-quiz", name: "Heroes night", createdAt: "2026-11-30T10:00:00.000Z", updatedAt: "2026-11-30T10:00:00.000Z", language: "en", settings: { teams: 3 },
    rounds: [{
      id: "r1", kind: "standard", name: "History", rules: "No phones.", defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" },
      questions: [{ id: "q1", kind: "text", prompt: "Which river flows through Paris?", answer: { type: "open", text: "The Seine" } }],
    }],
  },
};

/**
 * Puts the quiz into the creator's library and starts playing it: the title on the stage.
 * @param page - the page
 * @param game - a saved game of the quiz to go on with; left out = a new game
 */
async function play(page: Page, game?: object): Promise<void> {
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [QUIZ]);
  if (game) await page.evaluate(({ key, value }) => { localStorage.setItem(key, value); }, { key: `quizzard-quiz:v1:game.${QUIZ.quiz.id}`, value: JSON.stringify(game) });
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await root(page).locator("[data-play-quiz]").click();
  await expect(stage(page).locator('[data-view="title"]')).toBeVisible();
}

test("presenter mode: the audience window opened mid-game shows the end state, the host's scene ends, and closing the window does not replay it", async ({ page, context }) => {
  await play(page);
  // The heroes' chunk arrives after the first draw: the title is drawn again, in its end state.
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end");
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "play");
  const opened = context.waitForEvent("page");
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-menu="audience"]').click();
  const audience = await opened;
  await expect(shown(audience)).toHaveAttribute("data-view", "teams-view");
  await expect(shown(audience)).toHaveAttribute("data-hero-mode", "end"); // opened mid-game: a first draw
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end"); // the host's hidden stage stopped its scene
  await expect(panel(page).locator('[data-card="now"] .qp-view')).toHaveAttribute("data-hero-mode", "still");
  // A move while presenting plays in the room's window.
  await panel(page).locator('[data-control="next"]').click();
  await expect(shown(audience)).not.toHaveAttribute("data-view", "teams-view");
  await expect(shown(audience)).toHaveAttribute("data-hero-mode", "play");
  const now = await shown(audience).getAttribute("data-view");
  await audience.close();
  await expect(panel(page)).toHaveCount(0);
  await expect(shown(page)).toHaveAttribute("data-view", now ?? "");
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end"); // back on the host's stage: no replay
});

test("Heroes on stage in the menu: off leaves no hero anywhere and is kept over a reload; on brings them back", async ({ page }) => {
  await play(page);
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end");
  await page.keyboard.press("KeyM");
  const box = menu(page).getByRole("checkbox", { name: "Heroes on stage" });
  await expect(box).toBeChecked(); // on by default
  await expect(menu(page)).toContainText("Each team has a hero that acts out the standings and the award ceremony.");
  await box.uncheck();
  await page.keyboard.press("Escape");
  await expect(anyHero(page)).toHaveCount(0);
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  await expect(anyHero(page)).toHaveCount(0);
  await page.reload();
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  await expect(anyHero(page)).toHaveCount(0);
  await page.keyboard.press("KeyM");
  await expect(box).not.toBeChecked();
  await box.check();
  await page.keyboard.press("Escape");
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end"); // loaded now, drawn again: no scene
});

const picker = (page: Page) => page.locator('[data-dialog="hero"]');
const option = (page: Page, name: string) => picker(page).getByRole("button", { name, exact: true });
/** The hero buttons of a teams list (the stage's, or the host panel's). */
const heroButtons = (scope: Locator) => scope.locator(".qh-pick");
/** The `<hero>:<colour>` each slot of a teams list shows. */
const heroKeys = (scope: Locator) => scope.locator(".qh-slot").evaluateAll((slots) => slots.map((slot) => slot.getAttribute("data-qh-key")));

/** Plays on to the teams screen, its heroes drawn. */
async function toTeams(page: Page): Promise<void> {
  await play(page);
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  await expect(heroButtons(shown(page))).toHaveCount(3);
}

test("Teams screen: a hero stands in place of each number; the host picks one with the mouse, and with the keyboard (arrows, Enter, Space, Escape), and the focus comes back to the hero button", async ({ page }) => {
  await toTeams(page);
  const buttons = heroButtons(shown(page));
  await expect(buttons).toHaveText(["1", "2", "3"]); // the number on the hero's corner
  expect(await Promise.all([0, 1, 2].map((index) => buttons.nth(index).getAttribute("aria-label")))).toEqual(["1. Hero of Team 1: Quizzard the Wizard. Change", "2. Hero of Team 2: Brainy Banana. Change", "3. Hero of Team 3: Grumpy Banana. Change"]);
  await expect(shown(page).locator(".qp-team-number")).toHaveCount(0);
  await expect(shown(page).locator(".qp-hint")).toContainText("Tap a hero to change it.");
  // The mouse: the picker opens on the team's hero, a click on another closes it and the same button shows it.
  await buttons.first().evaluate((button) => { button.setAttribute("data-was", ""); });
  await buttons.first().click();
  await expect(picker(page)).toBeVisible();
  await expect(picker(page).getByRole("heading")).toHaveText("Choose a hero");
  await expect(picker(page).getByRole("group", { name: "Team 1" }).getByRole("button")).toHaveCount(7);
  await expect(option(page, "Quizzard the Wizard")).toHaveAttribute("aria-pressed", "true");
  await expect(option(page, "Quizzard the Wizard")).toBeFocused();
  await axe(page, "hero picker");
  await option(page, "The Alien").click();
  await expect(picker(page)).toHaveCount(0);
  await expect(buttons.first()).toHaveAttribute("aria-label", "1. Hero of Team 1: The Alien. Change");
  await expect(buttons.first()).toHaveAttribute("data-was", ""); // swapped inside the same button
  expect(await heroKeys(shown(page))).toEqual(["alien:0", "banana-nerd:1", "banana-grump:2"]);
  // The keyboard: Escape changes nothing and gives the focus back.
  await buttons.nth(1).focus();
  await page.keyboard.press("Enter");
  await expect(option(page, "Brainy Banana")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(option(page, "Grumpy Banana")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(option(page, "Quizzard the Wizard")).toBeFocused();
  await page.keyboard.press("ArrowLeft"); // round the end
  await expect(option(page, "The Unicorn")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(picker(page)).toHaveCount(0);
  await expect(buttons.nth(1)).toBeFocused();
  await expect(buttons.nth(1)).toHaveAttribute("aria-label", "2. Hero of Team 2: Brainy Banana. Change");
  // Enter chooses, and the focus is back on the hero button, which now shows the new hero.
  await page.keyboard.press("Enter");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await expect(picker(page)).toHaveCount(0);
  await expect(buttons.nth(1)).toBeFocused();
  await expect(buttons.nth(1)).toHaveAttribute("aria-label", "2. Hero of Team 2: The Unicorn. Change");
  // Space chooses too.
  await page.keyboard.press("Space");
  await page.keyboard.press("Home");
  await page.keyboard.press("Space");
  await expect(picker(page)).toHaveCount(0);
  await expect(buttons.nth(1)).toBeFocused();
  expect(await heroKeys(shown(page))).toEqual(["alien:0", "wizard:1", "banana-grump:2"]);
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view"); // Space in the picker never moved the game on
  // The choice is the game's: kept over a reload.
  await page.reload();
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  await expect.poll(() => heroKeys(shown(page))).toEqual(["alien:0", "wizard:1", "banana-grump:2"]);
});

test("Teams screen: a team added waves hello, alone; a renamed one waves once its name has settled", async ({ page }) => {
  await toTeams(page);
  const waving = shown(page).locator('.qh-slot .ch[data-anim="wave"]');
  await expect(waving).toHaveCount(0); // arrived: nobody waves
  await shown(page).locator("[data-add-team]").click();
  await expect(heroButtons(shown(page))).toHaveCount(4);
  await expect(shown(page).locator(".qp-team").nth(3).locator('.ch[data-anim="wave"]')).toHaveCount(1);
  await expect(waving).toHaveCount(1);
  await expect(waving).toHaveCount(0); // one wave, then still again
  expect(await heroKeys(shown(page))).toEqual(["wizard:0", "banana-nerd:1", "banana-grump:2", "banana-goof:3"]);
  await shown(page).getByRole("textbox", { name: "Name of team 2" }).fill("Foxes");
  await expect(shown(page).locator(".qp-team").nth(1).locator('.ch[data-anim="wave"]')).toHaveCount(1);
  await expect(heroButtons(shown(page)).nth(1)).toHaveAttribute("aria-label", "2. Hero of Foxes: Brainy Banana. Change");
});

test("presenter mode: the host panel's list picks heroes too, and the room's window and the panel's preview show the new hero", async ({ page, context }) => {
  await toTeams(page);
  const opened = context.waitForEvent("page");
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-menu="audience"]').click();
  const audience = await opened;
  await expect(shown(audience)).toHaveAttribute("data-view", "teams-view");
  await expect(shown(audience).locator(".qh-pick")).toHaveCount(0); // the room only looks
  expect(await heroKeys(shown(audience))).toEqual(["wizard:0", "banana-nerd:1", "banana-grump:2"]);
  const controls = panel(page).locator(".qp-host-controls");
  const preview = panel(page).locator('[data-card="now"]');
  await expect(heroButtons(controls)).toHaveCount(3);
  await heroButtons(controls).nth(2).focus();
  await page.keyboard.press("Enter");
  await expect(picker(page).getByRole("group", { name: "Team 3" })).toBeVisible();
  await option(page, "Rubber Duck").click();
  await expect(picker(page)).toHaveCount(0);
  await expect(heroButtons(controls).nth(2)).toBeFocused();
  await expect(heroButtons(controls).nth(2)).toHaveAttribute("aria-label", "3. Hero of Team 3: Rubber Duck. Change");
  await expect.poll(() => heroKeys(shown(audience))).toEqual(["wizard:0", "banana-nerd:1", "duck:2"]);
  await expect.poll(() => heroKeys(preview)).toEqual(["wizard:0", "banana-nerd:1", "duck:2"]);
  // The panel's own list and its preview stand still: no animation at all.
  await expect(controls.locator(".qh-figure:not(.qh-still)")).toHaveCount(0);
  await expect(preview.locator(".qh-figure:not(.qh-still)")).toHaveCount(0);
  await audience.close();
});

/** A saved game on the title screen: teams t1… named by `names` with these points in the one round. */
function savedGame(names: readonly string[], points: readonly number[]): object {
  const teams = names.map((name, index) => ({ id: `t${String(index + 1)}`, name }));
  const scores = { r1: Object.fromEntries(points.map((value, index) => [`t${String(index + 1)}`, value])) };
  return { v: 1, index: 0, step: 0, teams, nextTeam: teams.length + 1, scores, bonus: {}, winner: null, auto: false, timer: { status: "idle", totalMs: 0, leftMs: 0, cueMs: 0 } };
}

/** Jumps by the menu to a screen (the live stage arrives there) and waits until its heroes' scene has played. */
async function arrive(page: Page, tile: string, view: string): Promise<void> {
  await page.keyboard.press("KeyM");
  await menu(page).locator(tile).first().click();
  await expect(shown(page)).toHaveAttribute("data-view", view);
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "play");
  const scene = view === "board" ? shown(page).locator(".qh-stage") : shown(page);
  await expect(scene).toHaveAttribute("data-scene", "done", { timeout: 15_000 });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`no serious accessibility problem on the heroes' screens: teams, picker, board, tiebreak and award ceremony (${colorScheme})`, async ({ page }) => {
    test.slow(); // three scenes played to their end and five axe runs
    await page.emulateMedia({ colorScheme });
    // Owls and Foxes level on top after the round: the board, then the tiebreak, then Owls win.
    await play(page, savedGame(["Owls", "Foxes", "Bears"], [3, 3, 1]));
    await page.keyboard.press("Space");
    await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
    await expect(heroButtons(shown(page))).toHaveCount(3);
    await axe(page, "teams");
    await heroButtons(shown(page)).first().focus();
    await page.keyboard.press("Enter");
    await expect(option(page, "Quizzard the Wizard")).toBeFocused();
    await axe(page, "hero picker");
    await page.keyboard.press("Escape");
    await expect(picker(page)).toHaveCount(0);
    await arrive(page, '[data-jump-screen="board"]', "board");
    await expect(shown(page).locator(".qh-actor")).toHaveCount(3);
    await axe(page, "board");
    await arrive(page, '[data-jump-screen="tie"]', "tie");
    await expect(shown(page).locator(".qh-tie-hero .qh-figure")).toHaveCount(2);
    await axe(page, "tiebreak");
    await shown(page).locator('[data-pick-winner="t1"]').click();
    await arrive(page, '[data-jump="end"]', "final");
    await expect(shown(page).locator(".qp-podium .qh-figure")).toHaveCount(3);
    await axe(page, "award ceremony");
  });
}
