import { pathToFileURL } from "node:url";
import { expect, test, type Browser, type BrowserContext, type Locator, type Page, type TestInfo } from "@playwright/test";
import { watchCsp } from "./support/csp.ts";
import { putInLibrary } from "./support/quiz-db.ts";
import { switchHeroesOn } from "./support/quiz-ux.ts";
import { HERO_IDS } from "../../miniapps/quiz/packages/player/src/mascots.ts";
import { pressExport, tool } from "./support/quiz-desk.ts";

// Heroes on stage (docs/quiz-creator/HEROES-PLAN.md H-04, §1.3, §1.5): the heroes' code reaches a page apart
// from the player's — in the exported file as a second inline bundle allowed by its own hashes, in the app as a
// lazy chunk — and a hero figure is a copy of read art whose inline styles are set through the CSSOM, never as a
// copied `style` attribute, so the exported file's hashed `style-src` blocks nothing. Run in chromium, firefox
// and webkit (H-04). The whole exported game (H-11): played from disk with the network off, the board's scene
// plays in the file and in the room's window the file opens, and nothing is requested or blocked.

/** The built template (the player's `pnpm build`), opened from disk as an exported file is. */
const TEMPLATE = pathToFileURL(new URL("../../miniapps/quiz/packages/player/dist/template.html", import.meta.url).pathname).href;
/** A quiz small enough to start playing at once. */
const QUIZ = {
  format: "quizzard-quiz",
  version: 1,
  media: [],
  quiz: {
    id: "heroes-quiz", name: "Heroes night", createdAt: "2026-11-30T10:00:00.000Z", updatedAt: "2026-11-30T10:00:00.000Z", language: "en", settings: { teams: 3 },
    rounds: [
      {
        id: "r1", kind: "standard", name: "History", defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" },
        questions: [{ id: "q1", kind: "text", prompt: "Which river flows through Paris?", answer: { type: "open", text: "The Seine" } }],
      },
      {
        id: "r2", kind: "standard", name: "Music", defaults: { seconds: 30, points: { value: 1 }, questionKind: "text", answerType: "open" },
        questions: [{ id: "q2", kind: "text", prompt: "Who sang Bohemian Rhapsody?", answer: { type: "open", text: "Queen" } }],
      },
    ],
  },
};

test("the exported page draws every hero in every team colour, idle and waving, without a CSP violation", async ({ page }) => {
  const violations = await watchCsp(page);
  await page.goto(TEMPLATE);
  await expect(page.locator(".qp-notice")).toBeVisible(); // the bare template has no quiz in it
  const drawn = await page.evaluate(async (ids) => {
    interface Figure { readonly element: HTMLElement; wave(): Promise<void> }
    interface Api { figure(options: { hero: string; colour: number; mode: "still" | "idle" }): Figure }
    const api = (window as unknown as { QuizzardHeroes: { heroes: Api } }).QuizzardHeroes.heroes;
    const row = document.createElement("div");
    document.body.append(row);
    const figures = Array.from({ length: 13 }, (_, colour) => api.figure({ hero: ids[colour % ids.length] ?? "wizard", colour, mode: colour < ids.length ? "idle" : "still" }));
    row.append(...figures.map((figure) => figure.element));
    const running = document.getAnimations().length;
    await Promise.all(figures.slice(0, 3).map((figure) => figure.wave()));
    const art = [...row.querySelectorAll<SVGSVGElement>("svg.ch")];
    return {
      roots: row.querySelectorAll('[data-qh="quizzard-heroes"]').length,
      running,
      display: getComputedStyle(figures[0]?.element ?? row).display,
      ink: getComputedStyle(art[0] ?? row).stroke,
      hats: art.map((svg) => getComputedStyle(svg).getPropertyValue("--c-hat").trim().toUpperCase()),
      // Parts the drawings style inline (spark offsets, pivots): set through the CSSOM on every copy.
      styled: row.querySelectorAll(".ch-fx-spark[style*='--sx']").length,
      origin: getComputedStyle(row.querySelector(".ch-all") ?? row).transformOrigin,
    };
  }, HERO_IDS);
  expect(drawn.roots).toBe(13);
  expect(drawn.running).toBeGreaterThan(0); // idle figures breathe: the heroes' stylesheet is applied
  expect(drawn.display).toBe("inline-block");
  expect(drawn.ink).toBe("rgb(5, 13, 18)");
  expect(drawn.hats).toEqual(["#4E8FE0", "#E5484D", "#D9A520", "#F7D046", "#8EE06B", "#5CC8FF", "#FF8FC8", "#7C5CFF", "#FF8A3D", "#1FB5A8", "#B07A4F", "#C8CED9", "#DB2BC6"]);
  expect(drawn.styled).toBeGreaterThan(0);
  expect(drawn.origin).toBe("88px 228px"); // the wizard's pivot, from its drawing's style
  expect(violations).toEqual([]);
});

