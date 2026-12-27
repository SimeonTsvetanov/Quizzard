import { expect, test, type Locator, type Page } from "@playwright/test";
import { putInLibrary } from "./support/quiz-db.ts";
import { axe, fixedCast, switchHeroesOn } from "./support/quiz-ux.ts";
import { MASCOTS, isHeroId } from "../../miniapps/quiz/packages/player/src/mascots.ts";
import { tool } from "./support/quiz-desk.ts";

// Heroes on stage (docs/quiz-creator/HEROES-PLAN.md): the main side's seams and the menu switch (H-06).
// Every view on a live stage or a preview is marked `data-hero-mode` while the heroes are on and loaded:
// `play` = the stage arrived from another screen (its scene plays once), `end` = a first draw or a redraw
// (no scene), `still` = a preview. The teams screen and the hero picker (H-07): each hero stands in place of
// its team's number badge, the host's is a button that opens the picker. The whole feature (H-11): no serious
// accessibility problem on the heroes' screens, in both themes. A new game has the heroes off (H-15): each test
// switches them on with the host's switch "Heroes" over the teams (support/quiz-ux.ts switchHeroesOn).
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
 * Puts the quiz into the creator's library and starts playing it: the title on the stage. A new game's cast is
 * fixed (support/quiz-ux.ts) unless `random` keeps the real draw.
 * @param page - the page
 * @param game - a saved game of the quiz to go on with; left out = a new game
 * @param options - `quiz`: another quiz file; `random`: the real random cast
 */
async function play(page: Page, game?: object, { quiz = QUIZ, random = false }: { quiz?: typeof QUIZ; random?: boolean } = {}): Promise<void> {
  if (!random) await fixedCast(page.context());
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [quiz]);
  if (game) await page.evaluate(({ key, value }) => { localStorage.setItem(key, value); }, { key: `quizzard-quiz:v1:game.${quiz.quiz.id}`, value: JSON.stringify(game) });
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await tool(page).locator("[data-play-quiz]").click();
  await expect(stage(page).locator('[data-view="title"]')).toBeVisible();
}

test("presenter mode: the audience window opened mid-game shows the end state, the host's scene ends, and closing the window does not replay it", async ({ page, context }) => {
  await play(page);
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  await switchHeroesOn(page);
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "rules");
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "play");
  const opened = context.waitForEvent("page");
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-menu="audience"]').click();
  const audience = await opened;
  await expect(shown(audience)).toHaveAttribute("data-view", "rules");
  await expect(shown(audience)).toHaveAttribute("data-hero-mode", "end"); // opened mid-game: a first draw
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end"); // the host's hidden stage stopped its scene
  await expect(panel(page).locator('[data-card="now"] .qp-view')).toHaveAttribute("data-hero-mode", "still");
  // A move while presenting plays in the room's window.
  await panel(page).locator('[data-control="next"]').click();
  await expect(shown(audience)).not.toHaveAttribute("data-view", "rules");
  await expect(shown(audience)).toHaveAttribute("data-hero-mode", "play");
  const now = await shown(audience).getAttribute("data-view");
  await audience.close();
  await expect(panel(page)).toHaveCount(0);
  await expect(shown(page)).toHaveAttribute("data-view", now ?? "");
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end"); // back on the host's stage: no replay
});

