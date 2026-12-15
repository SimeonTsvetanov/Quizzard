import { type Browser, type BrowserContext, type Locator, type Page, expect } from "@playwright/test";
import { openTeamsScreen, playOnline, savedOnline } from "./room-page.ts";

// The phone page /join in the online e2e (online PLAN ON-06a): a room opened by the host's page ("Play online" on the
// teams screen), phones as pages of their own browser contexts (each phone its own storage), and the page's parts by
// the words a person reads.

/** A room the host's page opened: its PIN and host key. */
export interface OpenRoom {
  readonly pin: string;
  readonly key: string;
}

/** A phone: its own context and its page. */
export interface JoinPhone {
  readonly context: BrowserContext;
  readonly page: Page;
}

/**
 * Opens a room from the host's page and waits until the saved game has its PIN and key.
 * @param host - the host's page
 */
export async function openRoom(host: Page): Promise<OpenRoom> {
  await openTeamsScreen(host);
  await playOnline(host).click();
  await expect.poll(async () => (await savedOnline(host))?.key ?? "", { timeout: 10_000 }).not.toBe("");
  const saved = await savedOnline(host);
  return { pin: saved?.pin ?? "", key: saved?.key ?? "" };
}

/**
 * Opens a phone: a new browser context, a phone's size, and the page at /join (with the PIN after `#` when given).
 * @param browser - the browser
 * @param baseURL - the app's address
 * @param options - the hash, the phone's width and height, its colour scheme
 */
export async function openJoinPhone(browser: Browser, baseURL: string, options: { readonly hash?: string; readonly width?: number; readonly height?: number; readonly colorScheme?: "light" | "dark"; readonly locale?: string } = {}): Promise<JoinPhone> {
  const context = await browser.newContext({
    baseURL, viewport: { width: options.width ?? 360, height: options.height ?? 740 }, colorScheme: options.colorScheme ?? "light",
    locale: options.locale ?? "en-GB", hasTouch: true, isMobile: true, deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.goto(`join/${options.hash ?? ""}`);
  return { context, page };
}

/** The page's title: the heading of the screen on show. */
export const joinTitle = (page: Page): Locator => page.locator(".join-page h1");
/** The PIN field. */
export const pinField = (page: Page): Locator => page.getByLabel("PIN", { exact: true });
/** The team name field. */
export const nameField = (page: Page): Locator => page.getByLabel("Team name");
/** A hero of the picker, by its name as the picker shows it ("Farty"), or by its id. */
export const heroButton = (page: Page, id: string): Locator => page.locator(`.join-hero:has([data-hero="${id}"])`);
/** The page's main button. */
export const primaryButton = (page: Page): Locator => page.locator(".join-actions .join-button[data-primary]");

/**
 * Joins the room from the team screen: types the name, picks the hero, presses "Join the game", waits for the lobby.
 * @param page - a phone on the team screen
 * @param name - the team's name
 * @param hero - the hero's id
 */
export async function joinAs(page: Page, name: string, hero: string): Promise<void> {
  await expect(joinTitle(page)).toHaveText("Your team");
  await nameField(page).fill(name);
  await heroButton(page, hero).click();
  await page.getByRole("button", { name: "Join the game" }).click();
  await expect(joinTitle(page)).toHaveText("You're in the game");
}

/**
 * Returns the seat this phone keeps for a reload (`quizzard:v1:join`), or `null`.
 * @param page - a phone
 */
export function keptSeat(page: Page): Promise<{ readonly pin: string; readonly seat: number } | null> {
  return page.evaluate(() => JSON.parse(localStorage.getItem("quizzard:v1:join") ?? "null") as { pin: string; seat: number } | null);
}

/**
 * Tells whether the page scrolls sideways (the document wider than its window).
 * @param page - the page
 */
export function overflowsSideways(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
}