test("in the app, a game whose heroes are switched on loads their own chunk without a CSP violation", async ({ page }) => {
  const violations = await watchCsp(page);
  const chunk = page.waitForResponse((response) => /\/assets\/miniapp-quiz-heroes-[\w-]+\.js$/.test(response.url()));
  await page.goto("./#/quiz");
  const root = page.locator('[data-miniapp="quiz"]');
  await expect(root.getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [QUIZ]);
  await page.reload();
  await root.locator(".quiz-card button").first().click();
  await tool(page).locator("[data-play-quiz]").click();
  await expect(page.locator('.qp-stage[data-stage="live"] [data-view="title"]')).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.locator('.qp-stage[data-stage="live"] [data-view="teams-view"]')).toBeVisible();
  await switchHeroesOn(page); // a game has them off until the host switches them on over the teams (H-15)
  expect((await chunk).ok()).toBe(true);
  expect(violations).toEqual([]);
});

const root = (page: Page) => page.locator('[data-miniapp="quiz"]');
const shown = (page: Page) => page.locator('.qp-stage[data-stage="live"] .qp-view');
const heroStage = (scope: Locator) => scope.locator(".qh-stage");
const panel = (page: Page) => page.locator("[data-panel]");
const menu = (page: Page) => page.locator('[data-dialog="menu"]');

/** Exports the quiz from the app and saves the downloaded page; returns its path. */
async function exportFile(page: Page, testInfo: TestInfo): Promise<string> {
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [QUIZ]);
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  const download = page.waitForEvent("download");
  await pressExport(page);
  const path = testInfo.outputPath("Heroes night.html");
  await (await download).saveAs(path);
  return path;
}

/** What the file's pages did that an offline, self-contained file must never do. */
interface Watch {
  readonly requests: string[];
  readonly errors: string[];
  readonly violations: string[];
}

/** A context with the network off that records every request past the file, every error and every CSP violation of its pages. */
async function offlineContext(browser: Browser): Promise<{ context: BrowserContext; watch: Watch }> {
  const context = await browser.newContext({ offline: true, viewport: { width: 1280, height: 720 } });
  const watch: Watch = { requests: [], errors: [], violations: await watchCsp(context) };
  await context.route(/^(?!file:|data:|blob:)/, (route) => {
    watch.requests.push(route.request().url());
    return route.abort();
  });
  context.on("request", (request) => { if (!/^(file|data|blob):/.test(request.url())) watch.requests.push(request.url()); });
  context.on("weberror", (error) => watch.errors.push(error.error().message));
  context.on("console", (message) => { if (message.type() === "error") watch.errors.push(message.text()); });
  return { context, watch };
}

/**
 * Sets a team's points in a round in the scores dialog (S).
 * @param page - the host's page
 * @param cell - `<team>:<round>`, e.g. `t2:r1`
 * @param value - the points
 */
async function setPoints(page: Page, cell: string, value: number): Promise<void> {
  await page.keyboard.press("KeyS");
  await page.locator(`[data-cell="${cell}"]`).fill(String(value));
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-dialog="scores"]')).toHaveCount(0);
}