test("Heroes on stage in the menu: the Teams screen's setting; off leaves no hero anywhere and is kept over a reload; on brings them back", async ({ page }) => {
  await play(page);
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  // On from the start: their chunk may arrive on the title (the teams screen then plays) or here (drawn again: the end).
  await switchHeroesOn(page);
  await expect(shown(page)).toHaveAttribute("data-hero-mode", /^(play|end)$/);
  await page.keyboard.press("KeyM");
  const box = menu(page).getByRole("checkbox", { name: "Heroes on stage" });
  await expect(box).toBeChecked(); // the one setting: on since the Teams screen's switch
  await expect(menu(page)).toContainText("Each team has a hero that acts out the standings and the award ceremony.");
  await box.uncheck();
  await page.keyboard.press("Escape");
  await expect(anyHero(page)).toHaveCount(0);
  await expect(shown(page).locator("input[data-heroes-switch]")).not.toBeChecked();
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
/** The value of each field of a teams list: the teams' names as the host sees them. */
const fieldValues = (scope: Locator) => scope.locator("[data-team-name]").evaluateAll((fields) => fields.map((field) => (field as HTMLInputElement).value));
/** The `<hero>:<colour>` each slot of a teams list shows. */
const heroKeys = (scope: Locator) => scope.locator(".qh-slot").evaluateAll((slots) => slots.map((slot) => slot.getAttribute("data-qh-key")));

/** Plays on to the teams screen and switches the heroes on there: its heroes drawn. */
async function toTeams(page: Page): Promise<void> {
  await play(page);
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  await switchHeroesOn(page);
  await expect(heroButtons(shown(page))).toHaveCount(3);
}

test("Teams screen: a hero stands in place of each number; the host picks one with the mouse, and with the keyboard (arrows, Enter, Space, Escape), and the focus comes back to the hero button", async ({ page }) => {
  await toTeams(page);
  const buttons = heroButtons(shown(page));
  await expect(buttons).toHaveText(["1", "2", "3"]); // the number on the hero's corner
  expect(await Promise.all([0, 1, 2].map((index) => buttons.nth(index).getAttribute("aria-label")))).toEqual(["1. Quizmage. Change hero", "2. B1. Change hero", "3. Resident. Change hero"]); // a team bearing its hero's name: said once
  await expect(shown(page).locator(".qp-team-number")).toHaveCount(0);
  await expect(shown(page).locator(".qp-hint")).toContainText("Select a hero to change it.");
  // The mouse: the picker opens on the team's hero, a click on another closes it and the same button shows it.
  await buttons.first().evaluate((button) => { button.setAttribute("data-was", ""); });
  await buttons.first().click();
  await expect(picker(page)).toBeVisible();
  await expect(picker(page).getByRole("heading")).toHaveText("Choose a hero");
  await expect(picker(page).getByRole("group", { name: "Quizmage" }).getByRole("button")).toHaveCount(13);
  await expect(option(page, "Quizmage")).toHaveAttribute("aria-pressed", "true");
  await expect(option(page, "Quizmage")).toBeFocused();
  await axe(page, "hero picker");
  // A hero another team has is taken (Moni 2026-12-18): greyed out, its team named by number, and a press does nothing.
  const taken = picker(page).locator('[data-hero="alien"]');
  await expect(taken).toHaveAttribute("aria-disabled", "true");
  await expect(taken).toContainText("taken by Team 3");
  await taken.click({ force: true });
  await expect(picker(page)).toBeVisible();
  // A free one is chosen; the default name follows the hero.
  await option(page, "Horny").click();
  await expect(picker(page)).toHaveCount(0);
  await expect(buttons.first()).toBeFocused(); // a pointer click let the focus go: the dialog gives it back to its opener
  await expect(buttons.first()).toHaveAttribute("aria-label", "1. Horny. Change hero");
  // The team's other button follows its new name (WCAG 4.1.2).
  await expect(shown(page).getByRole("button", { name: "Remove Horny", exact: true })).toHaveCount(1);
  // Escape after a pointer open gives the focus back as well.
  await page.locator(".qp-heading").click();
  await buttons.nth(2).click();
  await expect(picker(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(picker(page)).toHaveCount(0);
  await expect(buttons.nth(2)).toBeFocused();
  await expect(buttons.first()).toHaveAttribute("data-was", ""); // swapped inside the same button
  expect(await heroKeys(shown(page))).toEqual(["unicorn:0", "banana-nerd:1", "alien:2"]);
  // The keyboard: Escape changes nothing and gives the focus back.
  await buttons.nth(1).focus();
  await page.keyboard.press("Enter");
  await expect(option(page, "B1")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(option(page, "B2")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(option(page, "Quizmage")).toBeFocused();
  await page.keyboard.press("ArrowLeft"); // round the end
  await expect(option(page, "Bóbr Curvy")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(picker(page)).toHaveCount(0);
  await expect(buttons.nth(1)).toBeFocused();
  await expect(buttons.nth(1)).toHaveAttribute("aria-label", "2. B1. Change hero");
  // Enter chooses, and the focus is back on the hero button, which now shows the new hero.
  await page.keyboard.press("Enter");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await expect(picker(page)).toHaveCount(0);
  await expect(buttons.nth(1)).toBeFocused();
  await expect(buttons.nth(1)).toHaveAttribute("aria-label", "2. Bóbr Curvy. Change hero");
  // Space chooses too.
  await page.keyboard.press("Space");
  await page.keyboard.press("Home");
  await page.keyboard.press("Space");
  await expect(picker(page)).toHaveCount(0);
  await expect(buttons.nth(1)).toBeFocused();
  expect(await heroKeys(shown(page))).toEqual(["unicorn:0", "wizard:1", "alien:2"]);
  await expect.poll(() => fieldValues(shown(page))).toEqual(["Horny", "Quizmage", "Resident"]);
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view"); // Space in the picker never moved the game on
  // The choice is the game's: kept over a reload.
  await page.reload();
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  await expect.poll(() => heroKeys(shown(page))).toEqual(["unicorn:0", "wizard:1", "alien:2"]);
  await expect.poll(() => fieldValues(shown(page))).toEqual(["Horny", "Quizmage", "Resident"]);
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
  expect(await heroKeys(shown(page))).toEqual(["wizard:0", "banana-nerd:1", "alien:2", "duck:3"]);
  await expect(shown(page).locator("[data-team-name]").nth(3)).toHaveValue("Farty"); // named after its hero
  await shown(page).getByRole("textbox", { name: "Name of team 2" }).fill("Foxes");
  await expect(shown(page).locator(".qp-team").nth(1).locator('.ch[data-anim="wave"]')).toHaveCount(1);
  await expect(heroButtons(shown(page)).nth(1)).toHaveAttribute("aria-label", "2. Hero of Foxes: B1. Change");
});

test("Teams screen with the heroes off: a team added is \"Team 4\", not a hero's name", async ({ page }) => {
  await toTeams(page);
  await page.keyboard.press("KeyM");
  await menu(page).locator("input[data-heroes]").click();
  await page.keyboard.press("Escape");
  await expect(heroButtons(shown(page))).toHaveCount(0);
  await expect.poll(() => fieldValues(shown(page))).toEqual(["Team 1", "Team 2", "Team 3"]); // before the start: the names follow (H-15)
  await shown(page).locator("[data-add-team]").click();
  await expect(shown(page).locator("[data-team-name]")).toHaveCount(4);
  await expect(shown(page).locator("[data-team-name]").nth(3)).toHaveValue("Team 4");
});

test("presenter mode with the real random cast: the room's window shows the host's cast and names, drawn once", async ({ page, context }) => {
  await play(page, undefined, { random: true });
  await page.keyboard.press("Space");
  await switchHeroesOn(page);
  await expect(heroButtons(shown(page))).toHaveCount(3);
  const opened = context.waitForEvent("page");
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-menu="audience"]').click();
  const audience = await opened;
  await expect(shown(audience)).toHaveAttribute("data-view", "teams-view");
  const host = panel(page).locator(".qp-host-controls");
  await expect(heroButtons(host)).toHaveCount(3);
  await expect.poll(() => heroKeys(shown(audience))).toEqual(await heroKeys(host));
  await expect(shown(audience).locator("[data-team-name]")).toHaveText(await fieldValues(host));
  await audience.close();
});

/** The quiz with four teams, as a quiz made in the creator asks for (core DEFAULT_TEAMS). */
const FOUR = { ...QUIZ, quiz: { ...QUIZ.quiz, id: "heroes-four", settings: { teams: 4 } } };

test("a new game: four teams named after random heroes of four families; a new hero renames a team until its name is typed", async ({ page }) => {
  await play(page, undefined, { quiz: FOUR, random: true });
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  await switchHeroesOn(page);
  await expect(heroButtons(shown(page))).toHaveCount(4);
  const heroes = (await heroKeys(shown(page))).map((key) => key?.split(":")[0]);
  const cast = heroes.map((hero) => MASCOTS.find((mascot) => mascot.id === hero));
  expect(heroes.every(isHeroId)).toBe(true);
  expect(new Set(cast.map((mascot) => mascot?.family)).size).toBe(4);
  const names = shown(page).locator("[data-team-name]");
  expect(await fieldValues(shown(page))).toEqual(cast.map((mascot) => mascot?.name ?? ""));
  // A hero no team has (one family is left out of four teams): team 1's name, never typed, follows it.
  const other = MASCOTS.find((mascot) => !heroes.includes(mascot.id));
  expect(other).toBeDefined();
  await heroButtons(shown(page)).first().click();
  await option(page, other?.name ?? "").click();
  await expect(names.first()).toHaveValue(other?.name ?? "");
  // A typed name stays when its hero changes (to another free hero: the one team 1 took is taken now, Moni 2026-12-18).
  const second = MASCOTS.find((mascot) => !heroes.includes(mascot.id) && mascot.id !== other?.id);
  await names.nth(1).fill("Owls");
  await page.keyboard.press("Enter");
  await heroButtons(shown(page)).nth(1).click();
  await expect(picker(page).locator(`[data-hero="${other?.id ?? ""}"]`)).toHaveAttribute("aria-disabled", "true");
  await option(page, second?.name ?? "").click();
  await expect(heroButtons(shown(page)).nth(1)).toHaveAttribute("aria-label", `2. Hero of Owls: ${second?.name ?? ""}. Change`);
  await expect(names.nth(1)).toHaveValue("Owls");
  // The cast and the names are the game's: kept over a reload.
  const kept = await fieldValues(shown(page));
  await page.reload();
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  await expect.poll(() => fieldValues(shown(page))).toEqual(kept);
});

test("presenter mode: the host panel's list picks heroes too, and the room's window and the panel's preview show the new hero", async ({ page, context }) => {
  await toTeams(page);
  const opened = context.waitForEvent("page");
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-menu="audience"]').click();
  const audience = await opened;
  await expect(shown(audience)).toHaveAttribute("data-view", "teams-view");
  await expect(shown(audience).locator(".qh-pick")).toHaveCount(0); // the room only looks
  expect(await heroKeys(shown(audience))).toEqual(["wizard:0", "banana-nerd:1", "alien:2"]);
  const controls = panel(page).locator(".qp-host-controls");
  const preview = panel(page).locator('[data-card="now"]');
  await expect(heroButtons(controls)).toHaveCount(3);
  await heroButtons(controls).nth(2).focus();
  await page.keyboard.press("Enter");
  await expect(picker(page).getByRole("group", { name: "Resident" })).toBeVisible();
  await option(page, "Farty").click();
  await expect(picker(page)).toHaveCount(0);
  await expect(heroButtons(controls).nth(2)).toBeFocused();
  await expect(heroButtons(controls).nth(2)).toHaveAttribute("aria-label", "3. Farty. Change hero");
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
    await switchHeroesOn(page);
    await expect(heroButtons(shown(page))).toHaveCount(3);
    await axe(page, "teams");
    await heroButtons(shown(page)).first().focus();
    await page.keyboard.press("Enter");
    await expect(option(page, "Quizmage")).toBeFocused();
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
