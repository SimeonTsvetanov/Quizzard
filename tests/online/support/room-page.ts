import { type BrowserContext, type Locator, type Page, expect } from "@playwright/test";
import { putInLibrary } from "../../e2e/support/quiz-db.ts";
import { control, root, stage } from "../../e2e/support/quiz-ux.ts";

// The host's page in the online e2e (playwright.online.config.ts): a quiz in the library with "Play online" switched
// on by the address, Play on its teams screen, the saved game read back from storage — and the game itself as the
// audience window gets it, whole: the link to the room is not saved (a reload starts away), so only the game the
// player publishes says whether the room's picture has come.

/** The room server's origin as the e2e build has it (app/test/vite.e2e.config.ts). */
export const ROOMS = `http://localhost:${process.env["E2E_ROOMS_PORT"] ?? "8787"}`;

const QUIZ_ID = "online-open";
const QUIZ = {
  format: "quizzard-quiz", version: 1, media: [],
  quiz: {
    id: QUIZ_ID, name: "Room night", createdAt: "2026-12-15T10:00:00.000Z", updatedAt: "2026-12-15T10:00:00.000Z", language: "en", settings: { teams: 2 },
    rounds: [{
      id: "r1", kind: "standard", name: "r1", manualAdvance: true, defaults: { seconds: 60, points: { value: 1 }, questionKind: "text", answerType: "open" },
      questions: [{ id: "q1", kind: "text", prompt: "Which river flows through Paris?", answer: { type: "open", text: "The Seine" } }],
    }],
  },
};

/** The parts of a saved online game the specs read. */
export interface SavedOnline {
  readonly pin: string;
  readonly key?: string;
  readonly phase: string;
  /** The room's seat of each team of the game, by the team's id (empty in the lobby). */
  readonly seats?: Readonly<Record<string, number>>;
  readonly lobby: readonly { readonly seat: number; readonly name: string; readonly hero: string }[];
}

/** The online part of the game as the audience window last got it (the link included), or `null`. */
export interface LiveOnline {
  readonly pin: string;
  readonly phase: string;
  readonly link: string;
}

/** The player's stage view on show. */
export const shown = (page: Page): Locator => stage(page).locator(".qp-view");
/** "Play online" on the live stage (with the audience window open, the host's preview of the next screen has one too). */
export const playOnline = (page: Page): Locator => stage(page).locator("[data-play-online]");

/**
 * Records, in every page of the context, the online part of each game the host's window sends (presenter channel,
 * player channel.ts): `init` and `state` carry the whole game. Call before the context opens a page.
 * @param context - the browser context
 */
export async function recordPublishedGames(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const games: unknown[] = [];
    Object.defineProperty(window, "__onlineGames", { value: games });
    window.addEventListener("message", (event: MessageEvent<unknown>) => {
      const data = event.data;
      if (typeof data !== "object" || data === null || Reflect.get(data, "mark") !== "quizzard-play") return;
      const body: unknown = Reflect.get(data, "body");
      const state: unknown = typeof body === "object" && body !== null ? Reflect.get(body, "state") : undefined;
      if (typeof state === "object" && state !== null) games.push(Reflect.get(state, "online") ?? null);
    });
  });
}

/**
 * Returns how many games the audience window has got so far.
 * @param audience - the audience window
 */
export function publishedCount(audience: Page): Promise<number> {
  return audience.evaluate(() => {
    const games: unknown = Reflect.get(window, "__onlineGames");
    return Array.isArray(games) ? games.length : 0;
  });
}

/**
 * Returns the online part of the last game the audience window got, or `null` (also when none came after `since`).
 * @param audience - the audience window
 * @param since - how many games to pass over ({@link publishedCount} at an earlier moment)
 */
export function publishedOnline(audience: Page, since = 0): Promise<LiveOnline | null> {
  return audience.evaluate((from) => {
    const games: unknown = Reflect.get(window, "__onlineGames");
    const last: unknown = Array.isArray(games) && games.length > from ? games.at(-1) : null;
    return (last ?? null) as LiveOnline | null;
  }, since);
}

/**
 * Returns the online part of the quiz's saved game, or `null` when it is not online.
 * @param page - the host's page
 * @param quizId - the quiz played (left out: this file's own)
 */
export function savedOnline(page: Page, quizId = QUIZ_ID): Promise<SavedOnline | null> {
  return page.evaluate((key) => {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    const online: unknown = typeof saved === "object" && saved !== null ? Reflect.get(saved, "online") : null;
    return (typeof online === "object" && online !== null ? online : null) as SavedOnline | null;
  }, `quizzard-quiz:v1:game.${quizId}`);
}

/**
 * Puts the quiz in the library with the switch turned on by the address, starts Play and moves on to the teams
 * screen, where "Play online" is offered.
 * @param page - the host's page
 * @param quiz - the quiz to play (left out: this file's own, in English)
 */
export async function openTeamsScreen(page: Page, quiz: object = QUIZ): Promise<void> {
  await page.goto("./#/quiz?online=on");
  await expect(root(page).getByRole("heading", { name: "Your quizzes" })).toBeVisible();
  await putInLibrary(page, [quiz]);
  await page.reload();
  await root(page).locator(".quiz-card button").first().click();
  await root(page).locator("[data-play-quiz]").click();
  await expect(shown(page)).toHaveAttribute("data-view", "title");
  await page.keyboard.press("Space");
  await expect(shown(page)).toHaveAttribute("data-view", "teams-view");
  await expect(playOnline(page)).toBeVisible();
}

/**
 * Opens the audience window from the host's bar.
 * @param page - the host's page
 * @returns the audience window, showing the stage
 */
export async function openAudience(page: Page): Promise<Page> {
  const opened = page.context().waitForEvent("page");
  await control(page, "audience").click();
  const audience = await opened;
  await expect(audience.locator('.qp-player[data-role="audience"]')).toBeVisible();
  return audience;
}
