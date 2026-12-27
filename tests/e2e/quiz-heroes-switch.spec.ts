import { pathToFileURL } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { castName, fixedCast, openQuiz, openQuizAgain, panel, play, pubNight, root, stage, switchHeroesOn } from "./support/quiz-ux.ts";
import { pressExport, tool } from "./support/quiz-desk.ts";

// The heroes are optional (H-15, DECISIONS 2026-12-01; on from the start since 2026-12-16): where this device keeps them
// off a new game has "Team 1" … "Team 4", no hero, no picker, no head — and the host's switch "Heroes" over the teams (the menu's "Heroes on stage", one setting)
// switches them on: every team gets its hero, a name never typed becomes the hero's and a typed one stays; off
// again before the game starts, those names are "Team N" again and the cast is kept. The choice is the game's (a
// reload keeps it) and this device's for the next new game. The exported file starts with them on too.

const shown = (page: Page): Locator => stage(page).locator(".qp-view");
const menu = (page: Page): Locator => page.locator('[data-dialog="menu"]');
const heroSwitch = (scope: Locator): Locator => scope.locator("input[data-heroes-switch]");
/** Anything of the heroes: a hero element, or a view marked for its heroes. */
const anyHero = (page: Page): Locator => page.locator("[data-qh], [data-hero-mode], .qp-head, .qh-pick");
/** The names in a teams list, as the host's fields hold them. */
const fieldValues = (scope: Locator): Promise<string[]> => scope.locator("[data-team-name]").evaluateAll((fields) => fields.map((field) => (field as HTMLInputElement).value));
const TEAMS = ["Team 1", "Team 2", "Team 3", "Team 4"];
const CAST = [1, 2, 3, 4].map(castName);

/** Makes the device one whose host last switched the heroes off; a later choice of the test stays. */
async function heroesOffHere(page: Page): Promise<void> {
  await page.context().addInitScript(() => {
    const key = "quizzard-quiz:v1:play.heroes";
    if (localStorage.getItem(key) === null) localStorage.setItem(key, "false");
  });
}

/** Plays Pub night (4 teams) to its Teams screen on a device that keeps the heroes off, the cast fixed (support/quiz-ux.ts). */
async function toTeams(page: Page): Promise<void> {
  await heroesOffHere(page);
  await fixedCast(page.context());
  await play(page);
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
}

test("a new device: a new game has the heroes on from its title, each team its hero's name; nothing is kept until the host switches", async ({ page }) => {
  await fixedCast(page.context());
  await play(page);
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end");
  await page.keyboard.press("Space");
  await expect(heroSwitch(shown(page))).toBeChecked();
  await expect(shown(page).locator(".qh-pick")).toHaveCount(4);
  await expect.poll(() => fieldValues(shown(page))).toEqual(CAST);
  const kept = (): Promise<string | null> => page.evaluate(() => localStorage.getItem("quizzard-quiz:v1:play.heroes"));
  expect(await kept()).toBeNull();
  await heroSwitch(shown(page)).uncheck();
  await expect.poll(() => fieldValues(shown(page))).toEqual(TEAMS);
  expect(await kept()).toBe("false");
});

test("a device that keeps the heroes off: Team 1–4, no hero, no picker, no head — the switch off, with its hint", async ({ page }) => {
  await toTeams(page);
  await expect.poll(() => fieldValues(shown(page))).toEqual(TEAMS);
  await expect(heroSwitch(shown(page))).not.toBeChecked();
  await expect(shown(page).getByRole("checkbox", { name: "Heroes" })).toBeVisible();
  await expect(shown(page).locator(".qp-teams-heroes")).toContainText("Each team gets a hero on stage.");
  await expect(shown(page).locator(".qp-team-number")).toHaveCount(4);
  await expect(anyHero(page)).toHaveCount(0);
  // Points entry of the first round: names only.
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-jump-screen="score"]').first().click();
  await expect(shown(page)).toHaveAttribute("data-view", "score");
  await expect(anyHero(page)).toHaveCount(0);
  await page.keyboard.press("KeyM");
  await expect(menu(page).getByRole("checkbox", { name: "Heroes on stage" })).not.toBeChecked();
});

test("switched on: every team gets its hero and its hero's name; switched off: Team 1–4 again; on again: the same cast", async ({ page }) => {
  await toTeams(page);
  await switchHeroesOn(page);
  await expect(shown(page).locator(".qh-pick")).toHaveCount(4);
  await expect.poll(() => fieldValues(shown(page))).toEqual(CAST);
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end");
  const cast = await shown(page).locator(".qh-slot").evaluateAll((slots) => slots.map((slot) => slot.getAttribute("data-qh-key")));
  await heroSwitch(shown(page)).uncheck();
  await expect(shown(page).locator(".qh-pick")).toHaveCount(0);
  await expect.poll(() => fieldValues(shown(page))).toEqual(TEAMS);
  await expect(anyHero(page)).toHaveCount(0);
  await heroSwitch(shown(page)).check();
  await expect.poll(() => fieldValues(shown(page))).toEqual(CAST);
  await expect.poll(() => shown(page).locator(".qh-slot").evaluateAll((slots) => slots.map((slot) => slot.getAttribute("data-qh-key")))).toEqual(cast);
});

