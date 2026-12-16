import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { precachedOnlineFiles } from "../../scripts/precache-online.ts";
import { precacheUrls } from "../../scripts/precache.ts";
import { putInLibrary } from "./support/quiz-db.ts";
import { root, stage, view } from "./support/quiz-ux.ts";

// "Play online" with its switch off — `?online=off` on a device; on for everyone since 0.68.0 (docs/online/PLAN.md fences
// 2 and 3, ON-05a, DECISIONS 2026-12-16): a whole team game and a whole game alone look and behave as before. No "Play online" button, no request and no socket to the
// room server (the e2e build's is http://localhost:8787), no script of the online host fetched by the page, and the
// exported one-file quiz carries nothing of it. The page's own requests are watched; and the service worker precaches no
// online code either — the online host's chunk (assets/miniapp-quiz-online-host-*.js) is fetched only by "Play online".

const ROOMS = "localhost:8787";
/** The mark of every online frame (online-core): only the online host's chunk has it. */
const ONLINE_CODE = "quizzard-online";

const round = (id: string, questions: readonly object[]): object => ({
  id, kind: "standard", name: id, manualAdvance: true, questions,
  defaults: { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "open" },
});
const planets = { type: "choice", options: [{ id: "a", text: "Mars" }, { id: "b", text: "Europa" }], correct: ["a"] };

/** A quiz of one round (a choice and an open question) for `teams` teams. */
function quizFor(teams: number): { format: string; version: number; media: readonly object[]; quiz: Record<string, unknown> & { id: string; name: string } } {
  return {
    format: "quizzard-quiz", version: 1, media: [],
    quiz: {
      id: `online-off-${String(teams)}`, name: "Off night", createdAt: "2026-12-15T10:00:00.000Z", updatedAt: "2026-12-15T10:00:00.000Z", language: "en", settings: { teams },
      rounds: [round("r1", [
        { id: "c1", kind: "text", prompt: "Which planet is red?", answer: planets },
        { id: "o1", kind: "text", prompt: "Which river flows through Paris?", answer: { type: "open", text: "The Seine" } },
      ])],
    },
  };
}

/** What the page asked of the network that the switch off must never ask. */
interface Watch {
  readonly rooms: string[];
  readonly sockets: string[];
  readonly online: string[];
  readonly reads: Promise<void>[];
}

/** Records every request and socket to the room server and every script the page got that holds online code. */
function watch(page: Page): Watch {
  const seen: Watch = { rooms: [], sockets: [], online: [], reads: [] };
  page.on("request", (request) => { if (request.url().includes(ROOMS)) seen.rooms.push(request.url()); });
  page.on("websocket", (socket) => { seen.sockets.push(socket.url()); });
  page.on("response", (response) => {
    if (!/\.m?js(\?|$)/.test(response.url())) return;
    // A body is gone when the page left before it was read (a reload): that script was fetched again after it.
    seen.reads.push(response.text().then((text) => { if (text.includes(ONLINE_CODE)) seen.online.push(response.url()); }, () => undefined));
  });
  return seen;
}

/** Nothing online was asked for. */
async function expectNothingOnline(seen: Watch): Promise<void> {
  await Promise.all(seen.reads);
  expect(seen.rooms).toEqual([]);
  expect(seen.sockets).toEqual([]);
  expect(seen.online).toEqual([]);
}

const shown = (page: Page) => stage(page).locator(".qp-view");

/** Moves on with Space until a view of that name is on show. */
async function nextUntil(page: Page, name: string): Promise<void> {
  for (let press = 0; press < 20 && (await shown(page).getAttribute("data-view")) !== name; press += 1) await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", name);
}

/** Puts a quiz into the library, opens it and starts Play: the title is on the stage. The switch off unless `address` says. */
async function playQuiz(page: Page, file: object, address = "./#/quiz?online=off"): Promise<void> {
  await page.goto(address);
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [file]);
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await root(page).locator("[data-play-quiz]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "title");
}

test("switch off: a whole team game has no 'Play online' and asks nothing of the room server", async ({ page }) => {
  const seen = watch(page);
  await playQuiz(page, quizFor(2));
  await nextUntil(page, "teams-view");
  await expect(view(page, "teams-view").locator("[data-play-alone]")).toBeVisible();
  await expect(page.locator("[data-play-online]")).toHaveCount(0);
  await nextUntil(page, "score");
  // A wide stage shows the points entry beside the answers; an upright one after one more Space.
  const more = view(page, "score").getByRole("button", { name: /^One point more for / }).first();
  if (!(await more.isVisible())) await page.keyboard.press("Space");
  await more.click();
  await nextUntil(page, "final");
  await expect(page.locator("[data-play-online]")).toHaveCount(0);
  await page.reload();
  await expect(shown(page)).toHaveAttribute("data-view", "final");
  await expectNothingOnline(seen);
});

test("switch off: a whole game alone plays as before and asks nothing of the room server", async ({ page }) => {
  const seen = watch(page);
  await playQuiz(page, quizFor(1));
  await nextUntil(page, "teams-view");
  await expect(page.locator("[data-play-online]")).toHaveCount(0);
  const prompt = stage(page).locator(".quiz-slide-prompt").filter({ hasText: "Which planet is red?" });
  for (let press = 0; press < 10 && !(await prompt.isVisible()); press += 1) await page.keyboard.press("Space");
  await stage(page).getByRole("button", { name: "A Mars", exact: true }).click();
  await nextUntil(page, "board");
  await expect(view(page, "board").locator("[data-board-total]")).toHaveText("1");
  await nextUntil(page, "final");
  await expect(view(page, "final").locator(".qp-heading")).toHaveText("1 of 2 points");
  await expectNothingOnline(seen);
});

test("on for everyone: a new device shows 'Play online (Beta)' beside 'Play alone', and asks nothing of the room server until it is tapped", async ({ page }) => {
  const seen = watch(page);
  await playQuiz(page, quizFor(2), "./#/quiz");
  await nextUntil(page, "teams-view");
  await expect(view(page, "teams-view").locator("[data-play-alone]")).toBeVisible();
  await expect(page.locator("[data-play-online]")).toBeVisible();
  await expect(page.locator("[data-play-online]")).toContainText("Play online");
  await expectNothingOnline(seen);
});

test("the exported one-file quiz carries no online code", async ({ page }, testInfo) => {
  const seen = watch(page);
  await page.goto("./#/quiz");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [quizFor(2)]);
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  const download = page.waitForEvent("download");
  await root(page).locator("[data-export]").click();
  const path = testInfo.outputPath("Off night.html");
  await (await download).saveAs(path);
  const html = readFileSync(path, "utf8");
  expect(html).toContain('id="qp-quiz"');
  expect(html).not.toContain(ONLINE_CODE);
  expect(html).not.toContain("teamsActions");
  await expectNothingOnline(seen);
});

test("the service worker precaches no online code: the online host's chunk is not in its list", async ({ request }) => {
  const urls = precacheUrls(await (await request.get("./service-worker.js")).text());
  expect(urls.length).toBeGreaterThan(0);
  const scripts = new Map(await Promise.all(urls.filter((url) => url.endsWith(".js")).map(async (url) => [url, await (await request.get(`./${url}`)).text()] as const)));
  expect(precachedOnlineFiles(urls, (url) => scripts.get(url) ?? "")).toEqual([]);
});