/** Jumps by the menu to the nth screen of a kind: the live stage arrives there. */
async function jump(page: Page, screen: string, nth: number): Promise<void> {
  await page.keyboard.press("KeyM");
  await menu(page).locator(`[data-jump-screen="${screen}"]`).nth(nth).click();
  await expect(shown(page)).toHaveAttribute("data-view", screen);
}

/** The team on each place of a hero stage, best first. */
const places = (scope: Locator): Promise<string[]> => heroStage(scope).locator(".qh-actor").evaluateAll((actors) => actors
  .filter((actor) => (actor as HTMLElement).style.visibility !== "hidden")
  .sort((a, b) => Number((a as HTMLElement).dataset["place"]) - Number((b as HTMLElement).dataset["place"]))
  .map((actor) => (actor as HTMLElement).dataset["team"] ?? ""));

/** Waits until the board's scene has played every planned operation, nothing skipped. */
async function playedOut(board: Locator): Promise<void> {
  await expect(heroStage(board)).toHaveAttribute("data-scene", "done", { timeout: 15_000 });
  await expect(heroStage(board)).not.toHaveAttribute("data-skipped", "");
  const planned = await heroStage(board).getAttribute("data-ops-planned");
  expect(Number(planned)).toBeGreaterThan(0);
  await expect(heroStage(board)).toHaveAttribute("data-ops", planned ?? "");
}

test("the exported file, offline: the board's scene plays in the file and in the room's window it opens, with no request and no CSP violation", async ({ page, browser }, testInfo) => {
  const path = await exportFile(page, testInfo);
  const { context, watch } = await offlineContext(browser);
  const host = await context.newPage();
  await host.goto(pathToFileURL(path).href);
  await expect(shown(host)).toHaveAttribute("data-view", "title");
  await host.keyboard.press("Space");
  await expect(shown(host)).toHaveAttribute("data-view", "teams-view");
  await switchHeroesOn(host); // the file's game has them on from the start
  // The heroes are inside the file: they were there on the title already, so the teams screen was arrived at with them.
  await expect(shown(host)).toHaveAttribute("data-hero-mode", "play");
  // Round 1: Team 2 scores; the board after it is the heroes' entrance, played once to its end.
  await setPoints(host, "t2:r1", 1);
  await jump(host, "board", 0);
  await expect(shown(host)).toHaveAttribute("data-hero-mode", "play");
  await expect(heroStage(shown(host))).toHaveAttribute("data-scene", "run");
  await playedOut(shown(host));
  expect(await places(shown(host))).toEqual(["t2", "t1", "t3"]);
  // Round 2: Team 3 takes the lead; the room's window, opened from the file, plays the change.
  await setPoints(host, "t3:r2", 2);
  await jump(host, "score", 1);
  const opened = context.waitForEvent("page");
  await host.locator('.qp-bar [data-control="audience"]').click();
  const audience = await opened;
  await expect(audience).toHaveURL(/#audience$/);
  await expect(shown(audience)).toHaveAttribute("data-view", "score");
  await expect(shown(audience)).toHaveAttribute("data-hero-mode", "end");
  await panel(host).locator('[data-control="next"]').click();
  const room = shown(audience);
  await expect(room).toHaveAttribute("data-view", "board");
  await expect(room).toHaveAttribute("data-hero-mode", "play");
  await playedOut(room);
  expect(await places(room)).toEqual(["t3", "t2", "t1"]);
  await expect(heroStage(room).locator(".qh-gain")).toHaveText(["+2"]);
  // The host's preview stands still in the same end state.
  const preview = panel(host).locator('[data-card="now"]');
  await expect(heroStage(preview)).toHaveClass(/qh-still/);
  expect(await places(preview)).toEqual(["t3", "t2", "t1"]);
  await audience.close();
  await expect(panel(host)).toHaveCount(0);

  expect(watch.requests).toEqual([]);
  expect(watch.errors).toEqual([]);
  expect(watch.violations).toEqual([]);
  await context.close();
});