test("typed names stay: switching on and off renames only the names the host never typed", async ({ page }) => {
  await toTeams(page);
  await shown(page).getByRole("textbox", { name: "Name of team 2" }).fill("Owls");
  await page.keyboard.press("Enter");
  await switchHeroesOn(page);
  await expect.poll(() => fieldValues(shown(page))).toEqual([CAST[0], "Owls", CAST[2], CAST[3]]);
  await heroSwitch(shown(page)).uncheck();
  await expect.poll(() => fieldValues(shown(page))).toEqual(["Team 1", "Owls", "Team 3", "Team 4"]);
});

test("the choice is kept over a reload, and this device's next new game starts with it — on, then off again", async ({ page }) => {
  await toTeams(page);
  await switchHeroesOn(page);
  await page.reload();
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  await expect(heroSwitch(shown(page))).toBeChecked();
  await expect.poll(() => fieldValues(shown(page))).toEqual(CAST);
  // Another quiz on this device: a new game, the heroes on from the start.
  const other = pubNight({ id: "ux-other", name: "Other night" });
  await openQuizAgain(page, other);
  await tool(page).locator("[data-play-quiz]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "title");
  await expect(shown(page)).toHaveAttribute("data-hero-mode", "end");
  await page.keyboard.press("Space");
  await expect(heroSwitch(shown(page))).toBeChecked();
  await expect.poll(() => fieldValues(shown(page))).toEqual(CAST);
  // Switched off in the menu (the same setting): the next new game starts with them off.
  await page.keyboard.press("KeyM");
  await menu(page).getByRole("checkbox", { name: "Heroes on stage" }).uncheck();
  await page.keyboard.press("Escape");
  await expect.poll(() => fieldValues(shown(page))).toEqual(TEAMS);
  await openQuizAgain(page, pubNight({ id: "ux-third", name: "Third night" }));
  await tool(page).locator("[data-play-quiz]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "title");
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  await expect(heroSwitch(shown(page))).not.toBeChecked();
  await expect.poll(() => fieldValues(shown(page))).toEqual(TEAMS);
  await expect(anyHero(page)).toHaveCount(0);
});

test("presenter mode: the host panel's switch turns the heroes on in the room's window too", async ({ page, context }) => {
  await toTeams(page);
  const opened = context.waitForEvent("page");
  await page.keyboard.press("KeyM");
  await menu(page).locator('[data-menu="audience"]').click();
  const audience = await opened;
  await expect(shown(audience)).toHaveAttribute("data-view", "teams-view");
  await expect(heroSwitch(shown(audience))).toHaveCount(0); // the room only looks
  await expect(shown(audience).locator("[data-team-name]")).toHaveText(TEAMS);
  const controls = panel(page).locator(".qp-host-controls");
  await switchHeroesOn(page, controls);
  await expect(shown(audience).locator("[data-team-name]")).toHaveText(CAST);
  await expect(shown(audience)).toHaveAttribute("data-hero-mode", "end");
  await expect(shown(audience).locator(".qh-slot")).toHaveCount(4);
  await audience.close();
});

test("in Bulgarian: „Отбор 1“ … with the heroes off, „Герои“ switches them on and off", async ({ page }) => {
  await heroesOffHere(page);
  await fixedCast(page.context());
  await play(page, pubNight({ language: "bg" }));
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  const bg = ["Отбор 1", "Отбор 2", "Отбор 3", "Отбор 4"];
  await expect.poll(() => fieldValues(shown(page))).toEqual(bg);
  await expect(shown(page).getByRole("checkbox", { name: "Герои" })).not.toBeChecked();
  await expect(shown(page).locator(".qp-teams-heroes")).toContainText("Всеки отбор получава герой на сцената.");
  await switchHeroesOn(page);
  await expect.poll(() => fieldValues(shown(page))).toEqual(CAST);
  await heroSwitch(shown(page)).uncheck();
  await expect.poll(() => fieldValues(shown(page))).toEqual(bg);
});

test("the exported file starts with the heroes on, and its own Teams screen switches them off", async ({ page, browser }, testInfo) => {
  await openQuiz(page);
  const download = page.waitForEvent("download");
  await pressExport(page);
  const path = testInfo.outputPath("Pub night.html");
  await (await download).saveAs(path);
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await fixedCast(context);
  const host = await context.newPage();
  await host.goto(pathToFileURL(path).href);
  await expect(shown(host)).toHaveAttribute("data-view", "title");
  await host.keyboard.press("Space");
  await expect(shown(host)).toHaveAttribute("data-view", "teams-view");
  await expect.poll(() => fieldValues(shown(host))).toEqual(CAST);
  await heroSwitch(shown(host)).uncheck();
  await expect.poll(() => fieldValues(shown(host))).toEqual(TEAMS);
  await expect(anyHero(host)).toHaveCount(0);
  // The file's own choice for its next new game, kept in this browser.
  expect(await host.evaluate(() => localStorage.getItem("quizzard-play-heroes"))).toBe("false");
  await context.close();
});
